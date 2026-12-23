"""The family's recipes, instead of a database. (given)"""

RECIPES = [
    {"slug": "lemon-rice", "title": "Lemon Rice", "minutes": 25, "tags": ["rice", "quick"], "servings": 4,
     "ingredients": ["2 cups cooked rice", "1 lemon", "1 tsp mustard seeds"], "steps": ["Fry the seeds.", "Mix in rice and lemon."]},
    {"slug": "masala-dosa", "title": "Masala Dosa", "minutes": 95, "tags": ["breakfast"], "servings": 6,
     "ingredients": ["3 cups batter", "4 potatoes", "2 onions"], "steps": ["Cook the filling.", "Spread the batter.", "Fill and fold."]},
    {"slug": "mac-and-cheese", "title": "Mac & Cheese", "minutes": 60, "tags": ["pasta"], "servings": 1,
     "ingredients": ["200 g macaroni", "150 g cheese"], "steps": ["Boil the pasta.", "Stir in the cheese."]},
    {"slug": "mango-lassi", "title": "Mango Lassi", "minutes": 5, "tags": ["drink", "quick"], "servings": 2,
     "ingredients": ["1 mango", "1 cup yoghurt"], "steps": []},
]


def find_recipe(slug):
    """The recipe with this slug, or None."""
    return next((recipe for recipe in RECIPES if recipe["slug"] == slug), None)


def all_tags():
    """Every tag once, sorted."""
    return sorted({tag for recipe in RECIPES for tag in recipe["tags"]})
