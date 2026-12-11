"""Command-line entry point: python -m settle.cli expenses.csv"""

import argparse
import sys

from settle.core import balances, format_plan, parse_expenses, settle_up


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Work out who pays whom.")
    parser.add_argument("file", help="expenses file: payer,amount,name|name|...")
    args = parser.parse_args(argv)
    try:
        with open(args.file, encoding="utf-8") as fh:
            text = fh.read()
    except OSError as exc:
        print(f"cannot read {args.file}: {exc.strerror}", file=sys.stderr)
        return 1
    data = parse_expenses(text)
    for error in data["errors"]:
        print(error, file=sys.stderr)
    print(format_plan(settle_up(balances(data["expenses"]))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
