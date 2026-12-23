"""The form for an entry. (given)"""
from django import forms

from .models import Entry


class EntryForm(forms.ModelForm):
    class Meta:
        model = Entry
        fields = ["title", "text", "is_shared"]
