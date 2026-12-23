"""Live web apps: a project's FastAPI app runs as a live server behind /api/preview/app/<token>/ so it can be opened
in a browser tab — /docs, /openapi.json and every route — with state kept between requests until a restart."""
import pytest
from fastapi.testclient import TestClient

from app.grader.live_apps import LiveAppManager, module_name
from app.main import app as platform
from app.routers import projects
from app.routers.projects import _app_cookies

APP = '''
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

app = FastAPI(title="Todo")
items = {}

class Item(BaseModel):
    title: str = Field(min_length=1)

@app.post("/items", status_code=201)
def add(item: Item):
    items[len(items) + 1] = item
    print("added", item.title)
    return {"id": len(items), **item.model_dump()}

@app.get("/items/{i}")
def get(i: int):
    if i not in items:
        raise HTTPException(404, "not found")
    return items[i]

@app.get("/cookie")
def cookie(response: Response):
    response.set_cookie("session", "abc", path="/", domain="example.com")
    return {"ok": True}

@app.get("/boom")
def boom():
    return 1 / 0
'''


@pytest.fixture()
def manager(monkeypatch):
    m = LiveAppManager()
    monkeypatch.setattr(projects, "live_apps", m)
    yield m
    m.shutdown_all()


@pytest.fixture()
def client():
    return TestClient(platform, base_url="http://localhost:8080")


def test_module_names():
    assert module_name("main.py") == "main"
    assert module_name("app/main.py") == "app.main"


def test_the_app_runs_with_docs_and_keeps_its_state(manager, client):
    r = manager.start(1, "fastapi/m1", "app/main.py", {"app/main.py": APP, "app/__init__.py": ""})
    assert r["running"] and r["error"] is None and r["docs"] == "/docs" and r["scalar"] == "/scalar"
    url = r["url"]
    assert url.startswith("/api/preview/app/") and url.endswith("/")
    assert {"path": "/items", "methods": ["POST"]} in r["routes"]

    docs = client.get(url + "docs")
    assert docs.status_code == 200 and f"{url}openapi.json" in docs.text          # Swagger UI finds the spec
    csp = docs.headers["content-security-policy"]
    assert csp.startswith("sandbox allow-scripts") and "allow-same-origin" not in csp   # opaque origin
    spec = client.get(url + "openapi.json").json()
    assert spec["info"]["title"] == "Todo" and spec["servers"] == [{"url": url.rstrip("/")}]   # "Try it out" works

    assert client.post(url + "items", json={"title": "milk"}).json() == {"id": 1, "title": "milk"}
    assert client.get(url + "items/1").json() == {"title": "milk"}                 # state survives between requests
    assert client.get(url + "items/9").status_code == 404
    assert client.post(url + "items", json={"title": ""}).status_code == 422
    boom = client.get(url + "boom")
    assert boom.status_code == 500 and "ZeroDivisionError" in boom.text            # the traceback, like a debug server
    assert "added milk" in manager.status(1, "fastapi/m1")["log"]

    cookie = client.get(url + "cookie")
    assert all(f"Path={url}" in c and "example.com" not in c for c in cookie.headers.get_list("set-cookie"))

    pre = client.options(url + "items", headers={"Origin": "null", "Access-Control-Request-Method": "POST",
                                                 "Access-Control-Request-Headers": "authorization,content-type"})
    assert pre.status_code == 204 and pre.headers["access-control-allow-origin"] == "*"
    assert "authorization" in pre.headers["access-control-allow-headers"]
    assert client.get(url.rstrip("/"), follow_redirects=False).status_code == 307


def test_restart_keeps_the_url_and_resets_the_state(manager, client):
    first = manager.start(1, "fastapi/m1", "main.py", {"main.py": APP})
    client.post(first["url"] + "items", json={"title": "milk"})
    again = manager.start(1, "fastapi/m1", "main.py", {"main.py": APP})
    assert again["url"] == first["url"]                                            # an open tab keeps working
    assert client.get(again["url"] + "items/1").status_code == 404


def test_the_url_survives_a_server_restart():
    # a fresh manager (the server restarted or was redeployed) gives the same URL, so an open tab works again after Run
    token = LiveAppManager().token_for(1, "fastapi/m1")
    assert LiveAppManager().token_for(1, "fastapi/m1") == token and len(token) == 24
    assert len({token, LiveAppManager.token_for(2, "fastapi/m1"), LiveAppManager.token_for(1, "fastapi/m2")}) == 3


def test_one_app_per_learner_and_stop(manager, client):
    a = manager.start(1, "fastapi/m1", "main.py", {"main.py": APP})
    b = manager.start(1, "fastapi/m2", "main.py", {"main.py": APP})
    other = manager.start(2, "fastapi/m1", "main.py", {"main.py": APP})
    assert a["url"] != b["url"] != other["url"]
    assert client.get(a["url"] + "docs").status_code == 404                        # replaced by the learner's newer app
    assert client.get(b["url"] + "docs").status_code == 200
    assert client.get(other["url"] + "docs").status_code == 200                    # someone else's is untouched
    assert manager.stop(1, "fastapi/m2") and not manager.status(1, "fastapi/m2")["running"]
    assert client.get(b["url"] + "docs").status_code == 404


def test_an_app_that_does_not_import_reports_why(manager):
    r = manager.start(1, "fastapi/m1", "main.py", {"main.py": "import nosuchmodule\n"})
    assert not r["running"] and "ModuleNotFoundError" in r["error"]
    r = manager.start(1, "fastapi/m1", "main.py", {"main.py": "x = 1\n"})
    assert not r["running"] and "No web app found" in r["error"]
    r = manager.start(1, "fastapi/m1", "main.py", {"main.py": "from fastapi import FastAPI\napi = FastAPI()\n"})
    assert r["running"]                                                            # any variable name works


def test_unknown_token_is_a_friendly_404(client):
    r = client.get("/api/preview/app/not-a-real-token/docs")
    assert r.status_code == 404 and "isn't running" in r.text


def test_cookies_stay_under_the_app_and_work_in_its_tab():
    where = "Path=/api/preview/app/t/"
    plain, cross_site = _app_cookies("a=1; Path=/; Domain=x.com; HttpOnly; SameSite=Lax", "/api/preview/app/t")
    assert plain == f"a=1; HttpOnly; {where}"
    assert cross_site == f"a=1; HttpOnly; {where}; SameSite=None; Secure"      # the tab's forms count as cross-site
    assert _app_cookies("a=1; Secure", "/api/preview/app/t") == [f"a=1; {where}; SameSite=None; Secure"]
    assert _app_cookies("path=1", "/api/preview/app/t")[0] == f"path=1; {where}"      # a cookie that's called "path"


ROUTED = {
    "app/__init__.py": "",
    "app/routes.py": "from fastapi import APIRouter\nrouter = APIRouter()\n\n@router.get('/things')\ndef things():\n    return []\n",
    "app/main.py": "from fastapi import FastAPI\nfrom app.routes import router\n\ndef create_app():\n    app = FastAPI()\n"
                   "    app.include_router(router, prefix='/api/v1')\n    return app\n\napp = create_app()\n",
}


def test_routes_added_with_include_router_are_listed(manager, client):
    r = manager.start(1, "fastapi/m3", "app/main.py", ROUTED)
    assert {"path": "/api/v1/things", "methods": ["GET"]} in r["routes"]          # from the OpenAPI schema
    assert client.get(r["url"] + "api/v1/things").json() == []


def test_the_playground_python_tab_runs_an_app_too(manager, client, monkeypatch):
    from types import SimpleNamespace

    from app.routers.playground import PlaygroundAppIn, playground_app_status, start_playground_app, stop_playground_app
    user = SimpleNamespace(id=42)
    body = PlaygroundAppIn(code="from fastapi import FastAPI\nfrom helpers import hello\napp = FastAPI()\n\n"
                                "@app.get('/')\ndef home():\n    return {'msg': hello()}\n",
                           files=[{"name": "helpers.py", "content": "def hello():\n    return 'hi'\n"}])
    import app.routers.playground as pg
    monkeypatch.setattr(pg, "live_apps", manager)
    r = start_playground_app(body, user)
    assert r["running"] and client.get(r["url"]).json() == {"msg": "hi"}            # its other files import fine
    assert playground_app_status(user)["running"]
    assert stop_playground_app(user) == {"stopped": True}


def test_an_html_page_opens_in_a_tab_of_its_own(client):
    from app import web_runner
    page = web_runner.standalone("<!doctype html><html><head><title>T</title></head><body><h1>Hi</h1></body></html>", "h1{color:red}")
    assert "<style>\nh1{color:red}\n</style></head>" in page                       # the CSS lands in <head>
    bare = web_runner.standalone("<h1>Hi</h1>", "</style><script>x</script>")
    assert bare.startswith("<!doctype html>") and "<\\/style>" in bare and "<h1>Hi</h1></body>" in bare
    pid = web_runner.save_page("<h1>Hi</h1>", "")
    r = client.get(f"/api/preview/page/{pid}")
    csp = r.headers["content-security-policy"]
    assert r.status_code == 200 and "<h1>Hi</h1>" in r.text
    assert "sandbox allow-scripts" in csp and "allow-same-origin" not in csp and "connect-src 'none'" in csp
    assert client.get("/api/preview/page/nope").status_code == 404


def _react_kit_ready():
    from app.config import get_settings
    return (get_settings().react_kit / "node_modules" / "esbuild").exists()


@pytest.mark.skipif(not _react_kit_ready(), reason="the React toolkit ships in the Docker image")
def test_a_react_project_builds_for_a_preview():
    from app.grader.service import compile_react_project
    one = compile_react_project("app.jsx", {"app.jsx": "export default function App() { return <h1>Hi</h1> }"})
    assert one["ok"] and "Hi" in one["js"]
    many = compile_react_project("components.jsx", {
        "components.jsx": "import './x.css'\nexport function Card() { return <p>card</p> }\n"
                          "export class ApiError extends Error {}\nexport const useThing = () => 1\n",
        "x.css": "p{color:red}",
    })
    assert many["ok"] and "__sf_gallery" in many["js"] and "p{color:red}" in many["css"] and "__sf_item" in many["css"]
    assert "MemoryRouter" not in many["js"]                                         # no router unless the code uses one
    routed = compile_react_project("nav.jsx", {"nav.jsx": "import { Link } from 'react-router-dom'\n"
                                               "export function Nav() { return <Link to='/a'>a</Link> }\n"})
    assert routed["ok"]
    broken = compile_react_project("app.jsx", {"app.jsx": "export default function App( { return }"})
    assert not broken["ok"] and broken["error"]


def test_the_app_opens_at_a_scalar_api_reference(manager, client):
    r = manager.start(1, "fastapi/m1", "main.py", {"main.py": APP})
    url = r["url"]
    page = client.get(url + "scalar")
    assert page.status_code == 200 and "Scalar.createApiReference" in page.text
    assert f'"{url}openapi.json"' in page.text                                     # the spec under the app's prefix
    assert '"telemetry": false' in page.text and "proxyUrl" not in page.text        # no telemetry, no request proxy
    assert '"showDeveloperTools": "never"' in page.text and "_integration" not in page.text   # no scalar.com services
    assert page.text.index("Object.defineProperty(window, name") < page.text.index("cdn.jsdelivr.net")   # storage first
    assert "/scalar" not in [x["path"] for x in r["routes"]]                         # not one of the learner's routes
    assert "/scalar" not in client.get(url + "openapi.json").json()["paths"]


def test_scalar_steps_aside_for_an_app_with_its_own_scalar_route(manager):
    own = "from fastapi import FastAPI\napp = FastAPI()\n\n@app.get('/scalar')\ndef mine():\n    return {'mine': True}\n"
    assert manager.start(1, "fastapi/m1", "main.py", {"main.py": own})["scalar"] == "/_docs/scalar"
    no_docs = "from fastapi import FastAPI\napp = FastAPI(openapi_url=None)\n"
    assert manager.start(1, "fastapi/m1", "main.py", {"main.py": no_docs})["scalar"] is None
    starlette = "from starlette.applications import Starlette\napp = Starlette()\n"
    assert manager.start(1, "fastapi/m1", "main.py", {"main.py": starlette})["scalar"] is None


FLASK_APP = '''
from flask import Flask, redirect, request, session, url_for

app = Flask(__name__)
app.secret_key = "dev"
notes = []

@app.get("/")
def home():
    return {"notes": notes, "self": url_for("home"), "add": url_for("add", _external=True)}

@app.post("/notes")
def add():
    notes.append(request.get_json()["text"])
    session["count"] = len(notes)
    return redirect(url_for("home"))

@app.get("/notes/<int:i>")
def note(i):
    return notes[i]

@app.get("/boom")
def boom():
    return 1 / 0
'''


def test_a_flask_app_runs_under_the_prefix(manager, client):
    r = manager.start(1, "flask/m1", "main.py", {"main.py": FLASK_APP})
    assert r["running"] and r["error"] is None and r["scalar"] is None            # no OpenAPI spec: opens at /
    url = r["url"]
    assert {"path": "/notes/<int:i>", "methods": ["GET"]} in r["routes"]          # from app.url_map
    home = client.get(url).json()
    assert home["self"] == url and home["add"].endswith(url + "notes")            # url_for() knows the mount point
    added = client.post(url + "notes", json={"text": "milk"}, follow_redirects=False)
    assert added.status_code == 302 and added.headers["location"] == url
    assert all(f"Path={url}" in c for c in added.headers.get_list("set-cookie"))   # the session stays under the app
    assert client.get(url + "notes/0").text == "milk"                             # state survives between requests
    assert client.get(url + "nope").status_code == 404
    boom = client.get(url + "boom")
    assert boom.status_code == 500 and "ZeroDivisionError" in boom.text


DJANGO_APP = '''
import django
from django.conf import settings

settings.configure(DEBUG=True, SECRET_KEY="dev", ROOT_URLCONF=__name__, INSTALLED_APPS=[__name__],
                   MIDDLEWARE=["django.middleware.common.CommonMiddleware", "django.middleware.csrf.CsrfViewMiddleware"],
                   DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": "notes.sqlite3"}})
django.setup()

from django.core.wsgi import get_wsgi_application
from django.db import connection, models
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404, redirect
from django.urls import path, reverse


class Note(models.Model):
    text = models.CharField(max_length=100)


def home(request):
    return JsonResponse({"notes": list(Note.objects.values_list("text", flat=True)), "self": reverse("home"), "token": get_token(request)})


def add(request):
    Note.objects.create(text=request.POST["text"])
    return redirect("home")


def note(request, pk):
    return JsonResponse({"text": get_object_or_404(Note, pk=pk).text})


def boom(request):
    return 1 / 0


urlpatterns = [path("", home, name="home"), path("notes/", add), path("notes/<int:pk>/", note), path("boom/", boom)]
with connection.schema_editor() as db:
    db.create_model(Note)
app = get_wsgi_application()
'''


def test_a_django_app_runs_under_the_prefix(manager, client):
    r = manager.start(1, "django/m1", "main.py", {"main.py": DJANGO_APP})
    assert r["running"] and r["error"] is None
    url = r["url"]
    assert {"path": "/notes/<int:pk>/", "methods": ["GET"]} in r["routes"]
    page = client.get(url)
    home = page.json()
    assert home["self"] == url and home["notes"] == []
    form = {"text": "milk", "csrfmiddlewaretoken": home["token"]}
    csrf = page.headers["set-cookie"].split(";")[0]
    # a browser tab with an opaque origin sends "Origin: null"
    added = client.post(url + "notes/", data=form, headers={"Origin": "null", "Cookie": csrf}, follow_redirects=False)
    assert added.status_code == 302 and added.headers["location"] == url
    assert client.post(url + "notes/", data={"text": "no token"}).status_code == 403         # CSRF is still checked
    assert client.get(url).json()["notes"] == ["milk"]
    assert client.get(url + "notes/1/").json() == {"text": "milk"} and client.get(url + "notes/9/").status_code == 404
    assert "ZeroDivisionError" in client.get(url + "boom/").text


def test_a_django_apps_static_files_are_under_the_prefix(manager, client):
    code = """
from django.conf import settings
settings.configure(DEBUG=True, SECRET_KEY="dev", ROOT_URLCONF=__name__, STATIC_URL="%s", INSTALLED_APPS=["django.contrib.staticfiles", "shop"],
                   TEMPLATES=[{"BACKEND": "django.template.backends.django.DjangoTemplates"}])
from django.core.wsgi import get_wsgi_application
from django.http import HttpResponse
from django.template import engines
from django.urls import path
app = get_wsgi_application()
page = engines["django"].from_string("{%% load static %%}{%% static 'shop/site.css' %%}")
urlpatterns = [path("", lambda request: HttpResponse(page.render()))]
"""
    for n, static_url in enumerate(("static/", "/assets/")):
        files = {"main.py": code % static_url, "shop/__init__.py": "", "shop/static/shop/site.css": "h1 { color: green }"}
        r = manager.start(1, f"django/s{n}", "main.py", files)
        assert r["running"] and r["error"] is None, r
        css = client.get(r["url"]).text
        assert css == r["url"] + static_url.lstrip("/") + "shop/site.css"
        assert client.get(css).text == "h1 { color: green }"
        assert client.get(css + ".nope").status_code == 404


def test_the_grader_sends_requests_to_a_django_app():
    from app.grader.service import run_playground

    r = run_playground(DJANGO_APP, {"method": "GET", "path": "/notes/5/"})
    assert r["ok"] and r["response"]["status"] == 404
    r = run_playground(DJANGO_APP, {"method": "GET", "path": "/"})
    assert r["response"]["status"] == 200, r
