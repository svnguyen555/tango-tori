"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  extractBatchImage,
  extractBatchImagesSequentially,
  summarizeBatchExtractionResults,
  type BatchExtractionProgress,
  type BatchExtractionResponse,
} from "@/lib/batch-extraction-api";
import { MAX_BATCH_IMAGES, validateImageSelection } from "@/lib/image-validation";

import { BatchImagePicker } from "./batch-image-picker";
import type { ImageValidationError, SelectedBatchImage } from "./batch-capture.types";
import { BatchProgress } from "./batch-progress";
import { BatchResults } from "./batch-results";
import { BatchSummary } from "./batch-summary";
import {
  ExportVocabularyBatch,
  type ExportVocabularyBatchItem,
} from "./export-vocabulary-batch";
import { SelectedImageCard } from "./selected-image-card";

function moveImage(
  batchImages: SelectedBatchImage[],
  imageId: string,
  offset: -1 | 1,
): SelectedBatchImage[] {
  const currentIndex = batchImages.findIndex((batchImage) => batchImage.id === imageId);
  const targetIndex = currentIndex + offset;

  if (currentIndex === -1 || targetIndex < 0 || targetIndex >= batchImages.length) {
    return batchImages;
  }

  const reorderedImages = [...batchImages];
  [reorderedImages[currentIndex], reorderedImages[targetIndex]] = [
    reorderedImages[targetIndex],
    reorderedImages[currentIndex],
  ];
  return reorderedImages;
}

function createImageId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `image-${Date.now()}-${Math.random()}`;
}

export function BatchCaptureView() {
  const [batchImages, setBatchImages] = useState<SelectedBatchImage[]>([]);
  const [validationErrors, setValidationErrors] = useState<ImageValidationError[]>([]);
  const [batchResults, setBatchResults] = useState<BatchExtractionResponse | null>(null);
  const [extractionProgress, setExtractionProgress] = useState<BatchExtractionProgress | null>(null);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [retryingImageId, setRetryingImageId] = useState<string | null>(null);
  const [exportVocabularyItems, setExportVocabularyItems] = useState<ExportVocabularyBatchItem[]>([]);
  const previewUrlsRef = useRef(new Set<string>());
  const batchResultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previewUrls = previewUrlsRef.current;

    return () => {
      for (const previewUrl of previewUrls) {
        URL.revokeObjectURL(previewUrl);
      }
      previewUrls.clear();
    };
  }, []);

  useEffect(() => {
    const resultsElement = batchResultsRef.current;
    if (!batchResults || !resultsElement) {
      return;
    }

    const shouldReduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    resultsElement.scrollIntoView({
      behavior: shouldReduceMotion ? "auto" : "smooth",
      block: "start",
    });
    resultsElement.focus({ preventScroll: true });
  }, [batchResults]);

  function handleSelectFiles(files: File[]) {
    if (files.length === 0) {
      return;
    }

    const { acceptedFiles, errors } = validateImageSelection(files, batchImages.length);
    const newBatchImages = acceptedFiles.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);

      return {
        id: createImageId(),
        file,
        previewUrl,
        previewStatus: "ready" as const,
      };
    });

    setBatchImages((currentImages) => [...currentImages, ...newBatchImages]);
    setValidationErrors(errors);
    setBatchResults(null);
    setExportVocabularyItems([]);
    setExtractionProgress(null);
    setExtractionError(null);
  }

  function handleRemove(imageId: string) {
    setBatchImages((currentImages) => {
      const imageToRemove = currentImages.find((batchImage) => batchImage.id === imageId);
      if (imageToRemove) {
        URL.revokeObjectURL(imageToRemove.previewUrl);
        previewUrlsRef.current.delete(imageToRemove.previewUrl);
      }
      return currentImages.filter((batchImage) => batchImage.id !== imageId);
    });
    setBatchResults(null);
    setExportVocabularyItems([]);
    setExtractionProgress(null);
    setExtractionError(null);
  }

  async function handleExtract() {
    if (batchImages.length === 0 || isExtracting) {
      return;
    }

    setIsExtracting(true);
    setExtractionError(null);
    setBatchResults(null);
    setExtractionProgress(null);
    setExportVocabularyItems([]);
    try {
      setBatchResults(await extractBatchImagesSequentially(batchImages, setExtractionProgress));
    } catch (error) {
      setExtractionError(
        error instanceof Error ? error.message : "Tango Tori could not process this batch.",
      );
    } finally {
      setIsExtracting(false);
    }
  }

  async function handleRetryImage(imageId: string) {
    if (isExtracting || retryingImageId || !batchResults) {
      return;
    }

    const batchImage = batchImages.find((currentImage) => currentImage.id === imageId);
    const failedImageResult = batchResults.images.find(
      (imageResult) => imageResult.image_id === imageId && imageResult.status === "failed",
    );
    if (!batchImage || !failedImageResult) {
      return;
    }

    setRetryingImageId(imageId);
    try {
      const retriedImageResult = await extractBatchImage(batchImage, failedImageResult.order);
      setBatchResults((currentResults) => {
        if (!currentResults) {
          return currentResults;
        }

        const images = currentResults.images.map((imageResult) =>
          imageResult.image_id === imageId ? retriedImageResult : imageResult,
        );
        return { images, summary: summarizeBatchExtractionResults(images) };
      });
    } finally {
      setRetryingImageId(null);
    }
  }

  function handlePreviewError(imageId: string) {
    setBatchImages((currentImages) =>
      currentImages.map((batchImage) =>
        batchImage.id === imageId
          ? { ...batchImage, previewStatus: "unavailable" }
          : batchImage,
      ),
    );
  }

  const hasImages = batchImages.length > 0;
  const isBatchFull = batchImages.length >= MAX_BATCH_IMAGES;

  return (
    <main className="min-h-dvh bg-[var(--background)]">
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-4 sm:px-8 sm:pt-6 lg:px-12">
        <header className="flex items-center justify-between gap-4" aria-label="Primary">
          <a
            className="flex min-h-11 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
            href="#top"
            aria-label="Tango Tori home"
          >
            <span className="grid size-11 place-items-center rounded-2xl bg-[var(--ink)] text-xl text-white shadow-[0_8px_24px_rgba(40,51,45,0.18)]">
              鳥
            </span>
            <span className="text-lg font-bold tracking-[-0.03em] text-[var(--ink)]">
              Tango Tori
            </span>
          </a>
          <Link
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line-strong)] bg-white/70 px-4 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
            href="/vocabulary"
          >
            Vocabulary library
          </Link>
        </header>

        <section id="top" className="py-10 sm:py-14" aria-labelledby="batch-heading">
          <div className="max-w-3xl">
            <p className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-dark)]">
              <span className="size-2 rounded-full bg-[var(--accent)]" />
              Step 1 · Choose highlighted pages
            </p>
            <h1
              id="batch-heading"
              className="text-balance text-4xl font-bold leading-[1.02] tracking-[-0.05em] text-[var(--ink)] sm:text-5xl lg:text-6xl"
            >
              Build a photo batch from your reading session.
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-base leading-7 text-[var(--muted)] sm:text-lg">
              Select photos of pages where you used a physical highlighter. Check the
              order before extraction so every future word can stay connected to its
              source image.
            </p>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
          <div className="min-w-0 space-y-6">
            <BatchImagePicker
              hasImages={hasImages}
              isBatchFull={isBatchFull}
              isLocked={isExtracting}
              onSelectFiles={handleSelectFiles}
            />

            {validationErrors.length > 0 ? (
              <section
                aria-labelledby="selection-errors-heading"
                className="rounded-2xl border border-[var(--error-line)] bg-[var(--error-soft)] p-4"
                role="alert"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="selection-errors-heading" className="font-bold text-[var(--error)]">
                      Some photos were not added
                    </h2>
                    <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--error)]">
                      {validationErrors.map((error) => (
                        <li key={error.id}>{error.message}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    aria-label="Dismiss image selection errors"
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--error)] transition hover:bg-white/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                    onClick={() => setValidationErrors([])}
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
              </section>
            ) : null}

            {hasImages ? (
              <section aria-labelledby="selected-pages-heading">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2
                      id="selected-pages-heading"
                      className="text-2xl font-bold tracking-[-0.03em] text-[var(--ink)]"
                    >
                      Selected pages
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {isExtracting
                        ? "Page order is locked while extraction is running."
                        : "Use the arrow controls to set the page order."}
                    </p>
                  </div>
                  <span aria-live="polite" className="text-sm font-semibold text-[var(--muted)]">
                    {batchImages.length} of {MAX_BATCH_IMAGES}
                  </span>
                </div>

                <ol className="space-y-4">
                  {batchImages.map((batchImage, index) => (
                    <SelectedImageCard
                      batchImage={batchImage}
                      imageCount={batchImages.length}
                      index={index}
                      isLocked={isExtracting}
                      key={batchImage.id}
                      onMoveDown={(imageId) =>
                        setBatchImages((currentImages) =>
                          isExtracting ? currentImages : moveImage(currentImages, imageId, 1),
                        )
                      }
                      onMoveUp={(imageId) =>
                        setBatchImages((currentImages) =>
                          isExtracting ? currentImages : moveImage(currentImages, imageId, -1),
                        )
                      }
                      onPreviewError={handlePreviewError}
                      onRemove={(imageId) => {
                        if (!isExtracting) {
                          handleRemove(imageId);
                        }
                      }}
                    />
                  ))}
                </ol>
              </section>
            ) : (
              <section className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--paper)] p-6 text-center sm:p-8">
                <h2 className="font-bold text-[var(--ink)]">No page photos selected yet</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
                  Your selected pages will appear here with controls to review, reorder,
                  or remove them before extraction.
                </p>
              </section>
            )}
          </div>

          <BatchSummary
            imageCount={batchImages.length}
            isExtracting={isExtracting}
            onExtract={handleExtract}
            processedImageCount={extractionProgress?.completedImageCount ?? 0}
          />
        </div>

        {extractionError ? (
          <section
            aria-labelledby="extraction-error-heading"
            className="mt-8 rounded-2xl border border-[var(--error-line)] bg-[var(--error-soft)] p-4"
            role="alert"
          >
            <h2 id="extraction-error-heading" className="font-bold text-[var(--error)]">
              Batch extraction could not start
            </h2>
            <p className="mt-1 text-sm leading-6 text-[var(--error)]">{extractionError}</p>
          </section>
        ) : null}

        {extractionProgress ? <BatchProgress progress={extractionProgress} /> : null}

        {batchResults ? (
          <div ref={batchResultsRef} tabIndex={-1}>
            <BatchResults
              onVocabularyItemsChange={setExportVocabularyItems}
              onRetryImage={handleRetryImage}
              results={batchResults}
              retryingImageId={retryingImageId}
              sourceImages={batchImages}
            />
          </div>
        ) : null}

        {batchResults ? (
          <ExportVocabularyBatch items={exportVocabularyItems} />
        ) : null}
      </div>
    </main>
  );
}