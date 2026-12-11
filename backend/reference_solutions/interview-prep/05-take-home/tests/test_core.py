import pytest

from settle.cli import main
from settle.core import balances, format_plan, parse_expenses, settle_up


def test_parses_a_line_into_cents():
    assert parse_expenses("alice,12.5,alice|bob")["expenses"] == [
        {"payer": "alice", "amount_cents": 1250, "split": ["alice", "bob"]}]


def test_skips_blank_and_comment_lines():
    assert parse_expenses("# x\n\n") == {"expenses": [], "errors": []}


@pytest.mark.parametrize("line, error", [
    ("a,10", "line 1: expected 3 fields"),
    ("a,1.234,b", "line 1: bad amount"),
    ("a,0,b", "line 1: bad amount"),
    (",10,b", "line 1: missing name"),
])
def test_reports_bad_lines(line, error):
    assert parse_expenses(line)["errors"] == [error]


def test_uneven_split_gives_extra_cent_to_first_listed():
    assert balances([{"payer": "a", "amount_cents": 1000, "split": ["b", "c", "d"]}]) == {"a": 1000, "b": -334, "c": -333, "d": -333}


def test_balances_sum_to_zero():
    b = balances([{"payer": "a", "amount_cents": 999, "split": ["a", "b", "c", "d"]}])
    assert sum(b.values()) == 0


def test_greedy_plan_from_the_brief():
    assert settle_up({"alice": 2000, "bob": -400, "carol": -1600}) == [("carol", "alice", 1600), ("bob", "alice", 400)]


def test_settled_group_needs_no_payments():
    assert settle_up({"a": 0}) == []
    assert format_plan([]) == "All settled up!"


def test_format_shows_two_decimals():
    assert format_plan([("x", "y", 7)]) == "x pays y 0.07"


def test_cli_prints_plan_and_errors(tmp_path, capsys):
    f = tmp_path / "trip.csv"
    f.write_text("alice,30,alice|bob|carol\nbad line\n")
    assert main([str(f)]) == 0
    out, err = capsys.readouterr()
    assert "bob pays alice 10.00" in out and "line 2: expected 3 fields" in err


def test_cli_missing_file(tmp_path):
    assert main([str(tmp_path / "nope.csv")]) == 1
