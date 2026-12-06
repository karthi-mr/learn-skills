"""Text helpers: counting, capitalising, palindromes, initials, truncating."""


def word_count(text: str) -> int:
    return len(text.split())


def capitalize_words(text: str) -> str:
    return " ".join(word.capitalize() for word in text.split())


def is_palindrome(text: str) -> bool:
    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())
    return cleaned == cleaned[::-1]


def initials(full_name: str) -> str:
    return "".join(f"{part[0].upper()}." for part in full_name.split())


def count_vowels(text: str) -> int:
    return sum(1 for ch in text.lower() if ch in "aeiou")


def truncate(text: str, max_length: int) -> str:
    if len(text) <= max_length:
        return text
    return text[: max_length - 3] + "..."
