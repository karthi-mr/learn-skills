"""The Redis Playground: commands run on a fresh fakeredis, replies printed like redis-cli."""
from app.redis_cli import run_commands


def _out(code: str) -> str:
    result = run_commands(code)
    assert result["exit_code"] == 0, result
    return result["stdout"]


def test_replies_look_like_redis_cli():
    out = _out('# a comment\nPING\nSET name "Asha Rao"\nGET name\nGET missing\nINCRBY n 5\nTYPE name\n'
               "RPUSH l a b\nLRANGE l 0 -1\nLRANGE none 0 -1\nZADD z 1.5 a 2 b\nZRANGE z 0 -1 WITHSCORES\n")
    assert out.splitlines() == [
        "127.0.0.1:6379> PING", "PONG",
        '127.0.0.1:6379> SET name "Asha Rao"', "OK",
        "127.0.0.1:6379> GET name", '"Asha Rao"',
        "127.0.0.1:6379> GET missing", "(nil)",
        "127.0.0.1:6379> INCRBY n 5", "(integer) 5",
        "127.0.0.1:6379> TYPE name", "string",
        "127.0.0.1:6379> RPUSH l a b", "(integer) 2",
        "127.0.0.1:6379> LRANGE l 0 -1", '1) "a"', '2) "b"',
        "127.0.0.1:6379> LRANGE none 0 -1", "(empty array)",
        "127.0.0.1:6379> ZADD z 1.5 a 2 b", "(integer) 2",
        "127.0.0.1:6379> ZRANGE z 0 -1 WITHSCORES", '1) "a"', '2) "1.5"', '3) "b"', '4) "2"',
    ]


def test_transactions_errors_and_refused_commands():
    out = _out("MULTI\nINCR c\nINCR c\nEXEC\nSET s x\nLPUSH s y\nNOPE\nSET \"open\nBLPOP q 0\nSUBSCRIBE news\nGET s\n")
    assert "QUEUED" in out and "1) (integer) 1\n2) (integer) 2" in out
    assert "(error) WRONGTYPE" in out and "(error) ERR unknown command" in out
    assert "(check your quotes)" in out and "timeout of 0" in out and "SUBSCRIBE waits" in out
    assert out.rstrip().endswith('"x"')                                  # errors don't stop the run


def test_every_run_starts_empty_and_input_is_never_python():
    assert _out("SET a 1\n").count("OK") == 1
    assert _out("GET a\n").splitlines()[-1] == "(nil)"
    out = _out('__import__("os").system("echo hacked")\n')
    assert "hacked" not in out.replace('__import__("os").system("echo hacked")', "") and "(error)" in out


def test_nested_replies_are_indented_like_redis_cli():
    out = _out("XADD s 1-0 user asha\nXGROUP CREATE s g 0\nXREADGROUP GROUP g w STREAMS s >\nMULTI\nSET k v\nLPUSH k x\nEXEC\n")
    assert '1) 1) "s"\n   2) 1) 1) "1-0"\n         2) 1) "user"\n            2) "asha"' in out
    assert "1) OK\n2) (error) WRONGTYPE" in out
