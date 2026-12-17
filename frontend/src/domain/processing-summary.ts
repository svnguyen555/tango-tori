/** Derives image and batch summaries without discarding uncertain or failed results. */

import type {
  BatchImage,
  BatchImageId,
  BatchProcessingStatus,
  HighlightedRegion,
  ImageProcessingStatus,
  Occurrence,
  VocabularyId,
} from "./processing.types";

export type ImageProcessingSummary = {
  imageId: BatchImageId;
  detectedRegionCount: number;
  extractedWordCount: number;
  reviewRegionCount: number;
  unmatchedRegionCount: number;
};

export function deriveImageProcessingSummary(
  imageId: BatchImageId,
  regions: HighlightedRegion[],
  occurrences: Occurrence[],
): ImageProcessingSummary {
  const imageRegions = regions.filter((region) => region.imageId === imageId);
  const imageOccurrences = occurrences.filter((occurrence) => occurrence.imageId === imageId);

  return {
    imageId,
    detectedRegionCount: imageRegions.length,
    extractedWordCount: imageOccurrences.length,
    reviewRegionCount: imageRegions.filter(
      (region) =>
        region.reviewStatus.kind === "pending" ||
        region.extractionStatus.kind === "uncertain" ||
        region.extractionStatus.kind === "unmatched",
    ).length,
    unmatchedRegionCount: imageRegions.filter(
      (region) => region.extractionStatus.kind === "unmatched",
    ).length,
  };
}

function isActiveStatus(status: ImageProcessingStatus): boolean {
  return status.kind === "processing" || status.kind === "retrying";
}

function isSuccessfulStatus(status: ImageProcessingStatus): boolean {
  return status.kind === "success" || status.kind === "needs-review";
}

export function deriveBatchProcessingStatus(images: BatchImage[]): BatchProcessingStatus {
  if (images.length === 0) {
    return { kind: "empty" };
  }

  if (images.every((image) => image.status.kind === "selected")) {
    return { kind: "ready" };
  }

  if (images.every((image) => image.status.kind === "queued")) {
    return { kind: "queued" };
  }

  if (images.some((image) => isActiveStatus(image.status))) {
    const processedImageCount = images.filter(
      (image) =>
        image.status.kind === "success" ||
        image.status.kind === "needs-review" ||
        image.status.kind === "failed",
    ).length;

    return {
      kind: "processing",
      processedImageCount,
      totalImageCount: images.length,
    };
  }

  if (images.every((image) => image.status.kind === "success")) {
    return { kind: "completed" };
  }

  if (images.every((image) => image.status.kind === "failed")) {
    return {
      kind: "failed",
      error: {
        code: "batch-processing-failed",
        message: "Every image in the batch failed to process.",
        canRetry: images.some((image) =>
          image.status.kind === "failed" ? image.status.error.canRetry : false,
        ),
      },
    };
  }

  const successfulImageCount = images.filter((image) => isSuccessfulStatus(image.status)).length;
  const needsReviewImageCount = images.filter(
    (image) => image.status.kind === "needs-review",
  ).length;
  const failedImageCount = images.filter((image) => image.status.kind === "failed").length;

  return {
    kind: "partial-success",
    successfulImageCount,
    needsReviewImageCount,
    failedImageCount,
  };
}

export function groupOccurrencesByVocabulary(
  occurrences: Occurrence[],
): Map<VocabularyId, Occurrence[]> {
  const occurrencesByVocabulary = new Map<VocabularyId, Occurrence[]>();

  for (const occurrence of occurrences) {
    const existingOccurrences = occurrencesByVocabulary.get(occurrence.vocabularyId) ?? [];
    occurrencesByVocabulary.set(occurrence.vocabularyId, [...existingOccurrences, occurrence]);
  }

  return occurrencesByVocabulary;
}