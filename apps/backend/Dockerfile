# One image for the api, the migrations and (from step 2) the worker.
FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app

# Install the packages first. Docker reuses this layer until pyproject.toml or uv.lock changes.
COPY pyproject.toml uv.lock .python-version ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev

COPY . .
ENV PATH="/app/.venv/bin:$PATH"
RUN useradd --no-create-home appuser
USER appuser
CMD ["uvicorn", "app.api_main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
