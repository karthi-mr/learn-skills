"""Working with files and folders: word counts, finding files."""

from pathlib import Path


def count_words_in_file(path) -> int:
    total = 0
    with open(path, encoding="utf-8") as f:
        for line in f:
            total += len(line.split())
    return total


def find_files(directory, extension: str) -> list[str]:
    root = Path(directory)
    return sorted(p.relative_to(root).as_posix() for p in root.rglob(f"*{extension}") if p.is_file() and p.suffix == extension)
