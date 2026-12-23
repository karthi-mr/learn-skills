"""The publisher's books, reports and messages. Leave this file as it is."""

_books, _reports, _messages, _reads = {}, {}, [], []


def add_book(book_id, title, chapters):
    """A chapter that is None counts as damaged."""
    _books[book_id] = (title, list(chapters))


def _book(book_id):
    if book_id not in _books:
        raise LookupError(f"no book {book_id}")
    return _books[book_id]


def title(book_id):
    return _book(book_id)[0]


def chapter_count(book_id):
    return len(_book(book_id)[1])


def read(book_id, number):
    _reads.append((book_id, number))
    text = _book(book_id)[1][number]
    if text is None:
        raise ValueError(f"chapter {number} of {book_id} is damaged")
    return text


def save_report(book_id, report):
    _reports[book_id] = report


def report(book_id):
    return _reports.get(book_id)


def notify(text):
    _messages.append(text)


def messages():
    return list(_messages)


def reads():
    return list(_reads)


def reset():
    for store in (_books, _reports, _messages, _reads):
        store.clear()
