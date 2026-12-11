# The entry point Gunicorn (and the grader) imports: `app` is the Flask application.
from shipit import create_app

app = create_app()
