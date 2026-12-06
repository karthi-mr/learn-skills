"""An inverted index."""

import re
from collections import Counter, defaultdict


def _terms(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


class InvertedIndex:
    def __init__(self) -> None:
        self._postings: dict[str, dict[int, int]] = defaultdict(dict)
        self._docs: dict[int, Counter] = {}

    def add(self, doc_id: int, text: str) -> None:
        self.remove(doc_id)
        counts = Counter(_terms(text))
        self._docs[doc_id] = counts
        for term, tf in counts.items():
            self._postings[term][doc_id] = tf

    def remove(self, doc_id: int) -> None:
        for term in self._docs.pop(doc_id, Counter()):
            self._postings[term].pop(doc_id, None)
            if not self._postings[term]:
                del self._postings[term]

    def search(self, query: str) -> list[int]:
        terms = _terms(query)
        if not terms:
            return []
        docs = set(self._postings.get(terms[0], {}))
        for t in terms[1:]:
            docs &= set(self._postings.get(t, {}))
        score = lambda d: sum(self._postings[t][d] for t in terms)
        return sorted(docs, key=lambda d: (-score(d), d))
