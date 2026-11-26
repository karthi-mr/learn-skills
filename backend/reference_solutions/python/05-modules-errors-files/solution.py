import csv
import json
from pathlib import Path


class InvalidAmountError(ValueError):
    """Raised for amounts that aren't valid non-negative numbers."""


class ConfigError(Exception):
    """Raised when a config file is missing or invalid."""


def parse_amount(text: str) -> float:
    cleaned = text.strip().replace("$", "").replace(",", "")
    try:
        value = float(cleaned)
    except ValueError as exc:
        raise InvalidAmountError(f"not a number: {text!r}") from exc
    if value < 0:
        raise InvalidAmountError(f"negative amount: {text!r}")
    return value


def load_expenses(path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return [{**row, "amount": parse_amount(row["amount"])} for row in csv.DictReader(f)]


def safe_load_expenses(path) -> tuple[list[dict], list[str]]:
    rows, errors = [], []
    try:
        with open(path, newline="", encoding="utf-8") as f:
            for line_no, row in enumerate(csv.DictReader(f), start=2):
                try:
                    rows.append({**row, "amount": parse_amount(row["amount"])})
                except (InvalidAmountError, KeyError, AttributeError) as exc:
                    errors.append(f"line {line_no}: {exc}")
    except FileNotFoundError:
        return [], [f"file not found: {path}"]
    return rows, errors


def total_by_category(expenses: list[dict]) -> dict[str, float]:
    totals: dict[str, float] = {}
    for e in expenses:
        totals[e["category"]] = totals.get(e["category"], 0) + e["amount"]
    return {k: round(totals[k], 2) for k in sorted(totals)}


def save_report(expenses: list[dict], path) -> None:
    by_cat = total_by_category(expenses)
    report = {"count": len(expenses), "total": round(sum(e["amount"] for e in expenses), 2), "by_category": by_cat}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)


def read_config(path) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError as exc:
        raise ConfigError(f"config not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise ConfigError(f"invalid JSON in {path}") from exc


def count_words_in_file(path) -> int:
    total = 0
    with open(path, encoding="utf-8") as f:
        for line in f:
            total += len(line.split())
    return total


def find_files(directory, extension: str) -> list[str]:
    root = Path(directory)
    return sorted(p.relative_to(root).as_posix() for p in root.rglob(f"*{extension}") if p.is_file() and p.suffix == extension)
