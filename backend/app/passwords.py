"""Rules for new passwords (sign-up, change, reset): at least 8 characters, not one of the most common
passwords, not a single repeated character, and not the account's own email name. Logging in is unaffected,
so existing accounts with shorter passwords keep working until they change them."""
from typing import Annotated

from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError

MIN_LENGTH = 8

# The most-used passwords from public breach lists (lower-case) — the first ones attackers try.
COMMON = frozenset("""
123456 123456789 12345678 password qwerty123 qwerty 111111 12345 123123 1234567890 1234567 qwertyuiop 000000
password1 abc123 iloveyou 1q2w3e4r 1qaz2wsx 123321 654321 666666 7777777 987654321 88888888 11111111 112233
121212 123qwe 1q2w3e 1q2w3e4r5t a1b2c3d4 aa123456 abcd1234 admin admin123 asdfghjkl asdf1234 baseball dragon
football letmein master monkey passw0rd password123 princess qazwsx qwe123 shadow sunshine superman trustno1
welcome welcome1 whatever zaq12wsx starwars hello123 freedom michael jennifer charlie computer internet
login login123 changeme changeme123 secret secret123 test1234 testtest pass1234 p@ssw0rd p@ssword
iloveyou1 football1 baseball1 1234qwer qwer1234 q1w2e3r4 zxcvbnm zxcvbnm123 asdfasdf 11223344 12341234
00000000 99999999 87654321 abcdefgh abcdef123 password! skillforge skillforge123 learnskills
""".split())


def password_problem(password: str) -> str | None:
    """Why `password` isn't acceptable as a new password, or None."""
    if len(password) < MIN_LENGTH:
        return f"Use at least {MIN_LENGTH} characters"
    if password.lower() in COMMON:
        return "That password is too common — pick something harder to guess"
    if len(set(password)) == 1:
        return "Don't repeat one character — pick something harder to guess"
    return None


def same_as_email(password: str, email: str) -> bool:
    """True when the password is just the email or its name part (asha@… → asha / asha123)."""
    name = email.split("@")[0].lower()
    p = password.lower()
    return p == email.lower() or (len(name) >= 4 and p.rstrip("0123456789!") == name)


def _check(password: str) -> str:
    problem = password_problem(password)
    if problem:
        raise PydanticCustomError("weak_password", problem)
    return password


NewPassword = Annotated[str, Field(max_length=128), AfterValidator(_check)]
