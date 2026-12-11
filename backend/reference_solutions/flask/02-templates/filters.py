"""Custom Jinja filters — plain functions, registered in main.py."""


def format_minutes(total):
    """25 → '25 min', 60 → '1 h', 90 → '1 h 30 min'. Negative → ValueError."""
    if total < 0:
        raise ValueError("minutes can't be negative")
    hours, minutes = divmod(total, 60)
    if hours and minutes:
        return f"{hours} h {minutes} min"
    return f"{hours} h" if hours else f"{minutes} min"
