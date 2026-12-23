"""When and where the courier's jobs run."""

from datetime import timedelta

from parcels import app, monthly_report, send_email, send_sms


def configure(app):
    """Default queue, and the routes for SMS and reports."""
    app.conf.task_default_queue = "default"
    app.conf.task_routes = {"notify.sms": {"queue": "urgent"}, "reports.*": {"queue": "reports"}}


def remind(parcel_id, delivery):
    """An email 2 hours before the delivery, worthless after it."""
    if delivery.tzinfo is None:
        raise ValueError("delivery needs a time zone")
    job = send_email.apply_async((parcel_id, "Your parcel arrives today"), eta=delivery - timedelta(hours=2), expires=delivery)
    return job.id


def spread(parcel_ids, text, gap):
    """One SMS per parcel, `gap` seconds apart."""
    return [send_sms.apply_async((parcel_id, text), countdown=i * gap).id for i, parcel_id in enumerate(parcel_ids)]


def message_for(parcel):
    """An unsent signature: SMS if there's a phone number, otherwise email."""
    task = send_sms if parcel["phone"] else send_email
    return task.si(parcel["id"], "Out for delivery")


def worker_command(queues, concurrency, waits):
    """The terminal command that starts a worker."""
    pool = "threads" if waits else "prefork"
    return f"celery -A parcels worker -Q {','.join(queues)} -c {concurrency} -P {pool} -n {queues[0]}@%h"


if __name__ == "__main__":
    from kit import take_messages

    configure(app)
    monthly_report.delay("2026-01")
    spread([1, 2, 3], "On its way", gap=30)
    for queue in ("urgent", "default", "reports"):
        print(queue, take_messages(app, queue))
