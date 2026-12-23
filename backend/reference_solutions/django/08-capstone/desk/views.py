"""The help desk's pages."""
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from . import services
from .forms import TicketForm
from .models import Ticket


def _ticket(request, pk):
    return get_object_or_404(Ticket.objects.visible_to(request.user), pk=pk)


def _try(request, pk, action):
    """Run an action on a ticket, show its error as a message, and go back to the ticket."""
    ticket = _ticket(request, pk)
    try:
        action(ticket)
    except services.DeskError as error:
        messages.error(request, str(error))
    return redirect("desk:detail", pk=pk)


@login_required
def ticket_list(request):
    tickets = Ticket.objects.visible_to(request.user).select_related("customer", "agent")
    status = request.GET.get("status", "")
    if status:
        tickets = tickets.filter(status=status)
    return render(request, "desk/list.html", {"tickets": tickets, "status": status})


@login_required
def create(request):
    form = TicketForm(request.POST or None)
    if form.is_valid():
        form.instance.customer = request.user
        return redirect("desk:detail", pk=form.save().pk)
    return render(request, "desk/form.html", {"form": form})


@login_required
def detail(request, pk):
    ticket = _ticket(request, pk)
    return render(request, "desk/detail.html", {
        "ticket": ticket,
        "comments": services.visible_comments(ticket, request.user),
        "is_agent": services.is_agent(request.user),
    })


@login_required
@require_POST
def reply(request, pk):
    return _try(request, pk, lambda t: services.reply(t, request.user, request.POST.get("text", ""), "is_internal" in request.POST))


@login_required
@require_POST
def take(request, pk):
    return _try(request, pk, lambda t: services.take(t, request.user))


@login_required
@require_POST
def solve(request, pk):
    return _try(request, pk, lambda t: services.solve(t, request.user))
