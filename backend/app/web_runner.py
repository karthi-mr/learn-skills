"""The HTML & CSS runner: one static page that shows a learner's HTML and CSS and checks it.

Lessons (```web-run, ```web-challenge), the Playground's HTML & CSS tab and the module skills tests load it in an
iframe from /api/preview/web-runner and talk to it with postMessage:

  parent → {type: "render", id, html, css}       the page replaces its document with the learner's HTML + CSS
  parent → {type: "check", id, checks: [test]}   each test is a JavaScript expression evaluated against the page
  runner → {type: "ready" | "rendered" | "size" | "checked" | "link" | "submit", …}

Isolation comes from the response's own Content-Security-Policy: `sandbox allow-scripts allow-forms` gives the page
an opaque origin (no access to this app's storage, cookies or DOM), `connect-src 'none'` blocks network requests and
only this page's own nonce'd script runs — the learner's <script> tags and onclick="…" attributes never execute.
`'unsafe-eval'` is allowed so the checks (written by the course, sent by the app) can be evaluated; a learner's code
can't reach eval because none of it runs. Images, fonts and stylesheets may load over https so pages can use
pictures and Google Fonts.
"""

from __future__ import annotations

import html
import secrets
import threading
import time

RUNNER_JS = r"""
(function () {
  var send = function (msg) { msg.__sfweb = true; parent.postMessage(msg, '*'); };
  var src = { html: '', css: '' };
  var observer = null;

  function sizeNow() {
    var d = document.documentElement, b = document.body;
    return Math.max(d ? d.scrollHeight : 0, b ? b.scrollHeight : 0);
  }
  function watch() {
    if (observer) observer.disconnect();
    if (!window.ResizeObserver) return;
    var last = -1;
    observer = new ResizeObserver(function () { var h = sizeNow(); if (h !== last) { last = h; send({ type: 'size', height: h }); } });
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
  }

  function render(htmlSrc, cssSrc) {
    src = { html: htmlSrc || '', css: cssSrc || '' };
    var doc = new DOMParser().parseFromString(src.html, 'text/html');
    // scripts never run here; drop them (and meta refresh) so the DOM matches what's on screen
    Array.prototype.forEach.call(doc.querySelectorAll('script, meta[http-equiv], base'), function (n) { n.remove(); });
    var style = doc.createElement('style');
    style.id = '__sf_css';
    style.textContent = src.css;
    doc.head.appendChild(style);
    document.replaceChild(document.importNode(doc.documentElement, true), document.documentElement);
    watch();
  }

  // links and forms must not navigate away from the runner
  window.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    e.preventDefault();
    if (href.charAt(0) === '#') {
      var id = decodeURIComponent(href.slice(1));
      var t = id ? document.getElementById(id) : document.body;
      if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (id) { try { history.replaceState(null, '', '#' + id); } catch (err) { /* opaque origin */ } }
      return;
    }
    send({ type: 'link', href: href, target: a.getAttribute('target') || '' });
  }, true);
  window.addEventListener('submit', function (e) {
    var by = e.submitter, how = (by && by.getAttribute('formmethod')) || e.target.getAttribute('method') || '';
    if (how.toLowerCase() === 'dialog') return;        // <form method="dialog"> sends nothing: it closes its dialog
    e.preventDefault();
    var fields = [];
    try { new FormData(e.target).forEach(function (v, k) { fields.push([k, typeof v === 'string' ? v : (v && v.name) || '']); }); } catch (err) { /* ignore */ }
    send({ type: 'submit', fields: fields });
  }, true);

  // ---- helpers the checks use: count('li') >= 3, css('h1', 'color') === 'rgb(255, 0, 0)', rect('.card').width < 400 …
  function el(x) { return typeof x === 'string' ? document.querySelector(x) : x || null; }
  var helpers = {
    $: function (s) { return document.querySelector(s); },
    $$: function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); },
    count: function (s) { return document.querySelectorAll(s).length; },
    exists: function (s) { return !!document.querySelector(s); },
    text: function (x) { var e = el(x); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; },
    attr: function (x, n) { var e = el(x); return e ? e.getAttribute(n) : null; },
    has: function (x, n) { var e = el(x); return !!(e && e.hasAttribute(n)); },
    css: function (x, prop, pseudo) { var e = el(x); return e ? getComputedStyle(e, pseudo || null).getPropertyValue(prop).trim() : ''; },
    px: function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; },
    rect: function (x) {
      var e = el(x);
      if (!e) return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
      var r = e.getBoundingClientRect();
      return { x: r.x, y: r.y + scrollY, top: r.top + scrollY, left: r.left, right: r.right, bottom: r.bottom + scrollY, width: r.width, height: r.height };
    },
    color: function (c) {
      var probe = document.createElement('i');
      probe.style.color = '';
      probe.style.color = c;
      if (!probe.style.color) return '';
      document.body.appendChild(probe);
      var v = getComputedStyle(probe).color;
      probe.remove();
      return v;
    },
    sameColor: function (a, b) { var x = helpers.color(a), y = helpers.color(b); return !!x && x === y; },
    matches: function (x, sel) { var e = el(x); return !!(e && e.matches(sel)); },
    all: function (s, fn) { var list = helpers.$$(s); return list.length > 0 && list.every(fn); },
    some: function (s, fn) { return helpers.$$(s).some(fn); },
    get htmlSrc() { return src.html; },
    get cssSrc() { return src.css; },
    cssHas: function (re) { return (typeof re === 'string' ? new RegExp(re, 'i') : re).test(src.css); },
    htmlHas: function (re) { return (typeof re === 'string' ? new RegExp(re, 'i') : re).test(src.html); },
    get vw() { return window.innerWidth; },
    document: document,
    window: window,
  };

  function settle() {      // let layout and fonts catch up (rAF is throttled in hidden frames, so cap the wait)
    return new Promise(function (resolve) {
      var done = false, finish = function () { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(function () { requestAnimationFrame(finish); });
      setTimeout(finish, 60);
    });
  }

  // the frame learns a new size from its parent asynchronously: wait until the viewport is the width asked for
  function waitWidth(width) {
    if (!width) return Promise.resolve();
    var started = Date.now();
    return new Promise(function (resolve) {
      (function poll() {
        if (Math.abs(window.innerWidth - width) <= 1 || Date.now() - started > 4000) resolve();
        else setTimeout(poll, 25);
      })();
    });
  }

  function evaluate(test) {
    try {
      var fn = new Function('h', 'with (h) { return (' + test + '\n); }');
      return { ok: !!fn(helpers) };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err).slice(0, 200) };
    }
  }

  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var msg = e.data || {};
    if (msg.type === 'render') {
      render(msg.html, msg.css);
      settle().then(function () { send({ type: 'rendered', id: msg.id, height: sizeNow() }); });
    } else if (msg.type === 'check') {
      var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      waitWidth(msg.width).then(function () {
        return Promise.race([fonts, new Promise(function (r) { setTimeout(r, 400); })]);
      }).then(settle).then(function () {
        send({ type: 'checked', id: msg.id, results: (msg.checks || []).map(evaluate), width: window.innerWidth });
      });
    }
  });

  send({ type: 'ready' });
})();
"""

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview</title></head><body><script nonce="{nonce}">{js}</script></body></html>"""


def page() -> tuple[str, str]:
    """The runner page with a fresh nonce → (html, nonce)."""
    nonce = secrets.token_urlsafe(18)
    return PAGE.replace("{nonce}", html.escape(nonce)).replace("{js}", RUNNER_JS), nonce


def csp(nonce: str) -> str:
    return (
        f"default-src 'none'; script-src 'nonce-{nonce}' 'unsafe-eval'; style-src 'unsafe-inline' https:; "
        "img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src 'none'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-forms"
    )


# ---- "Open in new tab": the learner's HTML + CSS as a page of its own ----------------------------------------------
# Kept for an hour under an unguessable id. Unlike the runner above, the page's own <script>s run here, as a browser
# would run them — still sandboxed (an opaque origin: no access to this site's storage or login), with no network.

PAGE_TTL_SECONDS = 3600
PAGE_MAX = 500
_pages: dict[str, tuple[float, str]] = {}
_pages_lock = threading.Lock()


def standalone(html_src: str, css: str) -> str:
    """The learner's document with their CSS added at the end of <head> (or at the top when there's no head)."""
    style = "<style>\n" + css.replace("</style", "<\\/style") + "\n</style>" if css.strip() else ""
    low = html_src.lower()
    i = low.find("</head>")
    if i >= 0:
        return html_src[:i] + style + html_src[i:]
    if "<html" in low or "<body" in low or "<!doctype" in low:
        j = low.find("<body")
        return html_src[:j] + style + html_src[j:] if j >= 0 else style + html_src
    return ("<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" "
            "content=\"width=device-width, initial-scale=1\"><title>My page</title>" + style + "</head><body>"
            + html_src + "</body></html>")


def save_page(html_src: str, css: str) -> str:
    pid = secrets.token_urlsafe(24)
    now = time.monotonic()
    with _pages_lock:
        for k in [k for k, (exp, _) in _pages.items() if exp < now]:
            del _pages[k]
        while len(_pages) >= PAGE_MAX:
            _pages.pop(next(iter(_pages)))
        _pages[pid] = (now + PAGE_TTL_SECONDS, standalone(html_src, css))
    return pid


def load_page(pid: str) -> str | None:
    with _pages_lock:
        item = _pages.get(pid)
    return item[1] if item and item[0] >= time.monotonic() else None


PAGE_CSP = ("default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; "
            "img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src 'none'; "
            "base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-forms allow-modals allow-popups")
