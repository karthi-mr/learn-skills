"""Short-lived storage of compiled React previews, served to a sandboxed iframe.

The preview page gets its own strict Content-Security-Policy: only its own inline scripts (nonce),
no network access, and `sandbox allow-scripts` so it runs in an opaque origin — it can't read the
app's localStorage (login token) or cookies even if opened directly.
"""

from __future__ import annotations

import html
import re
import secrets
import threading
import time

TTL_SECONDS = 600
MAX_ENTRIES = 500

_store: dict[str, tuple[float, str]] = {}
_lock = threading.Lock()

BRIDGE = r"""
(function () {
  function fmt(v) {
    try {
      if (v instanceof Error) return v.message;
      if (typeof v === 'string') return v;
      return JSON.stringify(v, null, 1);
    } catch (e) { return String(v); }
  }
  function send(type, args) {
    try { parent.postMessage({ __skillforge: true, type: type, args: Array.prototype.map.call(args, fmt) }, '*'); } catch (e) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function (k) {
    var orig = console[k];
    console[k] = function () { send(k, arguments); orig.apply(console, arguments); };
  });
  window.addEventListener('error', function (e) { send('error', [e.message]); });
  window.addEventListener('unhandledrejection', function (e) { send('error', ['Unhandled promise rejection: ' + fmt(e.reason)]); });
  // Report the body's own height: <html> always fills the iframe, so it never sees content grow or shrink.
  function size() { if (document.body) send('size', [String(Math.ceil(document.body.getBoundingClientRect().height))]); }
  function observe() {
    size();
    if (window.ResizeObserver && document.body) new ResizeObserver(size).observe(document.body);
  }
  if (document.body) observe(); else document.addEventListener('DOMContentLoaded', observe);
  window.addEventListener('load', size);
})();
"""

STYLE = """
:root { color-scheme: light dark; font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif; }
body { margin: 0; padding: 16px; font-size: 15px; line-height: 1.5; background: #fff; color: #1b1f33; }
@media (prefers-color-scheme: dark) { body { background: #0f1428; color: #e9ecff; } }
button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #8884; background: #7c5cff; color: #fff; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
input, select, textarea { font: inherit; padding: 6px 10px; border-radius: 8px; border: 1px solid #8886; background: transparent; color: inherit; }
.__sf_err { color: #ff5c7a; white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 13px; }
"""


def save(js: str, css: str = "") -> str:
    """Store a compiled preview (and the CSS its files import) → its id."""
    nonce = secrets.token_urlsafe(18)
    safe_js = js.replace("</script", "<\\/script")
    own_css = "<style>" + re.sub(r"</(style)", r"<\\/\1", css, flags=re.IGNORECASE) + "</style>" if css else ""
    page = (
        "<!doctype html><html><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        f"<title>Preview</title><style>{STYLE}</style>{own_css}</head><body><div id=\"root\"></div>"
        f"<script nonce=\"{html.escape(nonce)}\">{BRIDGE}</script>"
        f"<script nonce=\"{html.escape(nonce)}\">{safe_js}</script></body></html>"
    )
    pid = secrets.token_urlsafe(24)
    now = time.monotonic()
    with _lock:
        for k in [k for k, (exp, _) in _store.items() if exp < now]:
            del _store[k]
        while len(_store) >= MAX_ENTRIES:
            _store.pop(next(iter(_store)))
        _store[pid] = (now + TTL_SECONDS, page + f"<!--nonce:{nonce}-->")
    return pid


def load(pid: str) -> tuple[str, str] | None:
    """Return (html, nonce) or None if unknown/expired."""
    with _lock:
        item = _store.get(pid)
    if not item or item[0] < time.monotonic():
        return None
    page, _, tail = item[1].rpartition("<!--nonce:")
    return page, tail.removesuffix("-->")


def csp(nonce: str) -> str:
    # allow-forms lets <form onSubmit> fire its submit event (without it the browser drops the event entirely);
    # form-action 'none' still stops any form from actually sending data anywhere.
    return (
        f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; "
        "img-src data: https:; font-src data:; connect-src 'none'; base-uri 'none'; "
        "form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-modals allow-forms"
    )
