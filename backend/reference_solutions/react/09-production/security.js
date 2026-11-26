// Phase 9 — security helpers (reference solution)
const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE']);
const DEFAULT_TAGS = ['b', 'i', 'em', 'strong', 'a', 'p', 'ul', 'ol', 'li', 'br', 'code'];

export function isSafeUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    // The URL parser strips leading whitespace and tabs/newlines, just like browsers do.
    const parsed = new URL(url, 'https://relative.invalid/');
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function sanitizeHtml(html, { allowedTags = DEFAULT_TAGS } = {}) {
  const allowed = new Set(allowedTags.map((t) => t.toUpperCase()));
  const doc = new DOMParser().parseFromString('<!doctype html><body><div id="root"></div></body>', 'text/html');
  const root = doc.getElementById('root');
  root.innerHTML = html; // inert document: scripts don't run, images don't load

  const clean = (parent) => {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType === 3) continue; // text
      if (node.nodeType !== 1) { node.remove(); continue; } // comments etc.
      if (DROP_WITH_CONTENT.has(node.tagName)) { node.remove(); continue; }
      clean(node);
      if (!allowed.has(node.tagName)) { node.replaceWith(...node.childNodes); continue; }
      for (const attr of [...node.attributes]) {
        const keep = node.tagName === 'A' && attr.name === 'href' && isSafeUrl(attr.value);
        if (!keep) node.removeAttribute(attr.name);
      }
      if (node.tagName === 'A') node.setAttribute('rel', 'noopener noreferrer');
    }
  };
  clean(root);
  return root.innerHTML;
}
