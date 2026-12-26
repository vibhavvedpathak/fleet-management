from app.export_openapi import WEB_COPY, description


def test_web_app_knows_the_current_api() -> None:
    """If this fails, run the two commands under "After changing an endpoint" in CONTRIBUTING.md."""
    assert WEB_COPY.read_text(encoding="utf-8") == description()
