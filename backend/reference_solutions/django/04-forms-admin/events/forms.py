"""The sign-up form."""
from django import forms

from .models import SignUp

MAX_GUESTS = 3


class SignUpForm(forms.ModelForm):
    class Meta:
        model = SignUp
        fields = ["name", "email", "guests"]

    def __init__(self, *args, event, **kwargs):
        super().__init__(*args, **kwargs)
        self.event = event

    def clean_email(self):
        email = self.cleaned_data["email"].lower()
        if self.event.signups.filter(email=email).exists():
            raise forms.ValidationError("This address is already signed up.")
        return email

    def clean_guests(self):
        guests = self.cleaned_data["guests"]
        if guests > MAX_GUESTS:
            raise forms.ValidationError(f"You can bring at most {MAX_GUESTS} guests.")
        return guests

    def clean(self):
        cleaned = super().clean()
        if "guests" in cleaned:
            free = self.event.free_places()
            if cleaned["guests"] + 1 > free:
                raise forms.ValidationError(f"Only {free} places are left.")
        return cleaned

    def save(self, commit=True):
        self.instance.event = self.event
        return super().save(commit)
