"""Provides optional locally stored JMdict example sentence pairs."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.api.v1.routes.text_extraction import _service_error
from app.core.dependencies import get_example_sentence_provider
from app.schemas.errors import ErrorResponse
from app.schemas.example_sentences import ExampleSentenceRequest, ExampleSentenceResponse
from app.services.example_sentences import (
    ExampleSentenceProvider,
    ExampleSentenceProviderUnavailableError,
)

router = APIRouter()

EXAMPLE_SENTENCE_ERROR_RESPONSES = {
    503: {"model": ErrorResponse, "description": "Local example sentence data is unavailable."},
}


@router.post(
    "/example-sentences",
    response_model=ExampleSentenceResponse,
    responses=EXAMPLE_SENTENCE_ERROR_RESPONSES,
)
def lookup_example_sentence(
    request: ExampleSentenceRequest,
    provider: Annotated[ExampleSentenceProvider, Depends(get_example_sentence_provider)],
) -> ExampleSentenceResponse | JSONResponse:
    try:
        examples = provider.lookup(request.entry_id)
    except ExampleSentenceProviderUnavailableError as error:
        return _service_error(503, "example-sentence-provider-unavailable", str(error))

    if not examples:
        return ExampleSentenceResponse(
            status="not-found",
            sentence=None,
            translation=None,
            source=None,
        )

    example = examples[0]
    return ExampleSentenceResponse(
        status="found",
        sentence=example.sentence,
        translation=example.translation,
        source=example.source,
    )
