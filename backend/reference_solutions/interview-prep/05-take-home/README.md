# Settle Up

Split shared trip expenses and work out a short list of payments that settles everyone.

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install pytest
```

## Usage

```bash
python -m settle.cli expenses.csv
```

Each line of the file is `payer,amount,participant|participant|...`, for example `alice,30.00,alice|bob|carol`.

## Design decisions

- Money is stored as integer cents, so totals never drift the way floats do.
- When an amount doesn't split evenly, the leftover cents go one each to the first participants listed.
- `settle/core.py` is pure (data in, data out); `settle/cli.py` does all the file reading and printing.
- The payment plan is greedy: the biggest debtor pays the biggest creditor until everyone is at zero.
  That needs at most n − 1 payments for n people, but it isn't always the smallest possible number.

## Assumptions

- Names are case-sensitive; a name repeated in one participant list counts once.
- Blank lines and lines starting with `#` are ignored; bad lines are reported and skipped.

## Testing

```bash
pytest -q
```

## Future work

- Weighted splits and multiple currencies.
