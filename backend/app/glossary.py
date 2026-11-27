"""Glossary built from the ```definition boxes in lesson content.

A definition box becomes one entry named after its first **bold** term; a box that lists several terms as
"- **Term** …" bullets becomes one entry per bullet. Built once per content load and cached.
"""

from __future__ import annotations

import re
from typing import Any

from .content.loader import registry

_FENCE = re.compile(r"```definition\n(.*?)```", re.S)
_BOLD = re.compile(r"\*\*(.+?)\*\*")
_BULLET = re.compile(r"^\s*(?:[-*]|\d+\.)\s+\*\*(.+?)\*\*")
_cache: dict[str, Any] = {"key": None, "entries": []}


def _clean(term: str) -> str:
    term = term.replace("`", "").strip(" :.—-")
    return re.sub(r"\s+", " ", term)


def _entries_from_block(block: str) -> list[tuple[str, str]]:
    lines = [l.rstrip() for l in block.strip("\n").splitlines()]
    bullets = [i for i, l in enumerate(lines) if _BULLET.match(l)]
    out: list[tuple[str, str]] = []
    if len(bullets) >= 2:
        intro = "\n".join(lines[: bullets[0]]).strip()
        if intro and (m := _BOLD.search(intro)):
            out.append((_clean(m.group(1)), intro))
        for n, start in enumerate(bullets):
            end = bullets[n + 1] if n + 1 < len(bullets) else len(lines)
            item = "\n".join(lines[start:end]).strip()
            text = re.sub(r"^\s*(?:[-*]|\d+\.)\s+", "", item, count=1)
            out.append((_clean(_BULLET.match(lines[start]).group(1)), text))
        return out
    text = "\n".join(lines).strip()
    if (m := _BOLD.search(text)) and _defines(text, m):
        out.append((_clean(m.group(1)), text))
    return out


# The bold phrase must open the definition ("A **container** is…", "**DNS** turns…"), not be mid-sentence emphasis.
_DEFINING = re.compile(
    r"^\s*(\([^)]{1,40}\)\s*)?(is|are|means|=|:|—|–|-|lets|gives|turns|describes|records|holds|uses|creates|runs|"
    r"decides|changes|stores|controls|splits|maps|proves|returns|uses|grants|adds|asks|computes|limits|has|combines|"
    r"provides|issues|connects|spreads|defines|protects|use|sets|constrain|constrains|spends|retrieves|continues|"
    r"regulates)\b",
)


_MATH_AFTER_TERM = re.compile(r"^\s*\$\$.{1,160}?\$\$", re.S)


def _defines(text: str, m: re.Match) -> bool:
    before = text[: m.start()]
    if len(before) > 40 or "\n" in before.strip():
        return False
    after = text[m.end():]
    after = _MATH_AFTER_TERM.sub("", after, count=1)    # "**Covariance** $$Cov(X, Y) = …$$ is positive when…"
    return bool(_DEFINING.match(after)) or after.lstrip().startswith((":", "—", "–", "="))


def glossary() -> list[dict[str, Any]]:
    key = id(registry.topics)
    if _cache["key"] == key:
        return _cache["entries"]
    seen: set[tuple[str, str]] = set()
    entries = []
    for topic in registry.topics.values():
        for mi, module in enumerate(topic.modules, start=1):
            for section in module.sections:
                for block in _FENCE.findall(section.content):
                    for term, text in _entries_from_block(block):
                        if not term or len(term) > 60 or (term.lower(), topic.slug) in seen:
                            continue
                        seen.add((term.lower(), topic.slug))
                        entries.append({
                            "term": term,
                            "definition": text,
                            "topic": {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient},
                            "module": {"slug": module.slug, "title": module.title, "index": mi},
                            "section": {"slug": section.slug, "title": section.title},
                        })
    entries.sort(key=lambda e: (e["term"].lower().lstrip("@.#$=/"), e["topic"]["title"]))
    _cache.update(key=key, entries=entries)
    return entries
