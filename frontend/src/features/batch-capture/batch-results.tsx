"use client";

/** Shows editable extraction results inside each source page's existing report card. */

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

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
import { lookupExampleSentence } from "@/lib/example-sentence-api";
import {
  listSources,
  saveSource,
  saveVocabulary,
  updateVocabulary,
  type VocabularySource,
} from "@/lib/vocabulary-repository";

import type { SelectedBatchImage } from "./batch-capture.types";
import type { ExportVocabularyBatchItem } from "./export-vocabulary-batch";

type ReviewStatus = "unreviewed" | "dismissed";

type DictionaryLookupState = {
  errorMessage: string | null;
  isLoading: boolean;
  lookupExpression: string | null;
  response: DictionaryLookupResponse | null;
  selectedCandidateIndex: number | null;
};

const MAX_CONCURRENT_DICTIONARY_LOOKUPS = 3;

type EditableRegionMatch = HighlightMatch & {
  id: string;
  originalOcrText: string | null;
  editedText: string;
  reviewStatus: ReviewStatus;
  source: "extracted" | "manual";
  originalSentenceContext: string | null;
  editedSentenceContext: string;
  sentenceTranslation: string;
  sentenceSource: string | null;
  sentenceContextStatus:
    | "high-confidence"
    | "needs-review"
    | "possibly-incomplete"
    | "not-found"
    | "manually-edited";
  sentenceContextReviewReasons: string[];
  exampleSentenceError: string | null;
  isLoadingExampleSentence: boolean;
  dictionaryLookup: DictionaryLookupState;
  sourceName: string;
  savedVocabularyId: string | null;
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
  sourceImages: SelectedBatchImage[];
  onVocabularyItemsChange: (items: ExportVocabularyBatchItem[]) => void;
  onRetryImage: (imageId: string) => void;
  retryingImageId: string | null;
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
        sentenceTranslation: "",
        sentenceSource: null,
        sentenceContextStatus:
          regionMatch.sentence_context?.status ?? "not-found",
        sentenceContextReviewReasons:
          regionMatch.sentence_context?.review_reasons ?? [],
        exampleSentenceError: null,
        isLoadingExampleSentence: false,
        dictionaryLookup: {
          errorMessage: null,
          isLoading: false,
          lookupExpression: null,
          response: null,
          selectedCandidateIndex: null,
        },
        sourceName: "",
        savedVocabularyId: null,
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
    "text-extends-beyond-highlight": "OCR may include text outside the highlight.",
    "possible-furigana-only": "Only furigana may have been recognized.",
    "uncertain-highlight-detection": "The highlight itself was uncertain.",
    "unmatched-highlight": "No usable OCR text matched this highlight.",
  };
  return labels[reviewReason] ?? "This result needs review.";
}

function sentenceContextStatusLabel(
  status: Exclude<EditableRegionMatch["sentenceContextStatus"], "high-confidence">,
): string {
  const labels: Record<
    Exclude<EditableRegionMatch["sentenceContextStatus"], "high-confidence">,
    string
  > = {
    "needs-review": "Context: needs review",
    "possibly-incomplete": "Context: possibly incomplete",
    "not-found": "Context: not found",
    "manually-edited": "Context: manually edited",
  };
  return labels[status];
}

function sentenceContextStatusClass(
  status: Exclude<EditableRegionMatch["sentenceContextStatus"], "high-confidence">,
): string {
  if (status === "not-found") {
    return "bg-[var(--error-soft)] text-[var(--error)]";
  }
  return "bg-[var(--accent-soft)] text-[var(--accent-dark)]";
}

function dictionaryStatusLabel(
  status: Exclude<DictionaryLookupResponse["status"], "matched">,
): string {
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

function externalExampleDisabledReason(
  match: EditableRegionMatch,
  dictionaryCandidate: DictionaryLookupCandidate | null,
): string | null {
  if (match.isLoadingExampleSentence) {
    return "Loading an external example sentence.";
  }
  if (match.dictionaryLookup.isLoading) {
    return "Wait for dictionary lookup to finish before using an external example.";
  }
  if (!dictionaryCandidate) {
    return "A matching dictionary entry is required before using an external example.";
  }
  return null;
}

function exampleSourceLabel(source: string): string {
  return source === "JMdict example sentence (Tatoeba)" ? "Tatoeba" : source;
}

function currentVocabularyValues(match: EditableRegionMatch) {
  const dictionaryCandidate = selectedDictionaryCandidate(match);
  return {
    expression: dictionaryCandidate?.headword ?? match.editedText.trim(),
    sentence: match.editedSentenceContext.trim(),
    sentenceTranslation: match.sentenceTranslation.trim(),
    sentenceSource: match.sentenceSource,
    reading: dictionaryCandidate?.reading ?? match.reading_text,
    definition: dictionaryCandidate?.definitions.join("; ") ?? null,
    sourceName: match.sourceName.trim() || null,
  };
}

function toExportVocabularyBatchItem(match: EditableRegionMatch): ExportVocabularyBatchItem {
  const vocabularyValues = currentVocabularyValues(match);
  return {
    id: match.id,
    ...vocabularyValues,
  };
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
  onVocabularyItemsChange,
  onRetryImage,
  retryingImageId,
  results,
  sourceImages,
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
  const [batchSourceName, setBatchSourceName] = useState("");
  const [isApplyingBatchSource, setIsApplyingBatchSource] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [dictionaryLookupQueueVersion, setDictionaryLookupQueueVersion] = useState(0);
  const [viewingSourceImageId, setViewingSourceImageId] = useState<string | null>(null);
  const sourceImageTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sourceImageCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const runningDictionaryLookupKeys = useRef(new Set<string>());
  const sourceImagesById = useMemo(
    () => new Map(sourceImages.map((sourceImage) => [sourceImage.id, sourceImage])),
    [sourceImages],
  );
  const viewingSourceImage = viewingSourceImageId
    ? sourceImagesById.get(viewingSourceImageId) ?? null
    : null;

  useEffect(() => {
    setImages((currentImages) =>
      results.images.map((imageResult) => {
        const currentImage = currentImages.find(
          (image) => image.imageId === imageResult.image_id,
        );

        if (
          !currentImage ||
          currentImage.status === "failed" ||
          imageResult.status === "failed"
        ) {
          return toEditableImageResult(imageResult);
        }

        return currentImage;
      }),
    );
  }, [results]);

  useEffect(() => {
    if (viewingSourceImage) {
      sourceImageCloseButtonRef.current?.focus();
    }
  }, [viewingSourceImage]);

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

  // This scheduler intentionally reacts to review-state revisions rather than the recreated lookup helper.
  useEffect(() => {
    const lookupTargets = images.flatMap((image) =>
      image.matches
        .filter((match) => {
          const expression = match.editedText.trim();
          return (
            match.reviewStatus !== "dismissed" &&
            expression.length > 0 &&
            !match.dictionaryLookup.isLoading &&
            match.dictionaryLookup.lookupExpression !== expression &&
            !runningDictionaryLookupKeys.current.has(`${match.id}:${expression}`)
          );
        })
        .map((match) => ({ expression: match.editedText.trim(), imageId: image.imageId, matchId: match.id })),
    );
    const availableLookupSlots =
      MAX_CONCURRENT_DICTIONARY_LOOKUPS - runningDictionaryLookupKeys.current.size;

    for (const target of lookupTargets.slice(0, Math.max(availableLookupSlots, 0))) {
      const lookupKey = `${target.matchId}:${target.expression}`;
      runningDictionaryLookupKeys.current.add(lookupKey);
      void lookUpDictionary(target.imageId, target.matchId, target.expression).finally(() => {
        runningDictionaryLookupKeys.current.delete(lookupKey);
        setDictionaryLookupQueueVersion((currentVersion) => currentVersion + 1);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictionaryLookupQueueVersion, images]);

  useEffect(() => {
    onVocabularyItemsChange(
      images.flatMap((image) =>
        image.matches
          .filter(
            (match) =>
              match.reviewStatus !== "dismissed" && match.editedText.trim().length > 0,
          )
          .map(toExportVocabularyBatchItem),
      ),
    );
  }, [images, onVocabularyItemsChange]);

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
  const normalizedBatchSourceQuery = batchSourceName
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("ja-JP");
  const matchingBatchSources = sources.filter((source) =>
    source.normalizedName.includes(normalizedBatchSourceQuery),
  );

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

  function closeSourceImageViewer() {
    setViewingSourceImageId(null);
    sourceImageTriggerRef.current?.focus();
  }

  async function saveVocabularyCard(imageId: string, match: EditableRegionMatch) {
    const vocabularyValues = currentVocabularyValues(match);
    setSaveMessage(null);
    setStorageError(null);
    try {
      const saveInput = {
        expression: vocabularyValues.expression,
        sentence: vocabularyValues.sentence,
        sentenceTranslation: vocabularyValues.sentenceTranslation,
        sentenceSource: vocabularyValues.sentenceSource,
        reading: vocabularyValues.reading,
        definition: vocabularyValues.definition,
        sourceName: vocabularyValues.sourceName,
      };
      const savedVocabulary = match.savedVocabularyId
        ? await updateVocabulary({ ...saveInput, vocabularyId: match.savedVocabularyId })
        : await saveVocabulary(saveInput);
      const vocabulary = "vocabulary" in savedVocabulary ? savedVocabulary.vocabulary : savedVocabulary;
      const updatedSources = await listSources();
      setSources(updatedSources);
      updateMatch(imageId, match.id, (currentMatch) => ({
        ...currentMatch,
        savedVocabularyId: vocabulary.id,
      }));
      setSaveMessage(`${vocabulary.expression} was saved to your vocabulary library.`);
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Tango Tori could not save this word locally.",
      );
    }
  }

  function saveEdit(imageId: string, matchId: string) {
    const image = images.find((currentImage) => currentImage.imageId === imageId);
    const match = image?.matches.find((currentMatch) => currentMatch.id === matchId);
    if (!match) {
      return;
    }
    const updatedMatch: EditableRegionMatch = {
      ...match,
      editedText: match.editedText.trim(),
      dictionaryLookup: {
        errorMessage: null,
        isLoading: false,
        lookupExpression: null,
        response: null,
        selectedCandidateIndex: null,
      },
    };
    updateMatch(imageId, matchId, () => updatedMatch);
    setEditingRegionId(null);
    void saveVocabularyCard(imageId, updatedMatch);
  }

  function saveSentenceContextEdit(imageId: string, matchId: string) {
    const image = images.find((currentImage) => currentImage.imageId === imageId);
    const match = image?.matches.find((currentMatch) => currentMatch.id === matchId);
    if (!match) {
      return;
    }
    const updatedMatch: EditableRegionMatch = {
      ...match,
      editedSentenceContext: match.editedSentenceContext.trim(),
      sentenceContextStatus: "manually-edited",
      sentenceContextReviewReasons: [],
    };
    updateMatch(imageId, matchId, () => updatedMatch);
    setEditingContextRegionId(null);
    void saveVocabularyCard(imageId, updatedMatch);
  }

  async function loadExternalExampleSentence(imageId: string, matchId: string) {
    const image = images.find((currentImage) => currentImage.imageId === imageId);
    const match = image?.matches.find((currentMatch) => currentMatch.id === matchId);
    const dictionaryCandidate = match ? selectedDictionaryCandidate(match) : null;
    if (!match || !dictionaryCandidate) {
      return;
    }
    if (
      (match.editedSentenceContext.trim() || match.sentenceTranslation.trim()) &&
      !window.confirm(
        "Replace the current sentence context and translation with an external example? You can still edit both before exporting.",
      )
    ) {
      return;
    }

    updateMatch(imageId, matchId, (currentMatch) => ({
      ...currentMatch,
      exampleSentenceError: null,
      isLoadingExampleSentence: true,
    }));
    try {
      const response = await lookupExampleSentence(dictionaryCandidate.entry_id);
      if (response.status !== "found" || !response.sentence || !response.translation || !response.source) {
        throw new Error("No external example sentence was available for this dictionary entry.");
      }
      const updatedMatch: EditableRegionMatch = {
        ...match,
        editedSentenceContext: response.sentence,
        sentenceTranslation: response.translation,
        sentenceSource: response.source,
        sentenceContextStatus: "manually-edited",
        sentenceContextReviewReasons: [],
        exampleSentenceError: null,
        isLoadingExampleSentence: false,
      };
      updateMatch(imageId, matchId, () => updatedMatch);
      void saveVocabularyCard(imageId, updatedMatch);
    } catch (error) {
      updateMatch(imageId, matchId, (currentMatch) => ({
        ...currentMatch,
        exampleSentenceError:
          error instanceof Error
            ? error.message
            : "Tango Tori could not load an external example sentence.",
        isLoadingExampleSentence: false,
      }));
    }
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
                  reviewStatus: "unreviewed",
                  source: "manual",
                  originalSentenceContext: null,
                  editedSentenceContext: "",
                  sentenceTranslation: "",
                  sentenceSource: null,
                  sentenceContextStatus: "not-found",
                  sentenceContextReviewReasons: [],
                  exampleSentenceError: null,
                  isLoadingExampleSentence: false,
                  dictionaryLookup: {
                    errorMessage: null,
                    isLoading: false,
                    lookupExpression: null,
                    response: null,
                    selectedCandidateIndex: null,
                  },
                  sourceName: "",
                  savedVocabularyId: null,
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
        lookupExpression: reviewedExpression,
        response: null,
        selectedCandidateIndex: null,
      },
    }));

    try {
      const response = await lookupDictionaryExpression(reviewedExpression);
      if (!response) {
        throw new Error("Tango Tori received an invalid dictionary response.");
      }
      updateMatch(imageId, matchId, (match) => ({
        ...match,
        dictionaryLookup:
          match.editedText.trim() === reviewedExpression &&
          match.dictionaryLookup.lookupExpression === reviewedExpression
            ? {
                errorMessage: null,
                isLoading: false,
                lookupExpression: reviewedExpression,
                response,
                selectedCandidateIndex: response.status === "matched" ? 0 : null,
              }
            : match.dictionaryLookup,
      }));
    } catch (error) {
      updateMatch(imageId, matchId, (match) => ({
        ...match,
        dictionaryLookup:
          match.editedText.trim() === reviewedExpression &&
          match.dictionaryLookup.lookupExpression === reviewedExpression
            ? {
                errorMessage:
                  error instanceof Error
                    ? error.message
                    : "Tango Tori could not look up this word.",
                isLoading: false,
                lookupExpression: reviewedExpression,
                response: null,
                selectedCandidateIndex: null,
              }
            : match.dictionaryLookup,
      }));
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
      const updatedMatch: EditableRegionMatch = {
        ...match,
        sourceName: source.name,
      };
      updateMatch(imageId, matchId, () => updatedMatch);
      setEditingSourceRegionId(null);
      await saveVocabularyCard(imageId, updatedMatch);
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

  async function applySourceToAll(): Promise<void> {
    setSaveMessage(null);
    setStorageError(null);
    setIsApplyingBatchSource(true);
    try {
      const source = await saveSource(batchSourceName);
      const updatedSources = await listSources();
      setSources(updatedSources);
      setImages((currentImages) =>
        currentImages.map((image) => ({
          ...image,
          matches: image.matches.map((match) =>
            match.reviewStatus === "dismissed"
              ? match
              : { ...match, sourceName: source.name },
          ),
        })),
      );
      setBatchSourceName(source.name);
      setSaveMessage(`${source.name} was applied to all current vocabulary cards.`);
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Tango Tori could not apply this source to the current vocabulary cards.",
      );
    } finally {
      setIsApplyingBatchSource(false);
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
          const isRetrying = retryingImageId === imageResult.imageId;
          const extractedWordCount = countExtractedWords(imageResult);
          const reviewItemCount = countReviewItems(imageResult);
          const sourceImage = sourceImagesById.get(imageResult.imageId);
          return (
            <li
              className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--paper)] p-5"
              key={imageResult.imageId}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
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
                {sourceImage?.previewStatus === "ready" ? (
                  <button
                    aria-label={`View source page for ${imageResult.fileName}`}
                    className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-[var(--line-strong)] bg-[var(--sage-soft)] shadow-sm transition hover:border-[var(--accent-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                    onClick={(event) => {
                      sourceImageTriggerRef.current = event.currentTarget;
                      setViewingSourceImageId(imageResult.imageId);
                    }}
                    type="button"
                  >
                    <Image
                      alt={`Source page thumbnail for ${imageResult.fileName}`}
                      className="object-cover"
                      fill
                      sizes="64px"
                      src={sourceImage.previewUrl}
                      unoptimized
                    />
                  </button>
                ) : sourceImage ? (
                  <p className="max-w-32 text-right text-xs leading-5 text-[var(--muted)]">
                    Source preview unavailable
                  </p>
                ) : null}
              </div>

              {isFailure ? (
                <div className="mt-4 rounded-xl bg-[var(--error-soft)] p-3">
                  <p className="text-sm leading-6 text-[var(--error)]">
                    {imageResult.error?.message}
                  </p>
                  <button
                    aria-label={`Retry processing ${imageResult.fileName}`}
                    className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--error-line)] bg-white px-4 text-sm font-bold text-[var(--error)] transition hover:bg-[var(--error-soft)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                    disabled={isRetrying || retryingImageId !== null}
                    onClick={() => onRetryImage(imageResult.imageId)}
                    type="button"
                  >
                    {isRetrying ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
                        />
                        Retrying processing…
                      </>
                    ) : (
                      "Retry processing"
                    )}
                  </button>
                </div>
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
                        const dictionaryCandidate =
                          selectedDictionaryCandidate(match);
                        const exampleDisabledReason = externalExampleDisabledReason(
                          match,
                          dictionaryCandidate,
                        );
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
                                {match.source === "manual" && !isDismissed ? (
                                  <p className="mt-1 text-sm text-[var(--muted)]">Manually entered</p>
                                ) : null}
                                {match.sourceName.trim() ? (
                                  <p className="mt-2 text-sm text-[var(--muted)]">
                                    Word source: {match.sourceName.trim()}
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
                                {!isDismissed ? (
                                  <>
                                    <div className="mt-3 border-t border-[var(--line)] pt-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                        Sentence context
                                      </p>
                                      {match.sentenceContextStatus !== "high-confidence" ? (
                                        <span
                                          className={`rounded-full px-2.5 py-1 text-xs font-bold ${sentenceContextStatusClass(match.sentenceContextStatus)}`}
                                        >
                                          {sentenceContextStatusLabel(
                                            match.sentenceContextStatus,
                                          )}
                                        </span>
                                      ) : null}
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
                                    {match.sentenceTranslation ? (
                                      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                                        English: {match.sentenceTranslation}
                                      </p>
                                    ) : null}
                                    {match.sentenceSource ? (
                                      <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                                        Example source: {exampleSourceLabel(match.sentenceSource)}
                                      </p>
                                    ) : null}
                                    {match.exampleSentenceError ? (
                                      <p className="mt-2 text-sm leading-6 text-[var(--error)]" role="alert">
                                        {match.exampleSentenceError}
                                      </p>
                                    ) : null}
                                    <button
                                      aria-label={`Use external example sentence for ${match.editedText || "this word"}`}
                                      className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-soft)] px-3 text-sm font-bold text-[var(--accent-dark)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)] disabled:cursor-not-allowed disabled:bg-[var(--accent-soft)] disabled:text-[var(--muted)] disabled:hover:bg-[var(--line)] disabled:hover:text-[var(--muted)]"
                                      disabled={exampleDisabledReason !== null}
                                      onClick={() =>
                                        void loadExternalExampleSentence(imageResult.imageId, match.id)
                                      }
                                      type="button"
                                    >
                                      {match.isLoadingExampleSentence ? (
                                        <>
                                          <span
                                            aria-hidden="true"
                                            className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
                                          />
                                          Loading external example
                                        </>
                                      ) : (
                                        "Use external example sentence"
                                      )}
                                    </button>
                                    {exampleDisabledReason ? (
                                      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                                        {exampleDisabledReason}
                                      </p>
                                    ) : null}
                                    </div>
                                    <div className="mt-3 border-t border-[var(--line)] pt-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                            Dictionary
                                          </p>
                                          {match.dictionaryLookup.isLoading ? (
                                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]">
                                              <span
                                                aria-hidden="true"
                                                className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
                                              />
                                              Looking up
                                            </span>
                                          ) : match.dictionaryLookup
                                              .response &&
                                            match.dictionaryLookup.response.status !==
                                              "matched" ? (
                                            <span
                                              className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]"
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
                                  </>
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
                                    <button
                                      aria-label={`Edit word ${match.editedText || "word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--line)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() =>
                                        setEditingRegionId(match.id)
                                      }
                                      type="button"
                                    >
                                      Edit Word
                                    </button>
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
                                    ) : (
                                      <button
                                        aria-label={`Edit sentence for ${match.editedText || "word"}`}
                                        className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--line)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                        onClick={() =>
                                          setEditingContextRegionId(match.id)
                                        }
                                        type="button"
                                      >
                                        Edit Sentence
                                      </button>
                                    )}
                                    <button
                                      aria-label={`Set word source for ${match.editedText || "word"}`}
                                      className="min-h-11 rounded-xl border border-[var(--line-strong)] px-3 text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--line)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                                      onClick={() => setEditingSourceRegionId(match.id)}
                                      type="button"
                                    >
                                      {match.sourceName.trim()
                                        ? "Set Word Source"
                                        : "Add Word Source"}
                                    </button>
                                    <button
                                      aria-label={`Remove ${match.editedText || "highlighted region"}`}
                                      className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] transition-colors hover:bg-[var(--error-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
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
                                  <span className="text-sm font-bold text-[var(--ink)]">
                                    Word source (optional)
                                  </span>
                                  <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">
                                    Choose a saved word source or enter a new book title for this word.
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
                                    placeholder="Enter a book or word source title here"
                                    value={match.sourceName}
                                  />
                                </label>
                                {matchingSources.length > 0 ? (
                                  <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--background)] p-2">
                                    <p className="px-2 pb-2 text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                                      Saved word sources
                                    </p>
                                    <ul className="space-y-1">
                                      {matchingSources.map((source) => (
                                        <li key={source.id}>
                                          <button
                                            aria-label={`Use saved word source ${source.name}`}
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
                                    {isSavingSource ? "Saving word source" : "Save Word Source"}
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
                                      Clear Word Source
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
      {viewingSourceImage ? (
        <div
          aria-label={`Source page for ${viewingSourceImage.file.name}`}
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[color:rgba(40,51,45,0.72)] p-4 sm:p-8"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              closeSourceImageViewer();
            }
            if (event.key === "Tab") {
              event.preventDefault();
              sourceImageCloseButtonRef.current?.focus();
            }
          }}
          role="dialog"
        >
          <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-[1.5rem] bg-[var(--paper)] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] p-4 sm:p-5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--muted)]">Source page</p>
                <h3
                  className="truncate text-lg font-bold text-[var(--ink)]"
                  title={viewingSourceImage.file.name}
                >
                  {viewingSourceImage.file.name}
                </h3>
              </div>
              <button
                aria-label="Close source page viewer"
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-white text-[var(--ink)] transition hover:border-[var(--line-strong)] hover:bg-[var(--background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                onClick={closeSourceImageViewer}
                ref={sourceImageCloseButtonRef}
                type="button"
              >
                <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none">
                  <path
                    d="m7 7 10 10M17 7 7 17"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="2"
                  />
                </svg>
              </button>
            </div>
            <div className="min-h-0 overflow-auto bg-[var(--background)] p-3 sm:p-5">
              <Image
                alt={`Source page for ${viewingSourceImage.file.name}`}
                className="mx-auto h-auto max-w-full rounded-lg"
                height={1600}
                sizes="(max-width: 639px) calc(100vw - 48px), min(80vw, 1024px)"
                src={viewingSourceImage.previewUrl}
                unoptimized
                width={1200}
              />
            </div>
          </div>
        </div>
      ) : null}
      {summary.extractedWordCount > 0 ? (
        <section
          aria-labelledby="batch-source-heading"
          className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"
        >
          <h3 id="batch-source-heading" className="text-lg font-bold text-[var(--ink)]">
            Add Word Source to All
          </h3>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
            Apply one word source to every current card, including manually added words. You can still change an individual card afterward.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Word source for all current vocabulary cards</span>
              <input
                aria-label="Word source for all current vocabulary cards"
                className="min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-base text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                onChange={(event) => setBatchSourceName(event.target.value)}
                placeholder="Enter a book or word source title"
                value={batchSourceName}
              />
            </label>
            <button
              className="min-h-11 rounded-xl bg-[var(--ink)] px-4 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isApplyingBatchSource || !batchSourceName.trim()}
              onClick={() => void applySourceToAll()}
              type="button"
            >
              {isApplyingBatchSource
                ? "Applying word source"
                : "Apply Word Source to All"}
            </button>
          </div>
          {matchingBatchSources.length > 0 ? (
            <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--background)] p-2">
              <p className="px-2 pb-2 text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                Saved word sources
              </p>
              <ul className="space-y-1">
                {matchingBatchSources.map((source) => (
                  <li key={source.id}>
                    <button
                      aria-label={`Use saved word source for all cards ${source.name}`}
                      className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold text-[var(--ink)] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                      disabled={isApplyingBatchSource}
                      onClick={() => setBatchSourceName(source.name)}
                      type="button"
                    >
                      {source.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}

export function BatchResults({
  onVocabularyItemsChange,
  onRetryImage,
  retryingImageId,
  results,
  sourceImages,
}: BatchResultsProps) {
  return (
    <BatchResultsContent
      onVocabularyItemsChange={onVocabularyItemsChange}
      onRetryImage={onRetryImage}
      retryingImageId={retryingImageId}
      results={results}
      sourceImages={sourceImages}
    />
  );
}
