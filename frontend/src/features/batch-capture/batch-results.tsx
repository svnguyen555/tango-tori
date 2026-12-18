"use client";

/** Shows editable extraction results inside each source page's existing report card. */

import { useEffect, useMemo, useState } from "react";

import type {
  BatchExtractionImageResult,
  BatchExtractionResponse,
  HighlightMatch,
} from "@/lib/batch-extraction-api";
import {
  lookupDictionaryExpression,
  type DictionaryLookupCandidate,
  type DictionaryLookupResponse,
} from "@/lib/dictionary-api";
import {
  listSources,
  saveSource,
  saveVocabulary,
  updateVocabulary,
  type VocabularySource,
} from "@/lib/vocabulary-repository";

import type { ExportVocabularyBatchItem } from "./export-vocabulary-batch";

type ReviewStatus = "unreviewed" | "reviewed" | "dismissed";

type DictionaryLookupState = {
  errorMessage: string | null;
  isLoading: boolean;
  response: DictionaryLookupResponse | null;
  selectedCandidateIndex: number | null;
};

type EditableRegionMatch = HighlightMatch & {
  id: string;
  originalOcrText: string | null;
  editedText: string;
  reviewStatus: ReviewStatus;
  source: "extracted" | "manual";
  originalSentenceContext: string | null;
  editedSentenceContext: string;
  sentenceContextStatus:
    | "high-confidence"
    | "needs-review"
    | "possibly-incomplete"
    | "not-found"
    | "manually-edited";
  sentenceContextReviewReasons: string[];
  dictionaryLookup: DictionaryLookupState;
  sourceName: string;
  acceptedVocabulary: AcceptedVocabularySnapshot | null;
};

type AcceptedVocabularySnapshot = {
  definition: string | null;
  expression: string;
  reading: string | null;
  sentence: string;
  sourceName: string | null;
  vocabularyId: string;
};

type EditableImageResult = {
  imageId: string;
  fileName: string;
  order: number;
  status: "completed" | "needs-review" | "failed";
  error?: { code: string; message: string };
  detectedRegionCount: number;
  matches: EditableRegionMatch[];
  warnings: string[];
};

type BatchResultsProps = {
  results: BatchExtractionResponse;
  onVocabularyAccepted: (item: ExportVocabularyBatchItem) => void;
};

function createRegionId(imageId: string, regionIndex: number): string {
  return `${imageId}-region-${regionIndex + 1}`;
}

function createManualRegionId(imageId: string): string {
  return `${imageId}-manual-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
}

function toEditableImageResult(
  imageResult: BatchExtractionImageResult,
): EditableImageResult {
  if (imageResult.status === "failed") {
    return {
      imageId: imageResult.image_id,
      fileName: imageResult.file_name,
      order: imageResult.order,
      status: "failed",
      error: imageResult.error,
      detectedRegionCount: 0,
      matches: [],
      warnings: [],
    };
  }

  return {
    imageId: imageResult.image_id,
    fileName: imageResult.file_name,
    order: imageResult.order,
    status: imageResult.status,
    detectedRegionCount: imageResult.extraction.detected_region_count,
    matches: imageResult.extraction.region_matches.map(
      (regionMatch, regionIndex) => ({
        ...regionMatch,
        id: createRegionId(imageResult.image_id, regionIndex),
        originalOcrText: regionMatch.candidate_text,
        editedText: regionMatch.candidate_text ?? "",
        reviewStatus: "unreviewed",
        source: "extracted",
        originalSentenceContext: regionMatch.sentence_context?.text ?? null,
        editedSentenceContext: regionMatch.sentence_context?.text ?? "",
        sentenceContextStatus:
          regionMatch.sentence_context?.status ?? "not-found",
        sentenceContextReviewReasons:
          regionMatch.sentence_context?.review_reasons ?? [],
        dictionaryLookup: {
          errorMessage: null,
          isLoading: false,
          response: null,
          selectedCandidateIndex: null,
        },
        sourceName: "",
        acceptedVocabulary: null,
      }),
    ),
    warnings: imageResult.extraction.warnings,
  };
}

function statusLabel(status: EditableImageResult["status"]): string {
  if (status === "completed") {
    return "Completed";
  }
  if (status === "needs-review") {
    return "Needs review";
  }
  return "Failed";
}

function reviewReasonLabel(reviewReason: string): string {
  const labels: Record<string, string> = {
    "ambiguous-candidates": "Several OCR candidates may fit this highlight.",
    "low-ocr-confidence": "OCR confidence was low.",
    "possible-furigana-only": "Only furigana may have been recognized.",
    "uncertain-highlight-detection": "The highlight itself was uncertain.",
    "unmatched-highlight": "No usable OCR text matched this highlight.",
  };
  return labels[reviewReason] ?? "This result needs review.";
}

function sentenceContextStatusLabel(
  status: EditableRegionMatch["sentenceContextStatus"],
): string {
  const labels: Record<EditableRegionMatch["sentenceContextStatus"], string> = {
    "high-confidence": "Context: high confidence",
    "needs-review": "Context: needs review",
    "possibly-incomplete": "Context: possibly incomplete",
    "not-found": "Context: not found",
    "manually-edited": "Context: manually edited",
  };
  return labels[status];
}

function sentenceContextStatusClass(
  status: EditableRegionMatch["sentenceContextStatus"],
): string {
  if (status === "high-confidence") {
    return "bg-[var(--sage-soft)] text-[var(--sage-dark)]";
  }
  if (status === "not-found") {
    return "bg-[var(--error-soft)] text-[var(--error)]";
  }
  return "bg-[var(--accent-soft)] text-[var(--accent-dark)]";
}

function dictionaryStatusLabel(
  status: DictionaryLookupResponse["status"],
): string {
  if (status === "matched") {
    return "Dictionary match";
  }
  if (status === "needs-review") {
    return "Choose a dictionary match";
  }
  return "No dictionary match found";
}

function selectedDictionaryCandidate(
  match: EditableRegionMatch,
): DictionaryLookupCandidate | null {
  const { response, selectedCandidateIndex } = match.dictionaryLookup;
  if (!response || selectedCandidateIndex === null) {
    return null;
  }
  return response.candidates[selectedCandidateIndex] ?? null;
}

function currentVocabularyValues(match: EditableRegionMatch): Omit<AcceptedVocabularySnapshot, "vocabularyId"> {
  const dictionaryCandidate = selectedDictionaryCandidate(match);
  return {
    expression: match.editedText.trim(),
    sentence: match.editedSentenceContext.trim(),
    reading: dictionaryCandidate?.reading ?? match.reading_text,
    definition: dictionaryCandidate?.definitions.join("; ") ?? null,
    sourceName: match.sourceName.trim() || null,
  };
}

function hasUnsavedVocabularyChanges(match: EditableRegionMatch): boolean {
  if (!match.acceptedVocabulary) {
    return false;
  }

  const currentValues = currentVocabularyValues(match);
  return (
    currentValues.expression !== match.acceptedVocabulary.expression ||
    currentValues.sentence !== match.acceptedVocabulary.sentence ||
    currentValues.reading !== match.acceptedVocabulary.reading ||
    currentValues.definition !== match.acceptedVocabulary.definition ||
    currentValues.sourceName !== match.acceptedVocabulary.sourceName
  );
}

function countExtractedWords(imageResult: EditableImageResult): number {
  return imageResult.matches.filter(
    (match) =>
      match.reviewStatus !== "dismissed" && match.editedText.trim().length > 0,
  ).length;
}

function countReviewItems(imageResult: EditableImageResult): number {
  return imageResult.matches.filter(
    (match) =>
      match.reviewStatus === "unreviewed" &&
      (match.status !== "matched" || match.review_reasons.length > 0),
  ).length;
}

function createReviewState(
  results: BatchExtractionResponse,
): EditableImageResult[] {
  return results.images.map(toEditableImageResult);
}

function BatchResultsContent({
  onVocabularyAccepted,
  results,
}: BatchResultsProps) {
  const [images, setImages] = useState<EditableImageResult[]>(() =>
    createReviewState(results),
  );
  const [editingRegionId, setEditingRegionId] = useState<string | null>(null);
  const [editingContextRegionId, setEditingContextRegionId] = useState<
    string | null
  >(null);
  const [manualTextByImageId, setManualTextByImageId] = useState<
    Record<string, string>
  >({});
  const [sources, setSources] = useState<VocabularySource[]>([]);
  const [editingSourceRegionId, setEditingSourceRegionId] = useState<string | null>(null);
  const [savingSourceRegionId, setSavingSourceRegionId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    void listSources()
      .then(setSources)
      .catch((error: unknown) => {
        setStorageError(
          error instanceof Error
            ? error.message
            : "Tango Tori could not access local vocabulary storage.",
        );
      });
  }, []);

  const summary = useMemo(() => {
    const successfulImages = images.filter(
      (image) => image.status !== "failed",
    );
    return {
      imageCount: images.length,
      detectedRegionCount: successfulImages.reduce(
        (count, image) => count + image.detectedRegionCount,
        0,
      ),
      extractedWordCount: successfulImages.reduce(
        (count, image) => count + countExtractedWords(image),
        0,
      ),
      needsReviewImageCount: successfulImages.filter(
        (image) => countReviewItems(image) > 0,
      ).length,
      failedImageCount: images.length - successfulImages.length,
    };
  }, [images]);

  function updateMatch(
    imageId: string,
    matchId: string,
    update: (match: EditableRegionMatch) => EditableRegionMatch,
  ) {
    setImages((currentImages) =>
      currentImages.map((image) =>
        image.imageId === imageId
          ? {
              ...image,
              matches: image.matches.map((match) =>
                match.id === matchId ? update(match) : match,
              ),
            }
          : image,
      ),
    );
  }

  function saveEdit(imageId: string, matchId: string) {
    updateMatch(imageId, matchId, (match) => ({
      ...match,
      editedText: match.editedText.trim(),
      reviewStatus: "reviewed",
      dictionaryLookup: {
        errorMessage: null,
        isLoading: false,
        response: null,
        selectedCandidateIndex: null,
      },
    }));
    setEditingRegionId(null);
  }

  function saveSentenceContextEdit(imageId: string, matchId: string) {
    updateMatch(imageId, matchId, (match) => ({
      ...match,
      editedSentenceContext: match.editedSentenceContext.trim(),
      sentenceContextStatus: "manually-edited",
      sentenceContextReviewReasons: [],
      reviewStatus: "reviewed",
    }));
    setEditingContextRegionId(null);
  }

  function addManualWord(imageId: string) {
    const text = manualTextByImageId[imageId]?.trim();
    if (!text) {
      return;
    }

    setImages((currentImages) =>
      currentImages.map((image) =>
        image.imageId === imageId
          ? {
              ...image,
              matches: [
                ...image.matches,
                {
                  id: createManualRegionId(imageId),
                  status: "matched",
                  candidate_text: text,
                  originalOcrText: null,
                  editedText: text,
                  reading_text: null,
                  confidence: null,
                  used_fallback_ocr: false,
                  review_reasons: [],
                  reviewStatus: "reviewed",
                  source: "manual",
                  originalSentenceContext: null,
                  editedSentenceContext: "",
                  sentenceContextStatus: "not-found",
                  sentenceContextReviewReasons: [],
                  dictionaryLookup: {
                    errorMessage: null,
                    isLoading: false,
                    response: null,
                    selectedCandidateIndex: null,
                  },
                  sourceName: "",
                  acceptedVocabulary: null,
                },
              ],
            }
          : image,
      ),
    );
    setManualTextByImageId((currentValues) => ({
      ...currentValues,
      [imageId]: "",
    }));
  }

  async function lookUpDictionary(
    imageId: string,
    matchId: string,
    expression: string,
  ) {
    const reviewedExpression = expression.trim();
    if (!reviewedExpression) {
      return;
    }

    updateMatch(imageId, matchId, (match) => ({
      ...match,
      dictionaryLookup: {
        errorMessage: null,
        isLoading: true,
        response: null,
        selectedCandidateIndex: null,
      },
    }));

    try {
      const response = await lookupDictionaryExpression(reviewedExpression);
      updateMatch(imageId, matchId, (match) => ({
        ...match,
        dictionaryLookup: {
          errorMessage: null,
          isLoading: false,
          response,
          selectedCandidateIndex: response.status === "matched" ? 0 : null,
        },
      }));
    } catch (error) {
      updateMatch(imageId, matchId, (match) => ({
        ...match,
        dictionaryLookup: {
          errorMessage:
            error instanceof Error
              ? error.message
              : "Tango Tori could not look up this word.",
          isLoading: false,
          response: null,
          selectedCandidateIndex: null,
        },
      }));
    }
  }

  async function saveAcceptedVocabulary(imageId: string, matchId: string) {
    const image = images.find(
      (currentImage) => currentImage.imageId === imageId,
    );
    const match = image?.matches.find(
      (currentMatch) => currentMatch.id === matchId,
    );
    if (!match) {
      return;
    }

    const vocabularyValues = currentVocabularyValues(match);
    setSaveMessage(null);
    setStorageError(null);
    try {
      const saveInput = {
        expression: vocabularyValues.expression,
        sentence: vocabularyValues.sentence,
        reading: vocabularyValues.reading,
        definition: vocabularyValues.definition,
        sourceName: vocabularyValues.sourceName,
      };
      const savedVocabulary = match.acceptedVocabulary
        ? await updateVocabulary({
            ...saveInput,
            vocabularyId: match.acceptedVocabulary.vocabularyId,
          })
        : await saveVocabulary(saveInput);
      const vocabulary = "vocabulary" in savedVocabulary ? savedVocabulary.vocabulary : savedVocabulary;
      const wasCreated = "wasCreated" in savedVocabulary ? savedVocabulary.wasCreated : false;
      const updatedSources = await listSources();
      setSources(updatedSources);
      setSaveMessage(
        match.acceptedVocabulary
          ? `${vocabulary.expression} was updated in this export batch.`
          : wasCreated
            ? `${vocabulary.expression} was added to this export batch.`
            : `${vocabulary.expression} is already in your vocabulary library and will not be exported again.`,
      );
      updateMatch(imageId, matchId, (currentMatch) => ({
        ...currentMatch,
        reviewStatus: "reviewed",
        acceptedVocabulary: wasCreated || currentMatch.acceptedVocabulary
          ? { ...currentVocabularyValues(currentMatch), vocabularyId: vocabulary.id }
          : null,
      }));
      if (wasCreated || match.acceptedVocabulary) {
        onVocabularyAccepted({
          id: vocabulary.id,
          expression: vocabulary.expression,
          sentence: vocabulary.sentence,
          reading: vocabulary.reading,
          definition: vocabulary.definition,
          sourceName: vocabularyValues.sourceName,
        });
      }
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Tango Tori could not save this word locally.",
      );
    }
  }

  async function saveSourceForMatch(imageId: string, matchId: string) {
    const image = images.find((currentImage) => currentImage.imageId === imageId);
    const match = image?.matches.find((currentMatch) => currentMatch.id === matchId);
    if (!match) {
      return;
    }

    setSaveMessage(null);
    setStorageError(null);
    setSavingSourceRegionId(matchId);
    try {
      const source = await saveSource(match.sourceName);
      const updatedSources = await listSources();
      setSources(updatedSources);
      updateMatch(imageId, matchId, (currentMatch) => ({
        ...currentMatch,
        sourceName: source.name,
      }));
      setEditingSourceRegionId(null);
      setSaveMessage(`${source.name} was saved as a reusable source.`);
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Tango Tori could not save this source locally.",
      );
    } finally {
      setSavingSourceRegionId(null);
    }
  }

  return (
    <section aria-labelledby="batch-results-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">
            Step 2 · Review results
          </p>
          <h2
            id="batch-results-heading"
            className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[var(--ink)]"
          >
            Batch extraction report
          </h2>
        </div>
        <p className="text-sm font-semibold text-[var(--muted)]">
          {summary.extractedWordCount} extracted{" "}
          {summary.extractedWordCount === 1 ? "word" : "words"}
        </p>
      </div>

      {saveMessage ? (
        <p className="mt-5 rounded-xl bg-[var(--sage-soft)] p-3 text-sm leading-6 text-[var(--sage-dark)]" role="status">
          {saveMessage}
        </p>
      ) : null}
      {storageError ? (
        <p className="mt-5 rounded-xl bg-[var(--error-soft)] p-3 text-sm leading-6 text-[var(--error)]" role="alert">
          {storageError}
        </p>
      ) : null}

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">
            Pages
          </dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">
            {summary.imageCount}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">
            Highlights
          </dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">
            {summary.detectedRegionCount}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">
            Review
          </dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">
            {summary.needsReviewImageCount}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">
            Failed
          </dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">
            {summary.failedImageCount}
          </dd>
        </div>
      </dl>

      <ol className="mt-6 space-y-4">
        {images.map((imageResult) => {
          const isFailure = imageResult.status === "failed";
          const extractedWordCount = countExtractedWords(imageResult);
          const reviewItemCount = countReviewItems(imageResult);
          return (
            <li
              className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--paper)] p-5"
              key={imageResult.imageId}
            >
              <div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--muted)]">
                    Page {imageResult.order}
                  </p>
                  <h3
                    className="truncate text-lg font-bold text-[var(--ink)]"
                    title={imageResult.fileName}
                  >
                    {imageResult.fileName}
                  </h3>
                </div>
              </div>

              {isFailure ? (
                <p className="mt-4 rounded-xl bg-[var(--error-soft)] p-3 text-sm leading-6 text-[var(--error)]">
                  {imageResult.error?.message}
                </p>
              ) : (
                <>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-[var(--muted)]">Detected regions</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {imageResult.detectedRegionCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Extracted words</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {extractedWordCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Needs review</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {reviewItemCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Original status</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {statusLabel(imageResult.status)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-5 border-t border-[var(--line)] pt-4">
                    <h4 className="font-bold text-[var(--ink)]">
                      Words from this page
                    </h4>
                    <ul className="mt-3 space-y-3">
                      {imageResult.matches.map((match) => {
                        const isEditing = editingRegionId === match.id;
                        const isEditingContext =
                          editingContextRegionId === match.id;
                        const isEditingSource = editingSourceRegionId === match.id;
                        const isSavingSource = savingSourceRegionId === match.id;
                        const normalizedSourceQuery = match.sourceName
                          .normalize("NFKC")
                          .trim()
                          .toLocaleLowerCase("ja-JP");
                        const matchingSources = sources.filter((source) =>
                          source.normalizedName.includes(normalizedSourceQuery),
                        );
                        const isDismissed = match.reviewStatus === "dismissed";
                        const hasUnsavedChanges = hasUnsavedVocabularyChanges(match);
                        const dictionaryCandidate =
                          selectedDictionaryCandidate(match);
                        return (
                          <li
                            className={
                              isDismissed
                                ? "rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--background)] p-3 text-[var(--muted)]"
                                : "rounded-xl border border-[var(--line)] bg-[var(--background)] p-3"
                            }
                            key={match.id}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                  {match.source === "manual"
                                    ? "Manually added"
                                    : "Highlighted region"}
                                </p>
                                {isEditing ? (
                                  <label className="mt-2 block">
                                    <span className="sr-only">
                                      Correct extracted word
                                    </span>
                                    <input
                                      autoFocus
                                      className="min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-base font-semibold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onChange={(event) =>
                                        updateMatch(
                                          imageResult.imageId,
                                          match.id,
                                          (currentMatch) => ({
                                            ...currentMatch,
                                            editedText: event.target.value,
                                          }),
                                        )
                                      }
                                      value={match.editedText}
                                    />
                                  </label>
                                ) : (
                                  <p className="mt-1 break-words text-lg font-bold text-[var(--ink)]">
                                    {isDismissed
                                      ? "Dismissed region"
                                      : match.editedText || "No word entered"}
                                  </p>
                                )}
                                {match.originalOcrText &&
                                match.originalOcrText !== match.editedText ? (
                                  <p className="mt-1 text-sm text-[var(--muted)]">
                                    Original OCR: {match.originalOcrText}
                                  </p>
                                ) : null}
                                {match.sourceName.trim() ? (
                                  <p className="mt-2 text-sm text-[var(--muted)]">Source: {match.sourceName.trim()}</p>
                                ) : null}
                                {hasUnsavedChanges ? (
                                  <p
                                    className="mt-2 text-sm font-semibold text-[var(--accent-dark)]"
                                    role="status"
                                  >
                                    You have unsaved changes.
                                  </p>
                                ) : null}
                                {match.reading_text ? (
                                  <p className="mt-1 text-sm text-[var(--muted)]">
                                    Possible reading: {match.reading_text}
                                  </p>
                                ) : null}
                                {match.review_reasons.length > 0 &&
                                !isDismissed ? (
                                  <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--accent-dark)]">
                                    {match.review_reasons.map((reason) => (
                                      <li key={reason}>
                                        {reviewReasonLabel(reason)}
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                                {match.source === "extracted" &&
                                !isDismissed ? (
                                  <div className="mt-3 border-t border-[var(--line)] pt-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                        Sentence context
                                      </p>
                                      <span
                                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${sentenceContextStatusClass(match.sentenceContextStatus)}`}
                                      >
                                        {sentenceContextStatusLabel(
                                          match.sentenceContextStatus,
                                        )}
                                      </span>
                                    </div>
                                    {isEditingContext ? (
                                      <label className="mt-2 block">
                                        <span className="sr-only">
                                          Correct sentence context
                                        </span>
                                        <textarea
                                          autoFocus
                                          className="min-h-24 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 py-2 text-base leading-6 text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                          onChange={(event) =>
                                            updateMatch(
                                              imageResult.imageId,
                                              match.id,
                                              (currentMatch) => ({
                                                ...currentMatch,
                                                editedSentenceContext:
                                                  event.target.value,
                                              }),
                                            )
                                          }
                                          value={match.editedSentenceContext}
                                        />
                                      </label>
                                    ) : (
                                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ink)]">
                                        {match.editedSentenceContext ||
                                          "No sentence context was found."}
                                      </p>
                                    )}
                                    {match.originalSentenceContext &&
                                    match.originalSentenceContext !==
                                      match.editedSentenceContext ? (
                                      <p className="mt-2 text-sm text-[var(--muted)]">
                                        Original context:{" "}
                                        {match.originalSentenceContext}
                                      </p>
                                    ) : null}
                                    {match.sentenceContextReviewReasons.length >
                                    0 ? (
                                      <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--accent-dark)]">
                                        {match.sentenceContextReviewReasons.map(
                                          (reason) => (
                                            <li key={reason}>{reason}</li>
                                          ),
                                        )}
                                      </ul>
                                    ) : null}
                                    {!isDismissed ? (
                                      <div className="mt-3 border-t border-[var(--line)] pt-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                            Dictionary
                                          </p>
                                          {match.dictionaryLookup.isLoading ? (
                                            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]">
                                              Looking up
                                            </span>
                                          ) : match.dictionaryLookup
                                              .response ? (
                                            <span
                                              className={
                                                match.dictionaryLookup.response
                                                  .status === "matched"
                                                  ? "rounded-full bg-[var(--sage-soft)] px-2.5 py-1 text-xs font-bold text-[var(--sage-dark)]"
                                                  : "rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]"
                                              }
                                            >
                                              {dictionaryStatusLabel(
                                                match.dictionaryLookup.response
                                                  .status,
                                              )}
                                            </span>
                                          ) : null}
                                        </div>
                                        {dictionaryCandidate ? (
                                          <div className="mt-2 text-sm leading-6 text-[var(--ink)]">
                                            <p>
                                              Dictionary form:{" "}
                                              <strong>
                                                {dictionaryCandidate.headword}
                                              </strong>
                                              {dictionaryCandidate.match_kind ===
                                              "lemma"
                                                ? " (plain form)"
                                                : ""}
                                            </p>
                                            {dictionaryCandidate.reading ? (
                                              <p>
                                                Reading:{" "}
                                                {dictionaryCandidate.reading}
                                              </p>
                                            ) : null}
                                            <p>
                                              Definition:{" "}
                                              {dictionaryCandidate.definitions.join(
                                                "; ",
                                              )}
                                            </p>
                                          </div>
                                        ) : null}
                                        {match.dictionaryLookup.response
                                          ?.status === "needs-review" ? (
                                          <fieldset className="mt-2 space-y-2">
                                            <legend className="text-sm font-semibold text-[var(--ink)]">
                                              Choose the matching dictionary
                                              entry
                                            </legend>
                                            {match.dictionaryLookup.response.candidates.map(
                                              (candidate, index) => (
                                                <label
                                                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] bg-white p-3 text-sm leading-6 text-[var(--ink)]"
                                                  key={`${candidate.entry_id}-${candidate.reading ?? "no-reading"}`}
                                                >
                                                  <input
                                                    checked={
                                                      match.dictionaryLookup
                                                        .selectedCandidateIndex ===
                                                      index
                                                    }
                                                    className="mt-1 size-4 accent-[var(--accent-dark)]"
                                                    name={`dictionary-${match.id}`}
                                                    onChange={() =>
                                                      updateMatch(
                                                        imageResult.imageId,
                                                        match.id,
                                                        (currentMatch) => ({
                                                          ...currentMatch,
                                                          dictionaryLookup: {
                                                            ...currentMatch.dictionaryLookup,
                                                            selectedCandidateIndex:
                                                              index,
                                                          },
                                                        }),
                                                      )
                                                    }
                                                    type="radio"
                                                  />
                                                  <span>
                                                    <strong>
                                                      {candidate.headword}
                                                    </strong>
                                                    {candidate.reading
                                                      ? ` (${candidate.reading})`
                                                      : ""}{" "}
                                                    —{" "}
                                                    {candidate.definitions.join(
                                                      "; ",
                                                    )}
                                                  </span>
                                                </label>
                                              ),
                                            )}
                                          </fieldset>
                                        ) : null}
                                        {match.dictionaryLookup.response
                                          ?.status === "not-found" ? (
                                          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                                            No local dictionary entry was found
                                            for this reviewed expression or its
                                            plain form.
                                          </p>
                                        ) : null}
                                        {match.dictionaryLookup.errorMessage ? (
                                          <p
                                            className="mt-2 text-sm leading-6 text-[var(--error)]"
                                            role="alert"
                                          >
                                            {
                                              match.dictionaryLookup
                                                .errorMessage
                                            }
                                          </p>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {isEditing ? (
                                  <>
                                    <button
                                      aria-label="Save corrected word"
                                      className="min-h-11 rounded-xl bg-[var(--ink)] px-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() =>
                                        saveEdit(imageResult.imageId, match.id)
                                      }
                                      type="button"
                                    >
                                      Save
                                    </button>
                                    <button
                                      aria-label="Cancel word correction"
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() => {
                                        updateMatch(
                                          imageResult.imageId,
                                          match.id,
                                          (currentMatch) => ({
                                            ...currentMatch,
                                            editedText:
                                              currentMatch.originalOcrText ??
                                              "",
                                          }),
                                        );
                                        setEditingRegionId(null);
                                      }}
                                      type="button"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : isDismissed ? (
                                  <button
                                    aria-label="Restore dismissed region"
                                    className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                    onClick={() =>
                                      updateMatch(
                                        imageResult.imageId,
                                        match.id,
                                        (currentMatch) => ({
                                          ...currentMatch,
                                          reviewStatus: "unreviewed",
                                        }),
                                      )
                                    }
                                    type="button"
                                  >
                                    Restore
                                  </button>
                                ) : (
                                  <>
                                    {isEditingContext ? (
                                      <>
                                        <button
                                          aria-label="Save corrected sentence context"
                                          className="min-h-11 rounded-xl bg-[var(--ink)] px-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                          onClick={() =>
                                            saveSentenceContextEdit(
                                              imageResult.imageId,
                                              match.id,
                                            )
                                          }
                                          type="button"
                                        >
                                          Save context
                                        </button>
                                        <button
                                          aria-label="Cancel sentence context correction"
                                          className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                          onClick={() => {
                                            updateMatch(
                                              imageResult.imageId,
                                              match.id,
                                              (currentMatch) => ({
                                                ...currentMatch,
                                                editedSentenceContext:
                                                  currentMatch.originalSentenceContext ??
                                                  "",
                                              }),
                                            );
                                            setEditingContextRegionId(null);
                                          }}
                                          type="button"
                                        >
                                          Cancel context
                                        </button>
                                      </>
                                    ) : match.source === "extracted" ? (
                                      <button
                                        aria-label={`Edit context for ${match.editedText || "extracted word"}`}
                                        className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                        onClick={() =>
                                          setEditingContextRegionId(match.id)
                                        }
                                        type="button"
                                      >
                                        Edit context
                                      </button>
                                    ) : null}
                                    <button
                                      aria-label={`Look up dictionary entry for ${match.editedText || "extracted word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)] disabled:cursor-wait disabled:opacity-60"
                                      disabled={
                                        match.dictionaryLookup.isLoading ||
                                        !match.editedText.trim()
                                      }
                                      onClick={() =>
                                        void lookUpDictionary(
                                          imageResult.imageId,
                                          match.id,
                                          match.editedText,
                                        )
                                      }
                                      type="button"
                                    >
                                      {match.dictionaryLookup.isLoading
                                        ? "Looking up"
                                        : "Look up dictionary"}
                                    </button>
                                    <button
                                      aria-label={`Edit ${match.editedText || "extracted word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() =>
                                        setEditingRegionId(match.id)
                                      }
                                      type="button"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      aria-label={`Set source for ${match.editedText || "extracted word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() => setEditingSourceRegionId(match.id)}
                                      type="button"
                                    >
                                      {match.sourceName.trim() ? "Source" : "Add source"}
                                    </button>
                                    <button
                                      aria-label={`${match.acceptedVocabulary ? "Save changes to" : match.reviewStatus === "reviewed" ? "Review" : "Accept"} ${match.editedText || "extracted word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() =>
                                        void saveAcceptedVocabulary(
                                          imageResult.imageId,
                                          match.id,
                                        )
                                      }
                                      type="button"
                                    >
                                      {match.acceptedVocabulary
                                        ? hasUnsavedChanges
                                          ? "Save changes"
                                          : "Reviewed"
                                        : match.reviewStatus === "reviewed"
                                          ? "Reviewed"
                                          : "Accept"}
                                    </button>
                                    <button
                                      aria-label={`Remove ${match.editedText || "highlighted region"}`}
                                      className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                                      onClick={() =>
                                        updateMatch(
                                          imageResult.imageId,
                                          match.id,
                                          (currentMatch) => ({
                                            ...currentMatch,
                                            reviewStatus: "dismissed",
                                          }),
                                        )
                                      }
                                      type="button"
                                    >
                                      Remove
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                            {isEditingSource && !isDismissed ? (
                              <div className="mt-3 rounded-xl border border-[var(--line)] bg-white p-3">
                                <label className="block">
                                  <span className="text-sm font-bold text-[var(--ink)]">Reading source (optional)</span>
                                  <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">
                                    Choose a saved source or enter a new book title for this word.
                                  </span>
                                  <input
                                    autoFocus
                                    className="mt-2 min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-base text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                    onChange={(event) =>
                                      updateMatch(imageResult.imageId, match.id, (currentMatch) => ({
                                        ...currentMatch,
                                        sourceName: event.target.value,
                                      }))
                                    }
                                    placeholder="Enter a book or source title here"
                                    value={match.sourceName}
                                  />
                                </label>
                                {matchingSources.length > 0 ? (
                                  <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--background)] p-2">
                                    <p className="px-2 pb-2 text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                      Saved sources
                                    </p>
                                    <ul className="space-y-1">
                                      {matchingSources.map((source) => (
                                        <li key={source.id}>
                                          <button
                                            aria-label={`Use saved source ${source.name}`}
                                            className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold text-[var(--ink)] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                            disabled={isSavingSource}
                                            onClick={() =>
                                              updateMatch(imageResult.imageId, match.id, (currentMatch) => ({
                                                ...currentMatch,
                                                sourceName: source.name,
                                              }))
                                            }
                                            type="button"
                                          >
                                            {source.name}
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ) : null}
                                <div className="mt-3 flex flex-wrap gap-2">
                                  <button
                                    className="min-h-11 rounded-xl bg-[var(--ink)] px-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                    disabled={isSavingSource}
                                    onClick={() => void saveSourceForMatch(imageResult.imageId, match.id)}
                                    type="button"
                                  >
                                    {isSavingSource ? "Saving source" : "Save source"}
                                  </button>
                                  {match.sourceName.trim() ? (
                                    <button
                                      className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                                      disabled={isSavingSource}
                                      onClick={() =>
                                        updateMatch(imageResult.imageId, match.id, (currentMatch) => ({
                                          ...currentMatch,
                                          sourceName: "",
                                        }))
                                      }
                                      type="button"
                                    >
                                      Clear source
                                    </button>
                                  ) : null}
                                  <button
                                    className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                    disabled={isSavingSource}
                                    onClick={() => setEditingSourceRegionId(null)}
                                    type="button"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>

                    <form
                      className="mt-4 flex flex-col gap-2 border-t border-[var(--line)] pt-4 sm:flex-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        addManualWord(imageResult.imageId);
                      }}
                    >
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">
                          Manually add a word for {imageResult.fileName}
                        </span>
                        <input
                          className="min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-base text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                          onChange={(event) =>
                            setManualTextByImageId((currentValues) => ({
                              ...currentValues,
                              [imageResult.imageId]: event.target.value,
                            }))
                          }
                          placeholder="Add a word manually"
                          value={manualTextByImageId[imageResult.imageId] ?? ""}
                        />
                      </label>
                      <button
                        className="min-h-11 rounded-xl border border-[var(--ink)] px-4 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                        type="submit"
                      >
                        Add word
                      </button>
                    </form>
                  </div>

                  {imageResult.warnings.length > 0 ? (
                    <ul className="mt-4 space-y-1 rounded-xl bg-[var(--accent-soft)] p-3 text-sm leading-6 text-[var(--ink)]">
                      {imageResult.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function BatchResults({
  onVocabularyAccepted,
  results,
}: BatchResultsProps) {
  const resultKey = results.images
    .map((image) => `${image.image_id}-${image.status}-${image.file_name}`)
    .join("|");

  return (
    <BatchResultsContent
      key={resultKey}
      onVocabularyAccepted={onVocabularyAccepted}
      results={results}
    />
  );
}
