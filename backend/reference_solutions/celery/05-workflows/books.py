"""Word statistics for books, as a workflow."""

import re
from collections import Counter

from celery import Celery, chain, chord

import library

app = Celery("books", broker="memory://", backend="cache+memory://")


@app.task
def count_words(book_id, number):
    """Word -> how often, for one chapter."""
    return dict(Counter(re.findall(r"[a-z']+", library.read(book_id, number).lower())))


@app.task
def merge(counts, book_id):
    """Put the chapters together: all words, and the top 3."""
    total = Counter()
    for count in counts:
        total.update(count)
    top = sorted(total.items(), key=lambda item: (-item[1], item[0]))[:3]
    return {"book": book_id, "words": sum(total.values()), "top": [list(item) for item in top]}


@app.task
def save(report, book_id):
    library.save_report(book_id, report)


@app.task
def tell(text):
    library.notify(text)


def statistics(book_id):
    """The whole workflow as a signature."""
    title = library.title(book_id)
    chapters = library.chapter_count(book_id)
    if not chapters:
        raise ValueError(f"{title} has no chapters")
    counting = chord([count_words.s(book_id, number) for number in range(chapters)], merge.s(book_id))
    steps = chain(counting, save.s(book_id), tell.si(f"Report for {title} is ready"))
    return steps.on_error(tell.si(f"Report for {title} failed"))


if __name__ == "__main__":
    import time

    from kit import run_worker

    library.add_book("b1", "Tiny", ["The cat. The dog!", "the owl's nest"])
    run_worker(app)
    statistics("b1").delay()
    time.sleep(2)
    print(library.report("b1"), library.messages())
