"""Word statistics: frequencies, top words, grouping by length."""


def word_frequencies(text: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    for raw in text.split():
        word = raw.strip(".,!?;:'\"").lower()
        if word:
            counts[word] = counts.get(word, 0) + 1
    return counts


def top_words(text: str, n: int) -> list[tuple[str, int]]:
    return sorted(word_frequencies(text).items(), key=lambda p: (-p[1], p[0]))[:n]


def group_by_length(words: list[str]) -> dict[int, list[str]]:
    groups: dict[int, list[str]] = {}
    for w in words:
        groups.setdefault(len(w), []).append(w)
    return {k: groups[k] for k in sorted(groups)}
