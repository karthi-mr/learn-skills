def money(value):
    return f"${value:,.2f}"


def slug(text):
    # TODO: handle accents
    return text.lower().replace(" ", "-")
