"""Journal entries. (given)"""
from django.conf import settings
from django.db import models


class Entry(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="entries")
    title = models.CharField(max_length=120)
    text = models.TextField(blank=True)
    is_shared = models.BooleanField("share with everybody", default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name_plural = "entries"
        permissions = [("hide_entry", "Can hide a shared entry")]

    def __str__(self):
        return self.title
