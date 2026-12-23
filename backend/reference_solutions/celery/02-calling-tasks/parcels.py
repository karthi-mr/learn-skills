"""The courier's Celery app and its tasks. Leave this file as it is."""

from celery import Celery

app = Celery("parcels", broker="memory://", backend="cache+memory://")


@app.task(name="notify.sms")
def send_sms(parcel_id, text):
    return f"SMS for parcel {parcel_id}: {text}"


@app.task(name="notify.email")
def send_email(parcel_id, text):
    return f"email for parcel {parcel_id}: {text}"


@app.task(name="reports.monthly")
def monthly_report(month):
    return f"report for {month}"
