"""The events app's views."""
from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render

from .forms import SignUpForm
from .models import Event


def event_list(request):
    return render(request, "events/list.html", {"events": Event.objects.all()})


def event_detail(request, pk):
    event = get_object_or_404(Event, pk=pk)
    if request.method == "POST":
        form = SignUpForm(request.POST, event=event)
        if form.is_valid():
            signup = form.save()
            messages.success(request, f"See you there, {signup.name}!")
            return redirect("events:detail", pk=event.pk)
    else:
        form = SignUpForm(event=event)
    return render(request, "events/detail.html", {"event": event, "form": form})
