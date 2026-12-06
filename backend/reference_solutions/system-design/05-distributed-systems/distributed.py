"""Distributed Primitives — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   clocks.py              Logical clocks: Lamport, vector
#   consensus.py           Leader election votes and majorities
#   fencing.py             Fencing tokens
#   sagas.py               Sagas with compensation
#   consumers.py           Idempotent consumers

from clocks import LamportClock, VectorClock
from consensus import RaftVoter, majority
from fencing import StaleTokenError, FencedStorage
from sagas import run_saga
from consumers import IdempotentConsumer

__all__ = [
    "LamportClock",
    "VectorClock",
    "RaftVoter",
    "majority",
    "StaleTokenError",
    "FencedStorage",
    "run_saga",
    "IdempotentConsumer",
]
