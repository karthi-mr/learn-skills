"""Load Balancer Lab — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   balancers.py           Load-balancing strategies
#   health.py              Health checking
#   autoscaling.py         Autoscaling decisions

from balancers import (
    NoHealthyServer,
    RoundRobin,
    SmoothWeightedRoundRobin,
    LeastConnections,
    power_of_two_choices,
)
from health import HealthChecker
from autoscaling import desired_replicas

__all__ = [
    "NoHealthyServer",
    "RoundRobin",
    "SmoothWeightedRoundRobin",
    "LeastConnections",
    "power_of_two_choices",
    "HealthChecker",
    "desired_replicas",
]
