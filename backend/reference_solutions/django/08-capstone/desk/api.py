"""The help desk's API."""
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from . import services
from .models import Comment, Ticket


class CommentSerializer(serializers.ModelSerializer):
    author = serializers.CharField(source="author.username", read_only=True)
    is_internal = serializers.BooleanField(default=False)

    class Meta:
        model = Comment
        fields = ["id", "author", "text", "is_internal", "created_at"]


class TicketSerializer(serializers.ModelSerializer):
    customer = serializers.CharField(source="customer.username", read_only=True)
    agent = serializers.CharField(source="agent.username", read_only=True, default=None)

    class Meta:
        model = Ticket
        fields = ["id", "title", "description", "status", "customer", "agent", "created_at"]
        read_only_fields = ["status"]


class TicketViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = TicketSerializer

    def get_queryset(self):
        return Ticket.objects.visible_to(self.request.user).select_related("customer", "agent")

    def perform_create(self, serializer):
        serializer.save(customer=self.request.user)

    @action(detail=True, methods=["get", "post"])
    def comments(self, request, pk=None):
        ticket = self.get_object()
        if request.method == "GET":
            return Response(CommentSerializer(services.visible_comments(ticket, request.user), many=True).data)
        data = CommentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        comment = services.reply(ticket, request.user, **data.validated_data)
        return Response(CommentSerializer(comment).data, status=201)

    @action(detail=True, methods=["post"])
    def solve(self, request, pk=None):
        ticket = self.get_object()
        try:
            services.solve(ticket, request.user)
        except services.DeskError as error:
            return Response({"detail": str(error)}, status=409)
        return Response(self.get_serializer(ticket).data)
