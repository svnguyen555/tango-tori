"""Provides downloadable Anki packages for reviewed Tango Tori vocabulary cards."""

from urllib.parse import quote

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response

from app.api.v1.routes.text_extraction import _service_error
from app.schemas.anki_export import AnkiPackageRequest
from app.schemas.errors import ErrorResponse
from app.services.anki_export import AnkiExportCard, AnkiPackageError, create_anki_package

router = APIRouter()

ANKI_EXPORT_ERROR_RESPONSES = {
    422: {"model": ErrorResponse, "description": "The requested export is invalid."},
    500: {"model": ErrorResponse, "description": "The Anki package could not be created."},
}


@router.post(
    "/anki-packages",
    response_model=None,
    responses=ANKI_EXPORT_ERROR_RESPONSES,
)
def create_anki_package_download(request: AnkiPackageRequest) -> Response | JSONResponse:
    try:
        package = create_anki_package(
            request.deck_name,
            [
                AnkiExportCard(
                    expression=card.expression,
                    sentence=card.sentence,
                    sentence_translation=card.sentence_translation,
                    sentence_source=card.sentence_source,
                    reading=card.reading,
                    definition=card.definition,
                    source=card.source,
                )
                for card in request.cards
            ],
        )
    except AnkiPackageError as error:
        return _service_error(422, "invalid-anki-export", str(error))
    except OSError as error:
        return _service_error(
            500,
            "anki-package-failed",
            f"Tango Tori could not create the package: {error}",
        )

    encoded_file_name = quote("tango-tori-vocabulary.apkg")
    return Response(
        content=package,
        media_type="application/x-apkg",
        headers={
            "Content-Disposition": (
                'attachment; filename="tango-tori-vocabulary.apkg"; '
                f"filename*=UTF-8''{encoded_file_name}"
            )
        },
    )
