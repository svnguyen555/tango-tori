"""Verifies the Anki package endpoint returns downloadable packages and actionable errors."""

from io import BytesIO
from zipfile import ZipFile

from fastapi.testclient import TestClient

from app.main import app


def test_anki_package_download_returns_a_valid_apkg_attachment() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/anki-packages",
            json={
                "deck_name": "Reading",
                "cards": [
                    {
                        "expression": "経験",
                        "sentence": "経験を積んだ。",
                        "reading": "けいけん",
                        "definition": "experience",
                        "source": "進撃の巨人",
                    }
                ],
            },
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/x-colpkg")
    assert "attachment" in response.headers["content-disposition"]
    with ZipFile(BytesIO(response.content)) as archive:
        assert "collection.anki2" in archive.namelist()


def test_anki_package_download_reports_missing_required_card_fields() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/anki-packages",
            json={
                "deck_name": "Reading",
                "cards": [
                    {
                        "expression": "経験",
                        "sentence": "",
                        "reading": "",
                        "definition": "experience",
                    }
                ],
            },
        )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "cards", 0, "reading"]
