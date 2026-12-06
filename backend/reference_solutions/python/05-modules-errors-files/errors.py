"""Your custom exceptions."""


class InvalidAmountError(ValueError):
    """Raised for amounts that aren't valid non-negative numbers."""


class ConfigError(Exception):
    """Raised when a config file is missing or invalid."""
