#!/usr/bin/env python3
"""Cliente de linha de comando para as APIs públicas do Acelerato."""

import argparse
import base64
import datetime
import html.parser
import http.cookiejar
import json
import mimetypes
import os
import re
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
LOGIN_PAGE = "/login/normal"
LOGIN_ACTION = "/logar"
TASK_DESCRIPTION_LIMIT = 5000
ROLES_PATH = "/papeis/tipo/ADMINISTRATIVO.ajax"
PROJECT_ANALYST_ROLE = -1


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
        request = urllib.request.Request(url, data=data, method=method)
        for name, value in (headers or {}).items():
            # O download de anexo redireciona para outro serviço, que não pode receber a credencial.
            add = request.add_unredirected_header if name.lower() == "authorization" else request.add_header
            add(name, value)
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


class WebSession:
    """Sessão da interface web, usada nas rotas que a API pública não oferece."""

    def __init__(self):
        missing = [name for name in ("ACELERATO_EMAIL", "ACELERATO_PASSWORD") if not os.environ.get(name, "")]
        if missing:
            raise AceleratoError("Defina " + " e ".join(missing) + " para as rotas da interface.")
        self.base = base_url()
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.login()

    def open(self, method, path, data=None, headers=None):
        request = urllib.request.Request(self.base + path, data=data, method=method, headers=headers or {})
        try:
            with self.opener.open(request, timeout=TIMEOUT) as response:
                return urllib.parse.urlparse(response.geturl()).path, response.read()
        except urllib.error.HTTPError as error:
            raise AceleratoError(f"HTTP {error.code} em {method} {path}: {error.read().decode('utf-8', 'replace').strip()[:500]}") from error
        except urllib.error.URLError as error:
            raise AceleratoError(f"Falha de conexão em {method} {path}: {error.reason}") from error

    def login(self):
        _, page = self.open("GET", LOGIN_PAGE)
        match = re.search(rb'name="_csrf" value="([^"]+)"', page)
        if not match:
            raise AceleratoError(f"Token CSRF ausente em {LOGIN_PAGE}; a tela de login mudou.")
        form = urllib.parse.urlencode({
            "email": os.environ["ACELERATO_EMAIL"].strip(),
            "password": os.environ["ACELERATO_PASSWORD"],
            "_csrf": match.group(1).decode(),
        }).encode()
        final, _ = self.open("POST", LOGIN_ACTION, form, {"Content-Type": "application/x-www-form-urlencoded"})
        if final.startswith("/login") or not self.cookie("SESSION"):
            raise AceleratoError("Login na interface recusado: confira ACELERATO_EMAIL e ACELERATO_PASSWORD.")

    def cookie(self, name):
        return next((item.value for item in self.jar if item.name == name), None)

    def request(self, method, path, body=None):
        headers = {
            "Accept": "application/json",
            "Content-Type": "application/json;charset=UTF-8",
            "X-XSRF-TOKEN": urllib.parse.unquote(self.cookie("XSRF-TOKEN") or ""),
        }
        data = json.dumps(body).encode() if body is not None else (b"" if method == "POST" else None)
        final, payload = self.open(method, path, data, headers)
        if final.startswith("/login"):
            raise AceleratoError(f"Sessão recusada em {method} {path}: a interface redirecionou para o login.")
        return json.loads(payload) if payload else None


def task_description(text):
    value = (text or "").strip()
    if not value:
        raise AceleratoError("--descricao não pode ser vazia.")
    if ";" in value:
        raise AceleratoError("--descricao não pode conter ';': a interface divide o texto em várias tarefas.")
    if len(value) > TASK_DESCRIPTION_LIMIT:
        raise AceleratoError(f"--descricao tem {len(value)} caracteres; o limite é {TASK_DESCRIPTION_LIMIT}.")
    return value


def task_due_date(value):
    try:
        day = datetime.date.fromisoformat(value)
    except ValueError as error:
        raise AceleratoError(f"--data-limite exige AAAA-MM-DD: {value}") from error
    # Meio-dia evita que a conversão de fuso do servidor grave o dia anterior.
    return f"{day.isoformat()}T12:00:00.000"


def task_view(item):
    due = item.get("dataLimite") or None
    effort = item.get("esforco")
    return {
        "ticketTarefaKey": item.get("ticketTarefaKey"),
        "descricao": item.get("descricao"),
        "kanbanStatusKey": item.get("kanbanStatusKey"),
        "tipoDeTarefaKey": item.get("tipoDeTarefaKey") or None,
        "esforco": int(effort) if effort not in (None, "") else None,
        "responsavelKey": item.get("responsavelKey") or (item.get("responsavel") or {}).get("usuarioKey"),
        "dataLimite": datetime.datetime.strptime(due, "%d/%m/%Y").date().isoformat() if due else None,
    }


def list_tasks(session, ticket):
    rows = session.request("GET", f"/v2/tickets/{ticket}/tarefas/list")
    public = {item["ticketTarefaKey"]: item for item in call_public("GET", f"/api/publica/tickets/{ticket}/tarefas")["content"]}
    tasks = []
    for row in rows:
        base = public.get(row["ticketTarefaKey"], {})
        view = task_view({**row, "kanbanStatusKey": base.get("kanbanStatusKey"), "tipoDeTarefaKey": base.get("tipoDeTarefaKey")})
        tasks.append({**view, "etapa": row.get("etapaTarefa"), "concluida": row.get("etapaFim")})
    return tasks


def call_public(method, path):
    _, headers, body = send(method, api_url(path, []), {"Authorization": credentials(), "Accept": "application/json"})
    return decode(headers, body)


def save_task(session, ticket, current, args):
    body = {
        "ticketTarefaKey": current.get("ticketTarefaKey"),
        "tarefas": task_description(args.descricao if args.descricao is not None else current["descricao"]),
        "tipoDeTarefaKey": args.tipo if args.tipo is not None else current.get("tipoDeTarefaKey"),
        "kanbanStatusKey": args.etapa if args.etapa is not None else current.get("kanbanStatusKey"),
        "responsavelKey": args.responsavel if args.responsavel is not None else current.get("responsavelKey"),
        "dataLimite": task_due_date(args.data_limite) if args.data_limite else (
            task_due_date(current["dataLimite"]) if current.get("dataLimite") else None),
        "esforco": args.esforco if args.esforco is not None else current.get("esforco"),
        "camposPersonalizados": [],
    }
    if body["kanbanStatusKey"] is None:
        raise AceleratoError("--etapa é obrigatória ao criar uma tarefa.")
    return [task_view(item) for item in session.request("POST", f"/tickets/{ticket}/salvarTarefa", body)]


def tasks(args):
    session = WebSession()
    if args.action == "listar":
        return list_tasks(session, args.ticket)
    if args.action == "criar":
        return save_task(session, args.ticket, {}, args)
    if args.action == "editar":
        current = next((item for item in list_tasks(session, args.ticket) if item["ticketTarefaKey"] == args.tarefa), None)
        if current is None:
            raise AceleratoError(f"Tarefa {args.tarefa} não encontrada no ticket {args.ticket}.")
        return save_task(session, args.ticket, current, args)
    if args.action == "etapa":
        session.request("POST", f"/tickets/{args.ticket}/mudarStatusDasTarefas",
                        {"ticketTarefaKeys": args.tarefas, "kanbanStatusKey": args.etapa})
        return {"ticketKey": args.ticket, "ticketTarefaKeys": args.tarefas, "kanbanStatusKey": args.etapa}
    session.request("POST", f"/tickets/{args.ticket}/excluirTarefa/{args.tarefa}")
    return {"ticketKey": args.ticket, "excluida": args.tarefa}


class FormParser(html.parser.HTMLParser):
    """Lê os campos que o navegador enviaria de um formulário e os usuários oferecidos no modal da equipe."""

    def __init__(self, form_id):
        super().__init__()
        self.form_id = form_id
        self.fields, self.candidates = [], set()
        self.state = "before"
        self.nested = 0
        self.select = self.textarea = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "person" in (attrs.get("class") or "").split() and attrs.get("data-usuario-key"):
            self.candidates.add(attrs["data-usuario-key"])
        if tag == "form":
            self.open_form(attrs)
        elif self.state != "inside":
            return
        elif tag == "input":
            self.add_input(attrs)
        elif tag == "select":
            self.select = {"attrs": attrs, "options": []}
        elif tag == "option" and self.select:
            self.select["options"].append(attrs)
        elif tag == "textarea":
            self.textarea = {"attrs": attrs, "text": ""}

    def open_form(self, attrs):
        if self.state == "before" and attrs.get("id") == self.form_id:
            self.state = "inside"
        elif self.state == "inside" and not self.nested:
            # O HTML5 ignora o primeiro form aninhado: os campos dele e os seguintes são do form externo.
            self.nested = 1
        elif self.state == "inside":
            self.state = "other"

    def handle_endtag(self, tag):
        if tag == "form":
            if self.state == "inside" and self.nested == 1:
                self.nested = 2
            elif self.state == "other":
                self.state = "inside"
            elif self.state == "inside":
                self.state = "after"
        elif tag == "select" and self.select:
            self.add_select(self.select["attrs"], self.select["options"])
            self.select = None
        elif tag == "textarea" and self.textarea:
            text = self.textarea["text"]
            self.add(self.textarea["attrs"], text[1:] if text.startswith("\n") else text)
            self.textarea = None

    def handle_data(self, data):
        if self.textarea:
            self.textarea["text"] += data

    def add(self, attrs, value):
        name = attrs.get("name")
        # Campos com ng-model ou {{ }} são modelos do Angular, sem valor no HTML do servidor.
        if name and "{{" not in name and "ng-model" not in attrs and "disabled" not in attrs:
            self.fields.append((name, value))

    def add_input(self, attrs):
        kind = (attrs.get("type") or "text").lower()
        if kind in ("file", "button", "submit", "reset", "image"):
            return
        if kind in ("checkbox", "radio"):
            if "checked" in attrs:
                self.add(attrs, attrs.get("value", "on"))
            return
        self.add(attrs, attrs.get("value") or "")

    def add_select(self, attrs, options):
        chosen = [option for option in options if "selected" in option]
        if "multiple" not in attrs:
            chosen = chosen[-1:] or options[:1]
        for option in chosen:
            if "disabled" not in option:
                self.add(attrs, option.get("value") or "")


def load_form(session, path, form_id):
    final, page = session.open("GET", path)
    if final.startswith("/login"):
        raise AceleratoError(f"Sessão recusada em GET {path}: a interface redirecionou para o login.")
    if final != path:
        raise AceleratoError(f"{path} não encontrado: a interface redirecionou para {final}.")
    form = FormParser(form_id)
    form.feed(page.decode("utf-8", "replace"))
    if not any(name == "_csrf" for name, _ in form.fields):
        raise AceleratoError(f"Formulário {form_id} ausente em {path}; sem permissão de administrador ou a tela mudou.")
    return form


def visible_fields(fields):
    return [{"campo": name, "valor": value} for name, value in fields if name != "_csrf"]


def save_form(session, path, form_id, action, fields, simulate):
    """Envia o formulário completo e relê a tela para provar que só o pretendido mudou."""
    if simulate:
        return {"simulado": True, "requisicao": f"POST {action}", "campos": visible_fields(fields)}
    final, _ = session.open("POST", action, urllib.parse.urlencode(fields).encode(),
                            {"Content-Type": "application/x-www-form-urlencoded"})
    if final.startswith("/login"):
        raise AceleratoError(f"Sessão recusada em POST {action}: a interface redirecionou para o login.")
    expected = sorted(field for field in fields if field[0] != "_csrf")
    actual = sorted(field for field in load_form(session, path, form_id).fields if field[0] != "_csrf")
    if actual != expected:
        missing = [field for field in expected if field not in actual]
        extra = [field for field in actual if field not in expected]
        raise AceleratoError(f"POST {action} enviado, mas {path} difere do esperado. Ausentes: {missing}. Inesperados: {extra}.")
    return {"alterado": True}


def check_rendered_fields(session, user_key):
    user = session.request("GET", f"/api/usuarios/{user_key}")
    # A tela monta estes campos por JavaScript; reenviar o formulário sem eles os apagaria.
    blocked = [name for name in ("telefones", "redesSociais", "tags", "tiposDeApontamento") if user.get(name)]
    if blocked:
        raise AceleratoError(f"Usuário {user_key} tem {', '.join(blocked)}, que este comando não preserva. Altere pela tela /usuarios/{user_key}.")


def add_license(args):
    session = WebSession()
    path = f"/usuarios/{args.usuario}"
    fields = load_form(session, path, "formUsuario").fields
    result = {"usuarioKey": args.usuario, "licenca": args.licenca}
    if ("licencas", args.licenca) in fields:
        return {**result, "alterado": False}
    check_rendered_fields(session, args.usuario)
    # Como na tela, a flag só existe para usuários sem licença.
    follower = [field for field in fields if field[0].endswith(".seguidorDeTodosOsTickets")]
    fields = [field for field in fields if field not in follower] + [("licencas", args.licenca)]
    saved = save_form(session, path, "formUsuario", "/usuarios/", fields, args.simular)
    return {**result, **saved, "seguidorDeTodosOsTicketsDesmarcado": bool(follower)}


def permission_names(node):
    """Mapeia permissaoKey para descrição; a resposta aninha cada permissão só na primeira ocorrência."""
    names = {}
    if isinstance(node, dict):
        if "permissaoKey" in node:
            names[node["permissaoKey"]] = node["descricao"]
        node = list(node.values())
    if isinstance(node, list):
        for item in node:
            names.update(permission_names(item))
    return names


def list_roles(session):
    roles = session.request("GET", ROLES_PATH)
    names = permission_names(roles)
    return [{"papelKey": role["papelKey"], "descricao": role["descricao"],
             "permissoes": sorted(names.get(key, str(key)) for key in role["keysDasPermissoes"])} for role in roles]


def add_role(args):
    session = WebSession()
    role = next((item for item in list_roles(session) if item["papelKey"] == args.papel), None)
    if role is None:
        raise AceleratoError(f"Papel {args.papel} não encontrado. Use papeis listar.")
    path = f"/usuarios/{args.usuario}"
    fields = load_form(session, path, "formUsuario").fields
    result = {"usuarioKey": args.usuario, "papelKey": args.papel, "papel": role["descricao"]}
    if ("papeis", str(args.papel)) in fields:
        return {**result, "alterado": False}
    if args.papel == PROJECT_ANALYST_ROLE or ("papeis", str(PROJECT_ANALYST_ROLE)) in fields:
        raise AceleratoError(f"O papel Analista de Projeto tem regras de combinação que só a tela aplica. Altere em {path}.")
    check_rendered_fields(session, args.usuario)
    fields = fields + [("papeis", str(args.papel))]
    return {**result, **save_form(session, path, "formUsuario", "/usuarios/", fields, args.simular)}


def add_member(args):
    session = WebSession()
    path = f"/equipes/{args.equipe}"
    form = load_form(session, path, "formEquipe")
    member = (f"integrantes[{args.usuario}].usuarioKey", str(args.usuario))
    result = {"equipeKey": args.equipe, "usuarioKey": args.usuario}
    if member in form.fields:
        return {**result, "alterado": False}
    if str(args.usuario) not in form.candidates:
        raise AceleratoError(f"A equipe {args.equipe} não oferece o usuário {args.usuario}: ele não existe, está inativo ou não tem licença paga.")
    return {**result, **save_form(session, path, "formEquipe", "/equipes/", form.fields + [member], args.simular)}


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
    task = sub.add_parser("tarefas", help="Tarefas de um ticket pela sessão da interface (exige ACELERATO_PASSWORD).")
    actions = task.add_subparsers(dest="action", required=True)
    actions.add_parser("listar", help="Lista as tarefas do ticket.").add_argument("ticket", type=int)
    for name, help_text in (("criar", "Cria uma tarefa."), ("editar", "Altera só os campos informados de uma tarefa.")):
        action = actions.add_parser(name, help=help_text)
        action.add_argument("ticket", type=int)
        if name == "editar":
            action.add_argument("tarefa", type=int)
        action.add_argument("--descricao", required=name == "criar", help="Texto da tarefa, sem ';', até 5000 caracteres.")
        action.add_argument("--etapa", type=int, required=name == "criar", help="kanbanStatusKey do workflow de tarefas.")
        action.add_argument("--tipo", type=int, help="tipoDeTarefaKey.")
        action.add_argument("--responsavel", type=int, help="usuarioKey do responsável.")
        action.add_argument("--data-limite", help="AAAA-MM-DD.")
        action.add_argument("--esforco", type=int)
    stage = actions.add_parser("etapa", help="Move tarefas do ticket para uma etapa.")
    stage.add_argument("ticket", type=int)
    stage.add_argument("tarefas", type=int, nargs="+")
    stage.add_argument("--etapa", type=int, required=True, help="kanbanStatusKey de destino.")
    remove = actions.add_parser("excluir", help="Exclui uma tarefa.")
    remove.add_argument("ticket", type=int)
    remove.add_argument("tarefa", type=int)
    license_ = sub.add_parser("licencas", help="Licenças de usuário pela sessão da interface (exige ACELERATO_PASSWORD).")
    grant = license_.add_subparsers(dest="action", required=True).add_parser("incluir", help="Atribui uma licença paga ao usuário.")
    grant.add_argument("usuario", type=int, help="usuarioKey.")
    grant.add_argument("licenca", choices=("PROJETO", "ATENDIMENTO"))
    grant.set_defaults(run=add_license)
    team = sub.add_parser("equipes", help="Integrantes de equipe pela sessão da interface (exige ACELERATO_PASSWORD).")
    join = team.add_subparsers(dest="action", required=True).add_parser("incluir", help="Inclui um usuário licenciado na equipe.")
    join.add_argument("equipe", type=int, help="equipeKey.")
    join.add_argument("usuario", type=int, help="usuarioKey.")
    join.set_defaults(run=add_member)
    role = sub.add_parser("papeis", help="Papéis de usuário pela sessão da interface (exige ACELERATO_PASSWORD).")
    role_actions = role.add_subparsers(dest="action", required=True)
    role_actions.add_parser("listar", help="Lista os papéis e suas permissões.").set_defaults(run=lambda _: list_roles(WebSession()))
    assign = role_actions.add_parser("incluir", help="Atribui um papel ao usuário, mantendo os demais.")
    assign.add_argument("usuario", type=int, help="usuarioKey.")
    assign.add_argument("papel", type=int, help="papelKey, conforme papeis listar.")
    assign.set_defaults(run=add_role)
    for action in (grant, join, assign):
        action.add_argument("--simular", action="store_true", help="Mostra a requisição sem enviá-la.")
    task.set_defaults(run=tasks)
    run.set_defaults(run=call)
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
            result = args.run(args)
            if result is not None:
                print(result if isinstance(result, str) else json.dumps(result, ensure_ascii=False, indent=2))
    except (AceleratoError, OSError) as error:
        print(f"erro: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
