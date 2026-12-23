"""The recipes app's views."""
from django.http import Http404
from django.shortcuts import render

from .data import RECIPES, all_tags, find_recipe


def index(request):
    return render(request, "recipes/index.html", {"recipes": RECIPES, "tags": all_tags()})


def by_tag(request, tag):
    found = [recipe for recipe in RECIPES if tag in recipe["tags"]]
    return render(request, "recipes/index.html", {"recipes": found, "tags": all_tags(), "tag": tag})


def detail(request, slug):
    recipe = find_recipe(slug)
    if recipe is None:
        raise Http404("No such recipe")
    return render(request, "recipes/detail.html", {"recipe": recipe})
