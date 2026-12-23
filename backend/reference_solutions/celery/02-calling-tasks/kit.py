"""Helpers for trying the project out. Leave this file as it is: the hidden tests use it too.

run_worker(app)       start a worker inside this program (normally: celery -A tasks worker)
take_messages(app)    remove the waiting messages from a queue and return them
"""

from celery.contrib.testing.worker import start_worker

_workers = []


def run_worker(app, queues=("celery",)):
    app.conf.broker_transport_options = {"polling_interval": 0.02}
    worker = start_worker(app, perform_ping_check=False, pool="threads", concurrency=2, loglevel="CRITICAL",
                          queues=list(queues))
    worker.__enter__()
    _workers.append(worker)


def take_messages(app, queue="celery"):
    found = []
    with app.connection_for_write() as connection:
        channel = connection.default_channel
        channel.queue_declare(queue)
        while (message := channel.basic_get(queue, no_ack=True)) is not None:
            args, kwargs, _ = message.payload
            head = message.headers
            found.append({"id": head["id"], "task": head["task"], "args": list(args), "kwargs": dict(kwargs),
                          "eta": head["eta"], "expires": head["expires"], "priority": message.properties.get("priority")})
    return found
