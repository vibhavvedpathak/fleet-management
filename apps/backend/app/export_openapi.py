"""Write the api description to a file. The web app turns it into TypeScript types.

uv run python -m app.export_openapi
"""

import json
from pathlib import Path

from app.api_main import app

WEB_COPY = Path("../web/api/openapi.json")  # seen from apps/backend


def description() -> str:
    return json.dumps(app.openapi(), indent=2) + "\n"


if __name__ == "__main__":
    WEB_COPY.write_text(description(), encoding="utf-8", newline="\n")
    print("Written. Now run 'pnpm api-types' in apps/web.")
