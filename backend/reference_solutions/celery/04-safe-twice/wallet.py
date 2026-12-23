"""Credit wallets exactly once."""

import uuid
from contextlib import contextmanager

from celery import Celery

from db import connect, redis

app = Celery("wallet", broker="memory://", backend="cache+memory://")


@app.task(name="wallet.credit", acks_late=True, reject_on_worker_lost=True)
def credit(payment_id, user, cents):
    with connect() as con:
        new = con.execute("INSERT OR IGNORE INTO payments VALUES (?, ?, ?)", (payment_id, user, cents)).rowcount
        if not new:
            return "duplicate"
        found = con.execute("UPDATE wallets SET cents = cents + ? WHERE user = ?", (cents, user)).rowcount
        if not found:
            raise LookupError(f"no wallet for {user}")
    return "credited"


@contextmanager
def hold(name, seconds):
    """Yield True while holding the lock, or False if somebody else has it."""
    key, token = f"lock:{name}", str(uuid.uuid4())
    if not redis.set(key, token, nx=True, ex=seconds):
        yield False
        return
    try:
        yield True
    finally:
        with redis.pipeline() as pipe:
            pipe.watch(key)
            if pipe.get(key) == token:
                pipe.multi()
                pipe.delete(key)
                pipe.execute()


def pay_order(order_id):
    """Mark a new order as paid, then queue the credit."""
    with connect() as con:
        order = con.execute("SELECT user, cents FROM orders WHERE id = ?", (order_id,)).fetchone()
        if order is None:
            raise LookupError(f"no order {order_id}")
        changed = con.execute("UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'new'", (order_id,)).rowcount
    if not changed:
        return None
    user, cents = order
    return credit.delay(f"order-{order_id}", user, cents).id


if __name__ == "__main__":
    with connect() as con:
        con.execute("INSERT INTO wallets VALUES ('asha', 0)")
    print(credit("p1", "asha", 500), credit("p1", "asha", 500))
    print(connect().execute("SELECT * FROM wallets").fetchall())
