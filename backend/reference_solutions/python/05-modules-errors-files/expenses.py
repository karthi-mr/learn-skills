"""Loading, totalling and saving expenses."""

import csv
import json
from errors import InvalidAmountError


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
