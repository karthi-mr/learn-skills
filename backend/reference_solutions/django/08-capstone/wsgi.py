"""Starts the site. The Run button and the grader import `app` from here. (given)"""
import os

os.environ.setdefault("DJANGO_DEBUG", "1")                 # practice mode. A real server sets its own variables
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from django.core.management import call_command
from django.core.wsgi import get_wsgi_application

app = get_wsgi_application()
call_command("migrate", run_syncdb=True, verbosity=0)      # creates the tables of a new database

from desk.demo import add_demo_data

if "DB_NAME" not in os.environ:                            # not for the tests
    add_demo_data()
