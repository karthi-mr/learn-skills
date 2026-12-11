"""Recipe Book — a server-rendered site (flask --app main run --debug)."""

from flask import Flask, render_template, request

from data import RECIPES
from filters import format_minutes

app = Flask(__name__)
app.add_template_filter(format_minutes, "minutes")

BY_SLUG = {r["slug"]: r for r in RECIPES}


@app.context_processor
def inject_site():
    return {"site_name": "Recipe Book", "recipe_count": len(RECIPES)}


@app.get("/")
def index():
    return render_template("index.html", recipes=RECIPES)


@app.get("/recipes/<slug>")
def recipe(slug):
    found = BY_SLUG.get(slug)
    if found is None:
        return render_template("404.html", message="Recipe not found"), 404
    return render_template("recipe.html", recipe=found)


@app.get("/search")
def search():
    q = request.args.get("q", "").strip()
    needle = q.lower()
    results = [r for r in RECIPES
               if needle in r["title"].lower() or any(needle in i.lower() for i in r["ingredients"])]
    return render_template("search.html", q=q, results=results)
