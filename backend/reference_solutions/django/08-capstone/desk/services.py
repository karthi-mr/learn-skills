"""The rules of the help desk. Pages and API both use these functions."""
from functools import partial

from django.core.exceptions import PermissionDenied
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Q

from .models import Comment, Ticket

Status = Ticket.Status


class DeskError(Exception):
    """That doesn't work right now. The message says why."""


def is_agent(user):
    return user.has_perm("desk.handle_ticket")


def visible_comments(ticket, user):
    """The comments this person may read. Internal notes are for agents."""
    comments = ticket.comments.select_related("author")
    return comments if is_agent(user) else comments.filter(is_internal=False)


def take(ticket, user):
    """An agent starts to work on a ticket."""
    if not is_agent(user):
        raise PermissionDenied
    free = Ticket.objects.filter(Q(agent=None) | Q(agent=user), pk=ticket.pk).exclude(status=Status.SOLVED)
    if not free.update(agent=user, status=Status.WORKING):
        raise DeskError("This ticket is solved, or a colleague has it.")
    ticket.refresh_from_db()


def solve(ticket, user):
    """An agent or the customer closes the ticket."""
    if not (is_agent(user) or ticket.customer == user):
        raise PermissionDenied
    if not Ticket.objects.filter(pk=ticket.pk).exclude(status=Status.SOLVED).update(status=Status.SOLVED):
        raise DeskError("This ticket is solved already.")
    ticket.refresh_from_db()


def reply(ticket, user, text, is_internal=False):
    """Add a comment. A customer's reply opens a solved ticket again."""
    agent = is_agent(user)
    if not (agent or ticket.customer == user) or (is_internal and not agent):
        raise PermissionDenied
    if not text.strip():
        raise DeskError("Please write something.")
    with transaction.atomic():
        comment = Comment.objects.create(ticket=ticket, author=user, text=text.strip(), is_internal=is_internal)
        ticket.refresh_from_db()
        if user == ticket.customer and ticket.status == Status.SOLVED:
            ticket.status = Status.WORKING if ticket.agent else Status.OPEN
            ticket.save(update_fields=["status"])
        if user != ticket.customer and not is_internal:
            transaction.on_commit(partial(send_mail, f"New reply: {ticket.title}", comment.text, None, [ticket.customer.email]))
    return comment
