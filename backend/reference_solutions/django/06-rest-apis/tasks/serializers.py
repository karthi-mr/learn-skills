"""Tasks as JSON, and the checks for what comes in."""
from django.utils import timezone
from rest_framework import serializers

from .models import Task


class TaskSerializer(serializers.ModelSerializer):
    priority = serializers.IntegerField(min_value=1, max_value=3, default=2)
    is_late = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = ["id", "title", "priority", "due_on", "is_done", "is_late", "created_at"]
        read_only_fields = ["is_done"]

    def get_is_late(self, task):
        return bool(task.due_on and not task.is_done and task.due_on < timezone.localdate())

    def validate_due_on(self, due_on):
        changed = self.instance is None or self.instance.due_on != due_on
        if due_on and changed and due_on < timezone.localdate():
            raise serializers.ValidationError("The date is in the past.")
        return due_on
