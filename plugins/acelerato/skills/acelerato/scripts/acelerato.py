#!/usr/bin/env python3
"""Cliente de linha de comando para as APIs públicas do Acelerato."""

import argparse
import base64
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

SPEC_PATH = "/v3/api-docs"
API_PREFIX = "/api/publica/"
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
PAGE_STYLES = (("page", "size"), ("pagina", "resultadosPorPagina"))
MAX_RETRIES = 3
TIMEOUT = 60


class AceleratoError(Exception):
    pass


def base_url():
    value = os.environ.get("ACELERATO_URL", "").strip().rstrip("/")
    if not value:
        raise AceleratoError("Defina ACELERATO_URL, por exemplo https://empresa.acelerato.com.")
    parsed = urllib.parse.urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc or parsed.path not in ("", "/"):
        raise AceleratoError(f"ACELERATO_URL inválida: {value}. Use apenas https://<host>.")
    return value


def credentials():
    missing = [name for name in ("ACELERATO_EMAIL", "ACELERATO_API_TOKEN") if not os.environ.get(name, "").strip()]
    if missing:
        raise AceleratoError("Defina " + " e ".join(missing) + ".")
    raw = f"{os.environ['ACELERATO_EMAIL'].strip()}:{os.environ['ACELERATO_API_TOKEN'].strip()}"
    return "Basic " + base64.b64encode(raw.encode()).decode()


def send(method, url, headers=None, data=None):
    """Executa a requisição e repete apenas em 429, respeitando Retry-After."""
    for attempt in range(MAX_RETRIES + 1):
        request = urllib.request.Request(url, data=data, method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return response.status, response.headers, response.read()
        except urllib.error.HTTPError as error:
            body = error.read()
            if error.code == 429 and attempt < MAX_RETRIES:
                time.sleep(retry_delay(error.headers.get("Retry-After"), attempt))
                continue
            raise AceleratoError(f"HTTP {error.code} em {method} {redact(url)}: {body.decode('utf-8', 'replace').strip()}") from error
        except urllib.error.URLError as error:
            raise AceleratoError(f"Falha de conexão em {method} {redact(url)}: {error.reason}") from error
    raise AssertionError("unreachable")


def retry_delay(header, attempt):
    try:
        return max(float(header), 0.0)
    except (TypeError, ValueError):
        return float(2 ** attempt * 5)


def redact(url):
    parsed = urllib.parse.urlparse(url)
    return parsed._replace(netloc=parsed.hostname or "").geturl()


def load_spec():
    status, _, body = send("GET", base_url() + SPEC_PATH)
    try:
        spec = json.loads(body)
    except ValueError as error:
        raise AceleratoError(f"Especificação inválida em {SPEC_PATH}: {error}") from error
    if not isinstance(spec.get("paths"), dict):
        raise AceleratoError(f"Especificação sem paths em {SPEC_PATH} (HTTP {status}).")
    return spec


def operations(spec):
    for path, item in spec["paths"].items():
        for method, operation in item.items():
            if method.upper() in METHODS:
                yield method.upper(), path, operation


def find_operation(spec, method, path):
    item = spec["paths"].get(path)
    operation = item.get(method.lower()) if item else None
    if operation is None:
        raise AceleratoError(f"Operação ausente na especificação: {method} {path}. Use o comando ops.")
    return operation


def resolve(spec, schema):
    seen = set()
    while isinstance(schema, dict) and "$ref" in schema:
        ref = schema["$ref"]
        if ref in seen:
            break
        seen.add(ref)
        schema = spec["components"]["schemas"][ref.rsplit("/", 1)[-1]]
    return schema or {}


def schema_name(schema):
    if "$ref" in schema:
        return schema["$ref"].rsplit("/", 1)[-1]
    if schema.get("type") == "array":
        return f"array<{schema_name(schema.get('items', {}))}>"
    label = schema.get("type", "object")
    if schema.get("format"):
        label += f"({schema['format']})"
    if schema.get("enum") and any(value is not None for value in schema["enum"]):
        label += " " + "|".join(str(value) for value in schema["enum"] if value is not None)
    return label


def render_schema(spec, schema, depth, indent="  ", trail=()):
    lines = []
    target = resolve(spec, schema)
    if target.get("type") == "array" or "items" in target:
        return render_schema(spec, target.get("items", {}), depth, indent, trail)
    required = set(target.get("required", []))
    for name, prop in target.get("properties", {}).items():
        mark = " (obrigatório)" if name in required else ""
        description = f" — {prop['description']}" if prop.get("description") else ""
        lines.append(f"{indent}{name}: {schema_name(prop)}{mark}{description}")
        nested = prop.get("items", prop)
        ref = nested.get("$ref")
        if ref and depth > 1 and ref not in trail:
            lines.extend(render_schema(spec, nested, depth - 1, indent + "  ", trail + (ref,)))
    return lines


def describe(spec, method, path, depth):
    operation = find_operation(spec, method, path)
    lines = [f"{method} {path}", f"Tag: {', '.join(operation.get('tags', []))}", f"Resumo: {operation.get('summary', '')}"]
    if operation.get("description"):
        lines.append(f"Descrição: {operation['description']}")
    lines.append("Parâmetros:")
    for param in operation.get("parameters", []):
        schema = param.get("schema", {})
        mark = " (obrigatório)" if param.get("required") else ""
        description = f" — {param['description']}" if param.get("description") else ""
        lines.append(f"  {param['name']} [{param['in']}]: {schema_name(schema)}{mark}{description}")
        if param["in"] == "query" and "$ref" in schema:
            lines.append("    Objeto enviado como campos de query separados:")
            lines.extend(render_schema(spec, schema, 1, "      "))
    body = operation.get("requestBody", {}).get("content", {})
    for content_type, media in body.items():
        lines.append(f"Corpo ({content_type}): {schema_name(media.get('schema', {}))}")
        lines.extend(render_schema(spec, media.get("schema", {}), depth))
    success = next((value for key, value in operation.get("responses", {}).items() if key.startswith("2")), {})
    for content_type, media in success.get("content", {}).items():
        lines.append(f"Resposta ({content_type}): {schema_name(media.get('schema', {}))}")
        lines.extend(render_schema(spec, media.get("schema", {}), 1))
    return "\n".join(lines)


def parse_pairs(values, option):
    pairs = []
    for value in values or []:
        key, sep, item = value.partition("=")
        if not sep or not key:
            raise AceleratoError(f"{option} exige chave=valor: {value}")
        pairs.append((key, item))
    return pairs


def read_body(value):
    if value is None:
        return None
    text = Path(value[1:]).read_text(encoding="utf-8") if value.startswith("@") else value
    try:
        return json.dumps(json.loads(text)).encode()
    except ValueError as error:
        raise AceleratoError(f"--body não é JSON válido: {error}") from error


def multipart(files):
    boundary = uuid.uuid4().hex
    chunks = []
    for field, name in files:
        path = Path(name)
        if not path.is_file():
            raise AceleratoError(f"Arquivo inexistente: {name}")
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        chunks.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{path.name}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n".encode()
        )
        chunks.append(path.read_bytes() + b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode())
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def api_url(path, query):
    if not path.startswith(API_PREFIX) or "{" in path or "}" in path:
        raise AceleratoError(f"Caminho deve começar com {API_PREFIX} e ter os parâmetros de path preenchidos: {path}")
    encoded = urllib.parse.urlencode(query)
    return base_url() + urllib.parse.quote(path) + (f"?{encoded}" if encoded else "")


def decode(headers, body):
    if not body:
        return None
    if "json" in (headers.get("Content-Type") or ""):
        return json.loads(body)
    return body.decode("utf-8", "replace")


def items_of(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict) and isinstance(payload.get("content"), list):
        return payload["content"]
    raise AceleratoError("--all exige resposta em lista ou objeto com content.")


def page_style(spec, method, path, query):
    names = {param["name"] for param in find_operation(spec, method, path).get("parameters", [])}
    for page, size in PAGE_STYLES:
        if page in names or size in names or page in query or size in query:
            return page, size
    for param in find_operation(spec, method, path).get("parameters", []):
        fields = resolve(spec, param.get("schema", {})).get("properties", {})
        for page, size in PAGE_STYLES:
            if page in fields and size in fields:
                return page, size
    raise AceleratoError(f"{method} {path} não declara paginação; remova --all.")


def call(args):
    method = args.method.upper()
    query = parse_pairs(args.query, "--query")
    headers = {"Authorization": credentials(), "Accept": "application/json, */*"}
    data = read_body(args.body)
    files = parse_pairs(args.file, "--file")
    if data is not None and files:
        raise AceleratoError("Use --body ou --file, não ambos.")
    if data is not None:
        headers["Content-Type"] = "application/json"
    if files:
        data, headers["Content-Type"] = multipart(files)
    if args.all:
        return paginate(method, args.path, query, headers, args.page_size)
    _, response_headers, body = send(method, api_url(args.path, query), headers, data)
    if args.out:
        Path(args.out).write_bytes(body)
        return {"saved": args.out, "bytes": len(body), "contentType": response_headers.get("Content-Type")}
    return decode(response_headers, body)


def paginate(method, path, query, headers, page_size):
    if method != "GET":
        raise AceleratoError("--all só se aplica a GET.")
    page_key, size_key = page_style(load_spec(), method, path, dict(query))
    base = [(key, value) for key, value in query if key not in (page_key, size_key)]
    size = int(dict(query).get(size_key, page_size))
    page = int(dict(query).get(page_key, 1))
    collected, previous = [], None
    while True:
        _, response_headers, body = send(method, api_url(path, base + [(page_key, page), (size_key, size)]), headers)
        batch = items_of(decode(response_headers, body))
        # Algumas rotas ignoram a paginação e devolvem a mesma página indefinidamente.
        if not batch or batch == previous:
            return collected
        collected.extend(batch)
        if len(batch) < size:
            return collected
        previous, page = batch, page + 1


def main(argv=None):
    parser = argparse.ArgumentParser(description="APIs públicas do Acelerato (Basic Auth com e-mail e token).")
    sub = parser.add_subparsers(dest="command", required=True)
    ops = sub.add_parser("ops", help="Lista operações da especificação da instância.")
    ops.add_argument("--grep", help="Filtra por texto no método, path, tag ou resumo.")
    desc = sub.add_parser("describe", help="Detalha parâmetros, corpo e resposta de uma operação.")
    desc.add_argument("method", choices=METHODS, type=str.upper)
    desc.add_argument("path", help="Path como na especificação, com {placeholders}.")
    desc.add_argument("--depth", type=int, default=3, help="Profundidade dos schemas aninhados.")
    run = sub.add_parser("call", help="Executa uma requisição autenticada.")
    run.add_argument("method", choices=METHODS, type=str.upper)
    run.add_argument("path", help="Path com parâmetros preenchidos, iniciando em /api/publica/.")
    run.add_argument("-q", "--query", action="append", help="Parâmetro de query chave=valor; repita para listas.")
    run.add_argument("--body", help="Corpo JSON literal ou @arquivo.json.")
    run.add_argument("--file", action="append", help="Upload multipart campo=caminho; repita por arquivo.")
    run.add_argument("--all", action="store_true", help="Percorre todas as páginas de um GET e junta os itens.")
    run.add_argument("--page-size", type=int, default=100, help="Itens por página com --all.")
    run.add_argument("--out", help="Grava o corpo bruto da resposta no arquivo (downloads).")
    args = parser.parse_args(argv)
    try:
        if args.command == "ops":
            needle = (args.grep or "").lower()
            for method, path, operation in operations(load_spec()):
                line = f"{method:6} {path} | {', '.join(operation.get('tags', []))} | {operation.get('summary', '')}"
                if needle in line.lower():
                    print(line)
        elif args.command == "describe":
            print(describe(load_spec(), args.method, args.path, args.depth))
        else:
            result = call(args)
            if result is not None:
                print(result if isinstance(result, str) else json.dumps(result, ensure_ascii=False, indent=2))
    except (AceleratoError, OSError) as error:
        print(f"erro: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
