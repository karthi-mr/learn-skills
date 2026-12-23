"""Capstone: the entry point the grader imports. Leave this file as it is.

Write your code in these files:
  data.py        read, clean and check the trial
  summary.py     describe the two groups
  analysis.py    measure the effects
  report.py      recommend and report

Try it out with:  python report.py
"""

from analysis import city_effects, order_effect, spend_effect
from data import check_trial, load_trial
from report import recommend, write_report
from summary import summarise

__all__ = ["check_trial", "city_effects", "load_trial", "order_effect", "recommend", "spend_effect", "summarise", "write_report"]
