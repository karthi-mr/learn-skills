"""Recommend and report."""

from analysis import spend_effect
from data import load_trial

ADVICE = {
    "launch": "Launch: send the voucher to everyone.",
    "stop": "Stop: the voucher doesn't earn back its cost.",
    "keep testing": "Keep testing: the result isn't clear enough to decide.",
}


def recommend(effect, cost):
    """"launch", "stop" or "keep testing"."""
    if effect["low"] > cost:
        return "launch"
    if effect["high"] < cost:
        return "stop"
    return "keep testing"


def write_report(path, df, cost):
    """A short Markdown report for the shop."""
    effect = spend_effect(df)
    text = f"""# Discount trial

{ADVICE[recommend(effect, cost)]}

## Main result

With a voucher, people spent ₹{effect["diff"]:.0f} more on average than without one
(95% interval ₹{effect["low"]:.0f} to ₹{effect["high"]:.0f}). A voucher costs ₹{cost} per person.

## How we know

{len(df)} customers took part. Chance decided who got a voucher, and people who bought nothing count as ₹0.

## Limits

The trial covered one short period in a few cities. It doesn't show whether the effect lasts or whether people
only bought earlier than they would have.
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


if __name__ == "__main__":
    write_report("report.md", load_trial("data/trial.csv"), cost=30)
    with open("report.md", encoding="utf-8") as f:
        print(f.read())
