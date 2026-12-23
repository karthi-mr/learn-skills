"""The task API."""
from django.db.models import Count, Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .serializers import TaskSerializer


class TaskViewSet(viewsets.ModelViewSet):
    serializer_class = TaskSerializer

    def get_queryset(self):
        tasks = self.request.user.tasks.all()
        if self.action != "list":
            return tasks
        params = self.request.query_params
        if params.get("done") in ("true", "false"):
            tasks = tasks.filter(is_done=params["done"] == "true")
        if params.get("q"):
            tasks = tasks.filter(title__icontains=params["q"])
        return tasks.order_by("priority", "pk")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=["post"])
    def done(self, request, pk=None):
        task = self.get_object()
        task.is_done = True
        task.save()
        return Response(self.get_serializer(task).data)

    @action(detail=False)
    def summary(self, request):
        return Response(self.get_queryset().aggregate(
            total=Count("pk"), done=Count("pk", filter=Q(is_done=True)), open=Count("pk", filter=Q(is_done=False)),
        ))
