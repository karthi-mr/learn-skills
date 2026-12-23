"""The journal's views."""
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required, permission_required
from django.contrib.auth.forms import UserCreationForm
from django.db.models import Q
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from .forms import EntryForm
from .models import Entry


def join(request):
    if request.user.is_authenticated:
        return redirect("journal:list")
    form = UserCreationForm(request.POST or None)
    if form.is_valid():
        login(request, form.save())
        return redirect("journal:list")
    return render(request, "journal/form.html", {"form": form, "heading": "Join"})


@login_required
def entry_list(request):
    return render(request, "journal/list.html", {"entries": request.user.entries.all(), "heading": "My journal"})


def shared(request):
    entries = Entry.objects.filter(is_shared=True).select_related("owner")
    return render(request, "journal/list.html", {"entries": entries, "heading": "Shared entries"})


def detail(request, pk):
    mine = Q(owner=request.user) if request.user.is_authenticated else Q()
    visible = Entry.objects.filter(Q(is_shared=True) | mine) if mine else Entry.objects.filter(is_shared=True)
    return render(request, "journal/detail.html", {"entry": get_object_or_404(visible, pk=pk)})


@login_required
def create(request):
    form = EntryForm(request.POST or None)
    if form.is_valid():
        entry = form.save(commit=False)
        entry.owner = request.user
        entry.save()
        return redirect("journal:detail", pk=entry.pk)
    return render(request, "journal/form.html", {"form": form, "heading": "New entry"})


@login_required
def edit(request, pk):
    entry = get_object_or_404(request.user.entries, pk=pk)
    form = EntryForm(request.POST or None, instance=entry)
    if form.is_valid():
        form.save()
        return redirect("journal:detail", pk=entry.pk)
    return render(request, "journal/form.html", {"form": form, "heading": "Change entry"})


@login_required
@require_POST
def delete(request, pk):
    get_object_or_404(request.user.entries, pk=pk).delete()
    return redirect("journal:list")


@login_required
@permission_required("journal.hide_entry", raise_exception=True)
@require_POST
def hide(request, pk):
    entry = get_object_or_404(Entry, pk=pk, is_shared=True)
    entry.is_shared = False
    entry.save()
    return redirect("journal:shared")
