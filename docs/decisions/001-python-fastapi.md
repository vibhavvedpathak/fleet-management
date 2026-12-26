# 001: Python with FastAPI for the backend

**Problem.** We need an API that checks every input, documents itself, and later shares code with the vehicle reader and learning features (G1).

**Choice.** FastAPI. You write a normal Python function with type hints. FastAPI uses them to check the input (with Pydantic), and to produce the OpenAPI description that our web app's types are generated from. SQLAlchemy talks to the database and Alembic keeps the list of database changes.

**Alternative.** Django brings an admin page and its own login. We use Keycloak for login and row-level security for companies, so much of Django would go unused.

**Cost.** FastAPI doesn't prescribe a folder structure, so we must keep our own: one package per area, such as `app/companies`.

**In an interview.** "Type hints are the single source: they validate requests, document the API, and generate the frontend types."
