"""Money transfers: all or nothing, and never twice."""
from datetime import datetime, timezone

from pymongo.errors import BulkWriteError

from db import get_db

db = get_db()
client = db.client


class NoAccount(Exception):
    """One of the accounts doesn't exist."""


class NotEnough(Exception):
    """There's too little money in the account."""


def _book(source, payments, cents):
    """Pay `cents` for every {key: target} in one transaction."""
    if type(cents) is not int or cents <= 0 or source in payments.values():
        raise ValueError("the amount must be a whole number above 0, and the accounts must differ")

    def work(session):
        now = datetime.now(timezone.utc)
        db.transfers.insert_many(
            [{"_id": key, "from": source, "to": target, "cents": cents, "at": now} for key, target in payments.items()],
            session=session)
        total = cents * len(payments)
        paid = db.accounts.update_one(
            {"_id": source, "cents": {"$gte": total}}, {"$inc": {"cents": -total}}, session=session)
        if paid.matched_count == 0:
            if db.accounts.find_one({"_id": source}, session=session) is None:
                raise NoAccount(source)
            raise NotEnough(source)
        for target in payments.values():
            if db.accounts.update_one({"_id": target}, {"$inc": {"cents": cents}}, session=session).matched_count == 0:
                raise NoAccount(target)

    with client.start_session() as session:
        try:
            session.with_transaction(work)
        except BulkWriteError as error:
            if error.details["writeErrors"][0]["code"] != 11000:
                raise
            return False  # one of these keys was booked before
    return True


def transfer(key, source, target, cents):
    return _book(source, {key: target}, cents)


def split(key, source, targets, cents):
    return _book(source, {f"{key}/{n}": target for n, target in enumerate(targets, start=1)}, cents)


def booked_since(token=None, wait_ms=300):
    new = [{"$match": {"operationType": "insert"}}]
    with db.transfers.watch(new, resume_after=token, max_await_time_ms=wait_ms) as stream:
        if token is None:
            stream.try_next()
            return [], stream.resume_token
        booked = []
        while (change := stream.try_next()) is not None:
            booked.append(change["fullDocument"])
        return booked, stream.resume_token
