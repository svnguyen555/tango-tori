"""Provides local JMdict enrichment for reviewed Japanese vocabulary expressions."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.api.v1.routes.text_extraction import _service_error
from app.core.dependencies import get_dictionary_provider, get_morphology_analyzer
from app.schemas.dictionary import (
    DictionaryLookupCandidateResponse,
    DictionaryLookupRequest,
    DictionaryLookupResponse,
)
from app.schemas.errors import ErrorResponse
from app.services.dictionary import DictionaryProvider, DictionaryProviderUnavailableError
from app.services.dictionary_lookup import lookup_dictionary_expression
from app.services.morphology import MorphologyAnalyzer, MorphologyAnalyzerUnavailableError

router = APIRouter()

DICTIONARY_ERROR_RESPONSES = {
    503: {"model": ErrorResponse, "description": "Local dictionary resources are unavailable."},
}


@router.post(
    "/dictionary-lookups",
    response_model=DictionaryLookupResponse,
    responses=DICTIONARY_ERROR_RESPONSES,
)
def lookup_dictionary(
    request: DictionaryLookupRequest,
    dictionary_provider: Annotated[DictionaryProvider, Depends(get_dictionary_provider)],
    morphology_analyzer: Annotated[MorphologyAnalyzer, Depends(get_morphology_analyzer)],
) -> DictionaryLookupResponse | JSONResponse:
    try:
        lookup_result = lookup_dictionary_expression(
            request.expression,
            dictionary_provider,
            morphology_analyzer,
        )
    except (DictionaryProviderUnavailableError, MorphologyAnalyzerUnavailableError) as error:
        return _service_error(503, "dictionary-provider-unavailable", str(error))

    return DictionaryLookupResponse(
        source_expression=lookup_result.source_expression,
        status=lookup_result.status,
        candidates=[
            DictionaryLookupCandidateResponse(
                entry_id=candidate.entry_id,
                source_expression=candidate.source_expression,
                headword=candidate.headword,
                reading=candidate.reading,
                definitions=list(candidate.definitions),
                parts_of_speech=list(candidate.parts_of_speech),
                match_kind=candidate.match_kind,
            )
            for candidate in lookup_result.candidates
        ],
    )
