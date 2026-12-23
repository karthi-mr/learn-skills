"""Background tasks of the order desk."""

from celery import Celery

from shop import get_order, save_order, send_mail

app = Celery("shop", broker="memory://", backend="cache+memory://")


@app.task(name="shop.send_confirmation")
def send_confirmation(order_id):
    order = get_order(order_id)
    send_mail(order["email"], f"Order {order_id} confirmed")
    return f"sent to {order['email']}"


@app.task(name="shop.make_invoice")
def make_invoice(order_id):
    order = get_order(order_id)
    total = sum(item["price"] * item["quantity"] for item in order["items"])
    return {"order_id": order_id, "date": order["date"].isoformat(), "lines": len(order["items"]), "total": round(total, 2)}


def place_order(email, items):
    """Save the order, queue both tasks and return the three ids."""
    order_id = save_order(email, items)
    return {
        "order_id": order_id,
        "confirmation": send_confirmation.delay(order_id).id,
        "invoice": make_invoice.delay(order_id).id,
    }


def job_status(job_id):
    """What became of a job: id, state, ready, result, error."""
    job = app.AsyncResult(job_id)
    state = job.state
    return {
        "id": job_id,
        "state": state,
        "ready": state in ("SUCCESS", "FAILURE"),
        "result": job.result if state == "SUCCESS" else None,
        "error": str(job.result) if state == "FAILURE" else None,
    }
