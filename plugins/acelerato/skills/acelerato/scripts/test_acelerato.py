#!/usr/bin/env python3
"""Testes do cliente Acelerato com transporte HTTP simulado."""

import base64
import http.cookiejar
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
from contextlib import redirect_stderr, redirect_stdout
from email.message import Message
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import acelerato  # noqa: E402

BASE = "https://exemplo.acelerato.com"
SPEC = {
    "paths": {
        "/api/publica/v2/demandas": {"get": {"tags": ["Demandas > V2"], "summary": "Consultar", "parameters": [
            {"name": "page", "in": "query", "schema": {"type": "integer"}},
            {"name": "size", "in": "query", "schema": {"type": "integer"}},
        ]}, "post": {"tags": ["Demandas > V2"], "summary": "Criar", "requestBody": {"content": {
            "application/json": {"schema": {"$ref": "#/components/schemas/DemandaApiRequest"}}}}}},
        "/api/publica/usuarios": {"get": {"tags": ["Usuários"], "summary": "Listar", "parameters": [
            {"name": "filtro", "in": "query", "required": True, "schema": {"$ref": "#/components/schemas/FiltroUsuario"}},
        ]}},
        "/api/publica/equipes": {"get": {"tags": ["Equipes"], "summary": "Listar"}},
    },
    "components": {"schemas": {
        "DemandaApiRequest": {"required": ["titulo", "projeto"], "properties": {
            "titulo": {"type": "string", "description": "Titulo"},
            "projeto": {"$ref": "#/components/schemas/ProjetoApiRequest"},
        }},
        "ProjetoApiRequest": {"required": ["projetoKey"], "properties": {"projetoKey": {"type": "integer"}}},
        "FiltroUsuario": {"properties": {"pagina": {"type": "integer"}, "resultadosPorPagina": {"type": "integer"},
                                         "nome": {"type": "string"}}},
    }},
}


class Response:
    def __init__(self, payload, status=200, content_type="application/json"):
        self.status = status
        self.headers = Message()
        self.headers["Content-Type"] = content_type
        self.body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()

    def read(self):
        return self.body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def http_error(code, body, headers=None):
    message = Message()
    for key, value in (headers or {}).items():
        message[key] = value
    return urllib.error.HTTPError("https://x", code, "erro", message, io.BytesIO(body.encode()))


class Transport:
    """Responde por path e registra cada requisição enviada."""

    def __init__(self, routes):
        self.routes = routes
        self.requests = []

    def __call__(self, request, timeout):
        self.requests.append(request)
        parsed = urllib.parse.urlparse(request.full_url)
        handler = self.routes[parsed.path]
        result = handler(urllib.parse.parse_qs(parsed.query), request) if callable(handler) else handler
        if isinstance(result, Exception):
            raise result
        return result


def run(*argv):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = acelerato.main(list(argv))
    return code, out.getvalue(), err.getvalue()


ENV = {"ACELERATO_URL": BASE, "ACELERATO_EMAIL": "pessoa@exemplo.com", "ACELERATO_API_TOKEN": "segredo"}


@mock.patch.dict(os.environ, ENV, clear=False)
class AceleratoTest(unittest.TestCase):
    def patch(self, routes):
        transport = Transport({"/v3/api-docs": Response(SPEC), **routes})
        patcher = mock.patch("urllib.request.urlopen", transport)
        patcher.start()
        self.addCleanup(patcher.stop)
        return transport

    def test_call_sends_basic_auth_and_repeated_query(self):
        transport = self.patch({"/api/publica/v2/demandas": lambda q, r: Response([{"ticketKey": 1}])})
        code, out, _ = run("call", "GET", "/api/publica/v2/demandas", "-q", "etapas=1", "-q", "etapas=2")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), [{"ticketKey": 1}])
        request = transport.requests[0]
        expected = "Basic " + base64.b64encode(b"pessoa@exemplo.com:segredo").decode()
        self.assertEqual(request.get_header("Authorization"), expected)
        self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlparse(request.full_url).query)["etapas"], ["1", "2"])

    def test_missing_credentials_and_invalid_url_fail_before_request(self):
        transport = self.patch({})
        with mock.patch.dict(os.environ, {"ACELERATO_EMAIL": ""}):
            code, _, err = run("call", "GET", "/api/publica/equipes")
        self.assertEqual((code, err.strip()), (1, "erro: Defina ACELERATO_EMAIL."))
        with mock.patch.dict(os.environ, {"ACELERATO_URL": "http://exemplo.acelerato.com"}):
            code, _, err = run("call", "GET", "/api/publica/equipes")
        self.assertEqual(code, 1)
        self.assertIn("ACELERATO_URL inválida", err)
        self.assertEqual(transport.requests, [])

    def test_rejects_unfilled_path_and_paths_outside_public_api(self):
        transport = self.patch({})
        for path in ("/api/publica/tickets/{ticketKey}", "/app/v2/projetos"):
            code, _, err = run("call", "GET", path)
            self.assertEqual(code, 1)
            self.assertIn("/api/publica/", err)
        self.assertEqual(transport.requests, [])

    def test_http_error_reports_status_body_without_credentials(self):
        self.patch({"/api/publica/equipes": http_error(400, '{"errors":["Algo deu errado"]}')})
        code, _, err = run("call", "GET", "/api/publica/equipes")
        self.assertEqual(code, 1)
        self.assertIn("HTTP 400", err)
        self.assertIn("Algo deu errado", err)
        self.assertNotIn("segredo", err)

    def test_retries_429_using_retry_after(self):
        attempts = iter([http_error(429, "limite", {"Retry-After": "0"}), Response([{"equipeKey": 1}])])
        transport = self.patch({"/api/publica/equipes": lambda q, r: next(attempts)})
        with mock.patch("time.sleep") as sleep:
            code, out, _ = run("call", "GET", "/api/publica/equipes")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), [{"equipeKey": 1}])
        sleep.assert_called_once_with(0.0)
        self.assertEqual(len(transport.requests), 2)

    def test_gives_up_after_max_429_retries(self):
        transport = self.patch({"/api/publica/equipes": lambda q, r: http_error(429, "limite")})
        with mock.patch("time.sleep"):
            code, _, err = run("call", "GET", "/api/publica/equipes")
        self.assertEqual(code, 1)
        self.assertIn("HTTP 429", err)
        self.assertEqual(len(transport.requests), acelerato.MAX_RETRIES + 1)

    def test_all_pages_from_one_until_short_page(self):
        pages = {"1": [{"id": 1}, {"id": 2}], "2": [{"id": 3}, {"id": 4}], "3": [{"id": 5}]}
        transport = self.patch({"/api/publica/v2/demandas": lambda q, r: Response(pages[q["page"][0]])})
        code, out, _ = run("call", "GET", "/api/publica/v2/demandas", "-q", "status=TODOS", "--all", "--page-size", "2")
        self.assertEqual(code, 0)
        self.assertEqual([item["id"] for item in json.loads(out)], [1, 2, 3, 4, 5])
        queries = [urllib.parse.parse_qs(urllib.parse.urlparse(r.full_url).query) for r in transport.requests[1:]]
        self.assertEqual([q["page"] for q in queries], [["1"], ["2"], ["3"]])
        self.assertTrue(all(q["status"] == ["TODOS"] and q["size"] == ["2"] for q in queries))

    def test_all_pages_uses_object_filter_style_and_content_wrapper(self):
        pages = {"1": {"content": [{"id": 1}, {"id": 2}]}, "2": {"content": []}}
        self.patch({"/api/publica/usuarios": lambda q, r: Response(pages[q["pagina"][0]])})
        code, out, _ = run("call", "GET", "/api/publica/usuarios", "--all", "--page-size", "2")
        self.assertEqual(code, 0)
        self.assertEqual([item["id"] for item in json.loads(out)], [1, 2])

    def test_all_pages_stops_when_route_ignores_pagination(self):
        transport = self.patch({"/api/publica/v2/demandas": lambda q, r: Response([{"id": 1}, {"id": 2}])})
        code, out, _ = run("call", "GET", "/api/publica/v2/demandas", "--all", "--page-size", "2")
        self.assertEqual(code, 0)
        self.assertEqual(len(json.loads(out)), 2)
        self.assertEqual(len(transport.requests), 3)

    def test_all_rejects_route_without_pagination(self):
        self.patch({})
        code, _, err = run("call", "GET", "/api/publica/equipes", "--all")
        self.assertEqual(code, 1)
        self.assertIn("não declara paginação", err)

    def test_body_json_from_file_and_invalid_body(self):
        transport = self.patch({"/api/publica/v2/demandas": lambda q, r: Response({"ticketKey": 9}, 201)})
        with tempfile.TemporaryDirectory() as tmp:
            body = Path(tmp, "demanda.json")
            body.write_text('{"titulo": "Nova", "projeto": {"projetoKey": 2}}', encoding="utf-8")
            code, out, _ = run("call", "POST", "/api/publica/v2/demandas", "--body", f"@{body}")
        self.assertEqual((code, json.loads(out)), (0, {"ticketKey": 9}))
        request = transport.requests[0]
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.get_header("Content-type"), "application/json")
        self.assertEqual(json.loads(request.data), {"titulo": "Nova", "projeto": {"projetoKey": 2}})
        code, _, err = run("call", "POST", "/api/publica/v2/demandas", "--body", "{titulo")
        self.assertEqual(code, 1)
        self.assertIn("--body não é JSON válido", err)

    def test_multipart_upload_and_binary_download(self):
        transport = self.patch({
            "/api/publica/tickets/7/anexos": lambda q, r: Response(b"PDF", content_type="application/pdf")
            if r.get_method() == "GET" else Response([{"anexoKey": 1}]),
        })
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp, "nota.txt")
            source.write_text("conteúdo", encoding="utf-8")
            code, _, _ = run("call", "POST", "/api/publica/tickets/7/anexos", "--file", f"anexos={source}")
            self.assertEqual(code, 0)
            upload = transport.requests[0]
            self.assertTrue(upload.get_header("Content-type").startswith("multipart/form-data; boundary="))
            self.assertIn(b'name="anexos"; filename="nota.txt"', upload.data)
            self.assertIn("conteúdo".encode(), upload.data)
            target = Path(tmp, "baixado.pdf")
            code, out, _ = run("call", "GET", "/api/publica/tickets/7/anexos", "--out", str(target))
            self.assertEqual(code, 0)
            self.assertEqual(target.read_bytes(), b"PDF")
            self.assertEqual(json.loads(out)["bytes"], 3)

    def test_ops_and_describe_read_instance_spec(self):
        self.patch({})
        code, out, _ = run("ops", "--grep", "demandas")
        self.assertEqual(code, 0)
        self.assertEqual(len(out.strip().splitlines()), 2)
        code, out, _ = run("describe", "POST", "/api/publica/v2/demandas")
        self.assertEqual(code, 0)
        self.assertIn("titulo: string (obrigatório) — Titulo", out)
        self.assertIn("projetoKey: integer (obrigatório)", out)
        code, out, _ = run("describe", "GET", "/api/publica/usuarios")
        self.assertIn("Objeto enviado como campos de query separados", out)
        self.assertIn("resultadosPorPagina: integer", out)
        code, _, err = run("describe", "GET", "/api/publica/inexistente")
        self.assertEqual(code, 1)
        self.assertIn("Operação ausente", err)


def cookie(name, value):
    return http.cookiejar.Cookie(0, name, value, None, False, "exemplo.acelerato.com", False, False, "/", True,
                                 False, None, False, None, None, {})


class WebResponse(Response):
    def __init__(self, payload, path):
        super().__init__(payload)
        self.path = path

    def geturl(self):
        return BASE + self.path


class WebOpener:
    """Simula a interface: login por formulário, cookies de sessão e rotas JSON de tarefas."""

    def __init__(self, jar, routes, login_ok=True):
        self.jar, self.routes, self.login_ok, self.requests = jar, routes, login_ok, []

    def open(self, request, timeout):
        self.requests.append(request)
        path = urllib.parse.urlparse(request.full_url).path
        if path == "/login/normal":
            return WebResponse(b'<input type="hidden" name="_csrf" value="csrf-1"/>', path)
        if path == "/logar":
            if not self.login_ok:
                return WebResponse(b"", "/login/normal")
            self.jar.set_cookie(cookie("SESSION", "s1"))
            self.jar.set_cookie(cookie("XSRF-TOKEN", "x%2B1"))
            return WebResponse(b"", "/home")
        result = self.routes[path]
        return result(request) if callable(result) else result


PUBLIC_TASKS = {"links": [], "content": [
    {"ticketTarefaKey": 3, "ticketKey": 30, "kanbanStatusKey": 43, "tipoDeTarefaKey": 0, "esforco": 5, "descricao": "Antiga"},
]}
SESSION_TASKS = [{"ticketTarefaKey": 3, "descricao": "Antiga", "etapaTarefa": "Doing", "etapaFim": False, "esforco": 5,
                  "dataLimite": "30/12/2026", "responsavel": {"usuarioKey": 9}}]


def saved(request):
    body = json.loads(request.data)
    return WebResponse([{"ticketTarefaKey": body["ticketTarefaKey"] or 7, "descricao": body["tarefas"],
                         "kanbanStatusKey": body["kanbanStatusKey"], "tipoDeTarefaKey": 0, "esforco": "2",
                         "responsavelKey": body["responsavelKey"], "dataLimite": "31/12/2026"}], request.selector)


@mock.patch.dict(os.environ, {**ENV, "ACELERATO_PASSWORD": "senha;com#especiais"}, clear=False)
class TarefasTest(unittest.TestCase):
    def web(self, routes, login_ok=True):
        holder = {}

        def build_opener(processor):
            holder["opener"] = WebOpener(processor.cookiejar, routes, login_ok)
            return holder["opener"]

        patcher = mock.patch("urllib.request.build_opener", build_opener)
        patcher.start()
        self.addCleanup(patcher.stop)
        public = mock.patch("urllib.request.urlopen", Transport({"/api/publica/tickets/30/tarefas": Response(PUBLIC_TASKS)}))
        public.start()
        self.addCleanup(public.stop)
        return holder

    def test_criar_logs_in_and_sends_task_with_midday_due_date(self):
        holder = self.web({"/tickets/30/salvarTarefa": saved})
        code, out, _ = run("tarefas", "criar", "30", "--descricao", " T2.1 Investigação: contas ", "--etapa", "42",
                           "--responsavel", "3", "--data-limite", "2026-12-31", "--esforco", "2")
        self.assertEqual(code, 0)
        login, save = holder["opener"].requests[1], holder["opener"].requests[2]
        self.assertEqual(urllib.parse.parse_qs(login.data.decode()),
                         {"email": ["pessoa@exemplo.com"], "password": ["senha;com#especiais"], "_csrf": ["csrf-1"]})
        self.assertEqual(save.get_header("X-xsrf-token"), "x+1")
        self.assertEqual(json.loads(save.data), {
            "ticketTarefaKey": None, "tarefas": "T2.1 Investigação: contas", "tipoDeTarefaKey": None,
            "kanbanStatusKey": 42, "responsavelKey": 3, "dataLimite": "2026-12-31T12:00:00.000", "esforco": 2,
            "camposPersonalizados": []})
        self.assertEqual(json.loads(out), [{"ticketTarefaKey": 7, "descricao": "T2.1 Investigação: contas",
                                            "kanbanStatusKey": 42, "tipoDeTarefaKey": None, "esforco": 2,
                                            "responsavelKey": 3, "dataLimite": "2026-12-31"}])

    def test_invalid_description_and_date_fail_before_saving(self):
        holder = self.web({})
        cases = ((["--descricao", "a; b"], "não pode conter ';'"), (["--descricao", "  "], "não pode ser vazia"),
                 (["--descricao", "x" * 5001], "limite é 5000"),
                 (["--descricao", "ok", "--data-limite", "31/12/2026"], "AAAA-MM-DD"))
        for extra, message in cases:
            code, _, err = run("tarefas", "criar", "30", "--etapa", "42", *extra)
            self.assertEqual(code, 1)
            self.assertIn(message, err)
        paths = {urllib.parse.urlparse(r.full_url).path for r in holder["opener"].requests}
        self.assertNotIn("/tickets/30/salvarTarefa", paths)

    def test_editar_keeps_fields_not_informed_and_reports_missing_task(self):
        holder = self.web({"/v2/tickets/30/tarefas/list": WebResponse(SESSION_TASKS, "/v2/tickets/30/tarefas/list"),
                           "/tickets/30/salvarTarefa": saved})
        code, _, _ = run("tarefas", "editar", "30", "3", "--descricao", "Nova")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(holder["opener"].requests[-1].data), {
            "ticketTarefaKey": 3, "tarefas": "Nova", "tipoDeTarefaKey": None, "kanbanStatusKey": 43,
            "responsavelKey": 9, "dataLimite": "2026-12-30T12:00:00.000", "esforco": 5, "camposPersonalizados": []})
        code, _, err = run("tarefas", "editar", "30", "99", "--descricao", "x")
        self.assertEqual((code, err.strip()), (1, "erro: Tarefa 99 não encontrada no ticket 30."))

    def test_etapa_and_excluir_use_interface_routes(self):
        holder = self.web({"/tickets/30/mudarStatusDasTarefas": WebResponse(True, "/tickets/30/mudarStatusDasTarefas"),
                           "/tickets/30/excluirTarefa/3": WebResponse(True, "/tickets/30/excluirTarefa/3")})
        code, out, _ = run("tarefas", "etapa", "30", "3", "4", "--etapa", "47")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(holder["opener"].requests[-1].data), {"ticketTarefaKeys": [3, 4], "kanbanStatusKey": 47})
        code, out, _ = run("tarefas", "excluir", "30", "3")
        self.assertEqual((code, json.loads(out)), (0, {"ticketKey": 30, "excluida": 3}))
        self.assertEqual(holder["opener"].requests[-1].get_method(), "POST")

    def test_login_refused_expired_session_and_missing_password(self):
        self.web({}, login_ok=False)
        code, _, err = run("tarefas", "listar", "30")
        self.assertEqual(code, 1)
        self.assertIn("Login na interface recusado", err)
        self.web({"/v2/tickets/30/tarefas/list": WebResponse(b"<html>", "/login/normal")})
        code, _, err = run("tarefas", "listar", "30")
        self.assertEqual(code, 1)
        self.assertIn("redirecionou para o login", err)
        with mock.patch.dict(os.environ, {"ACELERATO_PASSWORD": ""}):
            code, _, err = run("tarefas", "listar", "30")
        self.assertEqual((code, err.strip()), (1, "erro: Defina ACELERATO_PASSWORD para as rotas de tarefas."))


if __name__ == "__main__":
    unittest.main()
