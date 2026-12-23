"""Starts the site. The Run button and the grader import `app` from here. (given)"""
import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from django.core.management import call_command
from django.core.wsgi import get_wsgi_application

app = get_wsgi_application()
call_command("migrate", run_syncdb=True, verbosity=0)      # creates the tables of a new database
