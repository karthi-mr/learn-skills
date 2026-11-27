"""Full-text search over every lesson section (titles, summaries and lesson content).

The index is plain Python built lazily from the content registry and rebuilt whenever the registry is
reloaded (a reload swaps in a new ``registry.topics`` dict). With a few hundred sections a linear scan
is a millisecond or two, so no search engine is needed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from threading import Lock

from .content.loader import registry

_FENCE = re.compile(r"^```(\S*)[^\n]*\n(.*?)^```[ \t]*$", re.M | re.S)
_SKIP_BLOCKS = {"chart"}  # JSON data — only noise for search
_MD_NOISE = re.compile(r"\$\$|[#*_`>|]+|\[(?=[^\]]*\]\()|\]\([^)]*\)|<br\s*/?>")
_SPACE = re.compile(r"\s+")
MAX_TERMS = 6
MAX_RESULTS = 40


@dataclass(frozen=True)
class Doc:
    topic_slug: str
    topic_title: str
    module_slug: str
    module_title: str
    module_index: int
    section_slug: str
    section_title: str
    summary: str
    text: str          # plain text, original case (for snippets)
    lower: str         # lower-cased text
    title_l: str
    summary_l: str
    module_l: str


def plain_text(markdown: str) -> str:
    """Markdown → searchable plain text: keep code and callout text, drop fence markers and chart JSON."""
    def block(m: re.Match) -> str:
        kind = m.group(1).lower()
        return " " if kind in _SKIP_BLOCKS else f"\n{m.group(2)}\n"

    text = _FENCE.sub(block, markdown)
    text = _MD_NOISE.sub(" ", text)
    return _SPACE.sub(" ", text).strip()


_lock = Lock()
_cache: tuple[int, list[Doc]] | None = None


def _docs() -> list[Doc]:
    global _cache
    key = id(registry.topics)
    if _cache and _cache[0] == key:
        return _cache[1]
    with _lock:
        if _cache and _cache[0] == key:
            return _cache[1]
        docs = []
        for topic in registry.topics.values():
            for mi, module in enumerate(topic.modules, start=1):
                for s in module.sections:
                    text = plain_text(s.content)
                    docs.append(Doc(
                        topic.slug, topic.title, module.slug, module.title, mi, s.slug, s.title, s.summary,
                        text, text.lower(), s.title.lower(), (s.summary or "").lower(), module.title.lower(),
                    ))
        _cache = (key, docs)
        return docs


def terms_of(query: str) -> list[str]:
    seen: list[str] = []
    for t in re.findall(r"[\w$@./+#-]+", query.lower()):
        t = t.strip(".-")
        if len(t) >= 2 and t not in seen:
            seen.append(t)
    return seen[:MAX_TERMS]


def _snippet(doc: Doc, terms: list[str], width: int = 90) -> str:
    positions = [doc.lower.find(t) for t in terms]
    positions = [p for p in positions if p >= 0]
    if not positions:
        return (doc.summary or doc.text[: width * 2]).strip()
    pos = min(positions)
    start = max(0, pos - width)
    end = min(len(doc.text), pos + width + 40)
    if start > 0:
        space = doc.text.find(" ", start)
        start = space + 1 if 0 <= space < pos else start
    if end < len(doc.text):
        space = doc.text.rfind(" ", pos, end)
        end = space if space > pos else end
    return ("… " if start > 0 else "") + doc.text[start:end].strip() + (" …" if end < len(doc.text) else "")


def search(query: str, topic_slug: str | None = None, module_slug: str | None = None, limit: int = MAX_RESULTS) -> list[dict]:
    terms = terms_of(query)
    if not terms:
        return []
    phrase = " ".join(terms) if len(terms) > 1 else None
    hits = []
    for doc in _docs():
        if topic_slug and doc.topic_slug != topic_slug:
            continue
        if module_slug and doc.module_slug != module_slug:
            continue
        haystack = f"{doc.title_l} {doc.summary_l} {doc.module_l} {doc.lower}"
        if not all(t in haystack for t in terms):
            continue
        score = 0.0
        for t in terms:
            if t in doc.title_l:
                score += 12 + (8 if re.search(rf"(?<!\w){re.escape(t)}(?!\w)", doc.title_l) else 0)
            if t in doc.summary_l:
                score += 5
            if t in doc.module_l:
                score += 2
            score += min(doc.lower.count(t), 12)
        if phrase and (phrase in doc.lower or phrase in doc.title_l):
            score += 15
        hits.append((score, doc))
    hits.sort(key=lambda h: (-h[0], h[1].topic_slug, h[1].module_index))
    return [
        {
            "topic": {"slug": d.topic_slug, "title": d.topic_title},
            "module": {"slug": d.module_slug, "title": d.module_title, "index": d.module_index},
            "section": {"slug": d.section_slug, "title": d.section_title, "summary": d.summary},
            "snippet": _snippet(d, terms),
            "score": round(score, 1),
        }
        for score, d in hits[:limit]
    ]


def best_section(module_slug: str, topic_slug: str, words: list[str], category: str | None = None) -> dict | None:
    """The section of a module whose lesson best covers the given words (used to point hints at a lesson).

    A criterion's category (e.g. "Strings") is a strong signal when it names a section, so it gets a big boost.
    """
    words = [w.lower() for w in words if len(w) >= 3]
    cat_words = [w for w in re.findall(r"[a-z]{3,}", (category or "").lower())]
    if not words and not cat_words:
        return None
    best: tuple[float, Doc] | None = None
    for doc in _docs():
        if doc.topic_slug != topic_slug or doc.module_slug != module_slug:
            continue
        score = 0.0
        for w in words:
            score += 6 * (w in doc.title_l) + 3 * (w in doc.summary_l) + min(doc.lower.count(w), 8)
        score += sum(25 for w in cat_words if w in doc.title_l)
        if score > 0 and (best is None or score > best[0]):
            best = (score, doc)
    if not best:
        return None
    d = best[1]
    return {"slug": d.section_slug, "title": d.section_title}
