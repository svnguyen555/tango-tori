/** Defines the core data types and states used throughout the image processing workflow. */

export type ProcessingBatchId = string;
export type BatchImageId = string;
export type HighlightedRegionId = string;
export type VocabularyId = string;
export type OccurrenceId = string;

export type BoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ProcessingError = {
  code: string;
  message: string;
  canRetry: boolean;
};

export type BatchProcessingStatus =
  | { kind: "empty" }
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "queued" }
  | { kind: "processing"; processedImageCount: number; totalImageCount: number }
  | {
      kind: "partial-success";
      successfulImageCount: number;
      needsReviewImageCount: number;
      failedImageCount: number;
    }
  | { kind: "completed" }
  | { kind: "failed"; error: ProcessingError };

export type ImageProcessingStatus =
  | { kind: "selected" }
  | { kind: "queued" }
  | { kind: "processing" }
  | { kind: "success" }
  | { kind: "needs-review"; reviewRegionCount: number }
  | { kind: "failed"; error: ProcessingError }
  | { kind: "retrying"; attempt: number };

export type RegionExtractionStatus =
  | { kind: "detected" }
  | { kind: "matched"; ocrText: string; confidence: number }
  | {
      kind: "uncertain";
      ocrText: string | null;
      confidence: number | null;
      reason: string;
    }
  | { kind: "unmatched"; reason: string };

export type RegionReviewStatus =
  | { kind: "not-required" }
  | { kind: "pending" }
  | { kind: "reviewed"; reviewedAt: string }
  | { kind: "dismissed"; dismissedAt: string; reason: string };

export type ProcessingBatch = {
  id: ProcessingBatchId;
  createdAt: string;
  label: string | null;
  imageIds: BatchImageId[];
  status: BatchProcessingStatus;
};

export type BatchImage = {
  id: BatchImageId;
  batchId: ProcessingBatchId;
  fileName: string;
  order: number;
  status: ImageProcessingStatus;
};

export type HighlightedRegion = {
  id: HighlightedRegionId;
  imageId: BatchImageId;
  boundingBox: BoundingBox;
  detectedColor: string | null;
  extractionStatus: RegionExtractionStatus;
  reviewStatus: RegionReviewStatus;
};

export type VocabularyEnrichmentStatus =
  | { kind: "not-requested" }
  | { kind: "pending" }
  | { kind: "enriched" }
  | { kind: "needs-review"; reason: string }
  | { kind: "failed"; error: ProcessingError };

export type Vocabulary = {
  id: VocabularyId;
  expression: string;
  normalizedForm: string;
  reading: string | null;
  definition: string | null;
  firstSeenAt: string;
  enrichmentStatus: VocabularyEnrichmentStatus;
};

type OccurrenceSource = {
  imageId: BatchImageId;
  originalOcrText: string | null;
  correctedExpression: string | null;
  sentenceContext: string | null;
  confidence: number | null;
};

export type ExtractedOccurrence = OccurrenceSource & {
  id: OccurrenceId;
  vocabularyId: VocabularyId;
  sourceKind: "extracted";
  highlightedRegionIds: [HighlightedRegionId, ...HighlightedRegionId[]];
};

export type ManualOccurrence = OccurrenceSource & {
  id: OccurrenceId;
  vocabularyId: VocabularyId;
  sourceKind: "manual";
  highlightedRegionIds: [];
};

export type Occurrence = ExtractedOccurrence | ManualOccurrence;

export type HighlightedRegionResponse = {
  id: HighlightedRegionId;
  imageId: BatchImageId;
  boundingBox: BoundingBox;
  detectedColor: string | null;
  ocrText: string | null;
  confidence: number | null;
  matchStatus: "matched" | "uncertain" | "unmatched";
  uncertaintyReason: string | null;
};

export type ImageExtractionResponse = {
  imageId: BatchImageId;
  regions: HighlightedRegionResponse[];
  errors: ProcessingError[];
};

export type EditableHighlightedRegion = {
  id: HighlightedRegionId;
  imageId: BatchImageId;
  originalOcrText: string | null;
  editedText: string;
  reviewStatus: "unreviewed" | "reviewed" | "dismissed";
};