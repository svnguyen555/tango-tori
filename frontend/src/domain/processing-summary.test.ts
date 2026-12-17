/** Verifies processing summaries, state derivation, and preserved vocabulary sources. */

import { describe, expect, it } from "vitest";

import {
  deriveBatchProcessingStatus,
  deriveImageProcessingSummary,
  groupOccurrencesByVocabulary,
} from "./processing-summary";
import type {
  BatchImage,
  HighlightedRegion,
  ImageProcessingStatus,
  Occurrence,
} from "./processing.types";

function createBatchImage(id: string, status: ImageProcessingStatus): BatchImage {
  return {
    id,
    batchId: "batch-1",
    fileName: `${id}.jpg`,
    order: Number(id.slice(-1)),
    status,
  };
}

function createRegion(
  id: string,
  imageId: string,
  extractionKind: "matched" | "uncertain" | "unmatched",
): HighlightedRegion {
  const extractionStatus =
    extractionKind === "matched"
      ? ({ kind: "matched", ocrText: "経験", confidence: 0.96 } as const)
      : extractionKind === "uncertain"
        ? ({
            kind: "uncertain",
            ocrText: "複雑",
            confidence: 0.52,
            reason: "Low OCR confidence",
          } as const)
        : ({ kind: "unmatched", reason: "No OCR box overlapped the highlight" } as const);

  return {
    id,
    imageId,
    boundingBox: { x: 10, y: 20, width: 100, height: 30 },
    detectedColor: "yellow",
    extractionStatus,
    reviewStatus: extractionKind === "matched" ? { kind: "not-required" } : { kind: "pending" },
  };
}

const occurrences: Occurrence[] = [
  {
    id: "occurrence-1",
    vocabularyId: "vocabulary-experience",
    imageId: "image-1",
    sourceKind: "extracted",
    highlightedRegionIds: ["region-1"],
    originalOcrText: "経験",
    correctedExpression: null,
    sentenceContext: null,
    confidence: 0.96,
  },
  {
    id: "occurrence-2",
    vocabularyId: "vocabulary-experience",
    imageId: "image-2",
    sourceKind: "extracted",
    highlightedRegionIds: ["region-3", "region-4"],
    originalOcrText: "経験",
    correctedExpression: null,
    sentenceContext: null,
    confidence: 0.88,
  },
];

describe("deriveImageProcessingSummary", () => {
  it("keeps detected-region counts separate from extracted-word counts", () => {
    const regions = [
      createRegion("region-1", "image-1", "matched"),
      createRegion("region-2", "image-1", "unmatched"),
      createRegion("region-3", "image-2", "matched"),
    ];

    const summary = deriveImageProcessingSummary("image-1", regions, occurrences);

    expect(summary).toEqual({
      imageId: "image-1",
      detectedRegionCount: 2,
      extractedWordCount: 1,
      reviewRegionCount: 1,
      unmatchedRegionCount: 1,
    });
  });

  it("counts uncertain regions as needing review without treating them as unmatched", () => {
    const regions = [createRegion("region-1", "image-1", "uncertain")];

    const summary = deriveImageProcessingSummary("image-1", regions, []);

    expect(summary.reviewRegionCount).toBe(1);
    expect(summary.unmatchedRegionCount).toBe(0);
  });
});

describe("deriveBatchProcessingStatus", () => {
  it("represents an all-selected batch as ready", () => {
    const images = [
      createBatchImage("image-1", { kind: "selected" }),
      createBatchImage("image-2", { kind: "selected" }),
    ];

    expect(deriveBatchProcessingStatus(images)).toEqual({ kind: "ready" });
  });

  it("reports progress while at least one image is still processing", () => {
    const images = [
      createBatchImage("image-1", { kind: "success" }),
      createBatchImage("image-2", { kind: "processing" }),
      createBatchImage("image-3", { kind: "queued" }),
    ];

    expect(deriveBatchProcessingStatus(images)).toEqual({
      kind: "processing",
      processedImageCount: 1,
      totalImageCount: 3,
    });
  });

  it("preserves mixed success, review, and failure as partial success", () => {
    const images = [
      createBatchImage("image-1", { kind: "success" }),
      createBatchImage("image-2", { kind: "needs-review", reviewRegionCount: 2 }),
      createBatchImage("image-3", {
        kind: "failed",
        error: { code: "unreadable-image", message: "The image was unreadable.", canRetry: true },
      }),
    ];

    expect(deriveBatchProcessingStatus(images)).toEqual({
      kind: "partial-success",
      successfulImageCount: 2,
      needsReviewImageCount: 1,
      failedImageCount: 1,
    });
  });

  it("reports a retryable batch failure when every image fails", () => {
    const images = [
      createBatchImage("image-1", {
        kind: "failed",
        error: { code: "timeout", message: "Processing timed out.", canRetry: true },
      }),
      createBatchImage("image-2", {
        kind: "failed",
        error: { code: "invalid-image", message: "The image was invalid.", canRetry: false },
      }),
    ];

    expect(deriveBatchProcessingStatus(images)).toEqual({
      kind: "failed",
      error: {
        code: "batch-processing-failed",
        message: "Every image in the batch failed to process.",
        canRetry: true,
      },
    });
  });
});

describe("groupOccurrencesByVocabulary", () => {
  it("keeps every source image and region when duplicate vocabulary is grouped", () => {
    const groupedOccurrences = groupOccurrencesByVocabulary(occurrences);

    expect(groupedOccurrences.get("vocabulary-experience")).toEqual(occurrences);
    expect(groupedOccurrences.get("vocabulary-experience")?.map(({ imageId }) => imageId)).toEqual([
      "image-1",
      "image-2",
    ]);
    expect(groupedOccurrences.get("vocabulary-experience")?.[1].highlightedRegionIds).toEqual([
      "region-3",
      "region-4",
    ]);
  });
});