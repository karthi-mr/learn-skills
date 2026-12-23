"""The events in the admin."""
from django.contrib import admin

from .models import Event, SignUp


class SignUpInline(admin.TabularInline):
    model = SignUp
    extra = 0


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ["title", "starts_on", "places", "free_places"]
    search_fields = ["title"]
    inlines = [SignUpInline]


@admin.register(SignUp)
class SignUpAdmin(admin.ModelAdmin):
    list_display = ["name", "email", "event", "guests"]
    list_filter = ["event"]
    search_fields = ["name", "email"]
