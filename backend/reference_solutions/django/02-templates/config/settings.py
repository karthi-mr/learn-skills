"""The project's settings. (given)"""

SECRET_KEY = "only-for-learning"
DEBUG = True
ALLOWED_HOSTS = ["localhost", "127.0.0.1"]

INSTALLED_APPS = ["django.contrib.staticfiles", "recipes"]
MIDDLEWARE = ["django.middleware.common.CommonMiddleware"]
ROOT_URLCONF = "config.urls"
STATIC_URL = "static/"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,                                   # finds recipes/templates/
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]
