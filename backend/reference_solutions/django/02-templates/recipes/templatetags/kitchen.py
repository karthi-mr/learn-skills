"""Filters for the kitchen: {% load kitchen %}"""
from django import template

register = template.Library()


@register.filter
def duration(minutes):
    """25 -> "25 min", 60 -> "1 h", 95 -> "1 h 35 min"."""
    hours, rest = divmod(int(minutes), 60)
    return " ".join(part for part in (f"{hours} h" if hours else "", f"{rest} min" if rest or not hours else "") if part)
