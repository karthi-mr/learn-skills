"""Related lessons: for every lesson, the other lessons (in any topic) that talk about the same things.

Each lesson becomes a TF-IDF vector over its words (the title counts three times; words used everywhere, like "the" or
"code", count for little; rare, specific ones like "dict", "JOIN" or "useEffect" count a lot). Two lessons are related
when their vectors point the same way (cosine similarity). Computed once per content load — 765 lessons take a fraction
of a second with numpy — and cached until the content is reloaded.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

import numpy as np

from .content.loader import registry
from .search import plain_text

MAX_RELATED = 4
MAX_SAME_MODULE = 2          # keep the list varied
MIN_SIMILARITY = 0.12        # below this the "relation" is mostly noise
MAX_TERMS = 6000             # vocabulary cap (the most informative words)

STOP = set("""
a about above after again all also am an and any are as at be because been before being below between both but by can
could did do does doing down during each few for from further had has have having he her here hers him his how i if in
into is it its itself just let like make makes many may me more most much must my no nor not now of off often on once
one only or other our out over own same see she should so some such than that the their them then there these they
this those through to too under until up use used uses using very via was way we well were what when where which while
who whom why will with would you your yours example examples note notes learn lesson lessons section sections module
modules first next last new also get gets got run runs try code value values thing things want wants need needs work
works step steps time times know show shows here's it's you'll you're we'll let's don't doesn't isn't
""".split())
WORD = re.compile(r"[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)*|[0-9]+[a-z]+")

_cache: dict[str, Any] = {"key": None, "related": {}}


def _words(text: str) -> list[str]:
    return [w for w in WORD.findall(text.lower()) if len(w) > 2 and w not in STOP and not w.isdigit()]


def _build() -> dict[tuple[str, str, str], list[tuple[str, str, str, float]]]:
    docs: list[tuple[tuple[str, str, str], Counter]] = []
    for t in registry.topics.values():
        for m in t.modules:
            for s in m.sections:
                words = _words(plain_text(s.content or "")) + _words(f"{s.title} {s.summary or ''}") * 3
                docs.append(((t.slug, m.slug, s.slug), Counter(words)))
    n = len(docs)
    if n < 2:
        return {}
    df: Counter = Counter()
    for _, c in docs:
        df.update(c.keys())
    # informative words: in at least 2 lessons, in fewer than 15 % of them; keep the highest-idf ones
    vocab = [w for w, d in df.items() if 2 <= d < 0.15 * n]
    vocab.sort(key=lambda w: (df[w], w))
    vocab = vocab[:MAX_TERMS]
    index = {w: i for i, w in enumerate(vocab)}
    idf = np.array([math.log(n / df[w]) for w in vocab], dtype=np.float32)
    matrix = np.zeros((n, len(vocab)), dtype=np.float32)
    for row, (_, c) in enumerate(docs):
        for w, k in c.items():
            col = index.get(w)
            if col is not None:
                matrix[row, col] = 1 + math.log(k)
    matrix *= idf
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    matrix /= np.where(norms == 0, 1, norms)
    sims = matrix @ matrix.T
    keys = [k for k, _ in docs]
    out: dict[tuple[str, str, str], list[tuple[str, str, str, float]]] = {}
    for i, key in enumerate(keys):
        order = np.argsort(-sims[i])
        picked: list[tuple[str, str, str, float]] = []
        per_module: Counter = Counter()
        for j in order[:60]:
            score = float(sims[i, j])
            if j == i or score < MIN_SIMILARITY:
                continue
            other = keys[j]
            same_module = other[:2] == key[:2]
            if same_module and abs(j - i) == 1:          # previous / next are linked already
                continue
            if same_module and per_module[other[:2]] >= MAX_SAME_MODULE:
                continue
            per_module[other[:2]] += 1
            picked.append((*other, round(score, 3)))
            if len(picked) == MAX_RELATED:
                break
        out[key] = picked
    return out


def related_lessons(topic_slug: str, module_slug: str, section_slug: str) -> list[dict[str, Any]]:
    """[{topic, module, section, title, topic_title, module_title, score}] — up to 4, most related first."""
    key = id(registry.topics)
    if _cache["key"] != key:
        _cache["related"] = _build()
        _cache["key"] = key
    out = []
    for t, m, s, score in _cache["related"].get((topic_slug, module_slug, section_slug), []):
        topic = registry.topics.get(t)
        module = topic.module(m) if topic else None
        section = next((x for x in module.sections if x.slug == s), None) if module else None
        if section:
            out.append({"topic": t, "module": m, "section": s, "title": section.title, "topic_title": topic.title,
                        "module_title": module.title, "score": score})
    return out
