"""Message Broker Lab — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   partitioned_log.py     A partitioned log
#   consumer_groups.py     Consumer groups and partition assignment
#   retries.py             Back-off and retries
#   backpressure.py        A bounded queue (back-pressure)
#   transactions.py        Exactly-once style transfers

from partitioned_log import PartitionedLog
from consumer_groups import range_assign, ConsumerGroup
from retries import backoff_delays, process_with_retries
from backpressure import BoundedQueue
from transactions import InsufficientFunds, _apply, Account

__all__ = [
    "PartitionedLog",
    "range_assign",
    "ConsumerGroup",
    "backoff_delays",
    "process_with_retries",
    "BoundedQueue",
    "InsufficientFunds",
    "_apply",
    "Account",
]
