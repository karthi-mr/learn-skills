"""Check one car before the model sees it."""

FUELS = ("diesel", "electric", "petrol")
RANGES = {"age_years": (0, 30), "km_driven": (0, 500_000)}


def check_car(car):
    """Return a tidied copy with the four features, or raise one ValueError that names every bad field."""
    problems, clean = [], {}
    brand = car.get("brand")
    if isinstance(brand, str) and brand.strip():
        clean["brand"] = brand.strip().title()
    else:
        problems.append("brand: must be a name")
    fuel = car.get("fuel")
    if isinstance(fuel, str) and fuel.strip().lower() in FUELS:
        clean["fuel"] = fuel.strip().lower()
    else:
        problems.append(f"fuel: must be one of {', '.join(FUELS)}")
    for field, (low, high) in RANGES.items():
        value = car.get(field)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and low <= value <= high:
            clean[field] = value
        else:
            problems.append(f"{field}: must be a number from {low} to {high}")
    if problems:
        raise ValueError("; ".join(problems))
    return clean
