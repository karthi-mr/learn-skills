"""Parsing a typed command."""


def parse_command(command: str) -> tuple[str, str | None]:
    match command.split():
        case ["go", direction]:
            return ("move", direction)
        case ["take", item]:
            return ("take", item)
        case ["drop", item]:
            return ("drop", item)
        case ["quit"] | ["exit"]:
            return ("quit", None)
        case _:
            return ("unknown", None)
