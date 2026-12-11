"""Pure logic: parsing, balances and the payment plan. No printing, prompting or file access here."""

import re

AMOUNT = re.compile(r"\d+(\.\d{1,2})?")


def _to_cents(text: str) -> int | None:
    if not AMOUNT.fullmatch(text):
        return None
    whole, _, frac = text.partition(".")
    cents = int(whole) * 100 + int(frac.ljust(2, "0") or 0)
    return cents if cents > 0 else None


def parse_expenses(text: str) -> dict:
    expenses, errors = [], []
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        fields = [f.strip() for f in line.split(",")]
        if len(fields) != 3:
            errors.append(f"line {number}: expected 3 fields")
            continue
        payer, amount, people = fields
        cents = _to_cents(amount)
        if cents is None:
            errors.append(f"line {number}: bad amount")
            continue
        split = list(dict.fromkeys(name for name in (p.strip() for p in people.split("|")) if name))
        if not payer or not split:
            errors.append(f"line {number}: missing name")
            continue
        expenses.append({"payer": payer, "amount_cents": cents, "split": split})
    return {"expenses": expenses, "errors": errors}


def balances(expenses: list[dict]) -> dict[str, int]:
    net: dict[str, int] = {}
    for e in expenses:
        net[e["payer"]] = net.get(e["payer"], 0) + e["amount_cents"]
        share, extra = divmod(e["amount_cents"], len(e["split"]))
        for i, name in enumerate(e["split"]):
            net[name] = net.get(name, 0) - share - (1 if i < extra else 0)
    return net


def settle_up(balance: dict[str, int]) -> list[tuple[str, str, int]]:
    left = {name: cents for name, cents in balance.items() if cents}
    transfers = []
    while left:
        debtor = min(left, key=lambda n: (left[n], n))          # most negative, then name
        creditor = min(left, key=lambda n: (-left[n], n))       # most positive, then name
        cents = min(-left[debtor], left[creditor])
        transfers.append((debtor, creditor, cents))
        for name, delta in ((debtor, cents), (creditor, -cents)):
            left[name] += delta
            if left[name] == 0:
                del left[name]
    return transfers


def format_plan(transfers: list[tuple[str, str, int]]) -> str:
    if not transfers:
        return "All settled up!"
    return "\n".join(f"{d} pays {c} {cents // 100}.{cents % 100:02d}" for d, c, cents in transfers)
