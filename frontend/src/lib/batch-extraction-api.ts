/** Sends page images for sequential extraction and preserves source-specific batch results. */

import type { SelectedBatchImage } from "@/features/batch-capture/batch-capture.types";

export type BatchExtractionError = {
  code: string;
  message: string;
};

export type HighlightMatch = {
  status: "matched" | "uncertain" | "unmatched";
  candidate_text: string | null;
  reading_text: string | null;
  confidence: number | null;
  used_fallback_ocr: boolean;
  review_reasons: string[];
  alternatives?: Array<{
    text: string;
    confidence: number;
    source: "main-text" | "possible-reading" | "unknown";
  }>;
  sentence_context?: {
    text: string | null;
    status: "high-confidence" | "needs-review" | "possibly-incomplete" | "not-found";
    review_reasons: string[];
  };
};

export type ImageExtraction = {
  detected_region_count: number;
  matched_region_count: number;
  uncertain_region_count: number;
  unmatched_region_count: number;
  region_matches: HighlightMatch[];
  warnings: string[];
};

export type BatchExtractionImageResult =
  | {
      image_id: string;
      file_name: string;
      order: number;
      status: "completed" | "needs-review";
      extraction: ImageExtraction;
    }
  | {
      image_id: string;
      file_name: string;
      order: number;
      status: "failed";
      error: BatchExtractionError;
    };

export type BatchExtractionResponse = {
  summary: {
    image_count: number;
    completed_image_count: number;
    needs_review_image_count: number;
    failed_image_count: number;
    detected_region_count: number;
    extracted_word_count: number;
    uncertain_region_count: number;
    unmatched_region_count: number;
  };
  images: BatchExtractionImageResult[];
};

export type ExtractionProgressStatus =
  | "queued"
  | "processing"
  | "completed"
  | "needs-review"
  | "failed";

export type BatchExtractionProgress = {
  completedImageCount: number;
  totalImageCount: number;
  images: Array<{
    imageId: string;
    fileName: string;
    order: number;
    status: ExtractionProgressStatus;
  }>;
};

type ApiErrorResponse = {
  error?: {
    code?: unknown;
    message?: unknown;
  };
};

type SingleImageExtractionResponse = ImageExtraction & {
  file_name: string;
};

function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return typeof value === "object" && value !== null && "error" in value;
}

function processingError(error: unknown): BatchExtractionError {
  return {
    code: "image-processing-failed",
    message:
      error instanceof Error
        ? error.message
        : "This page could not be processed. You can retry it later.",
  };
}

export function summarizeBatchExtractionResults(
  images: BatchExtractionImageResult[],
): BatchExtractionResponse["summary"] {
  const successfulImages = images.filter(
    (image): image is Extract<BatchExtractionImageResult, { extraction: ImageExtraction }> =>
      image.status !== "failed",
  );
  return {
    image_count: images.length,
    completed_image_count: successfulImages.filter((image) => image.status === "completed").length,
    needs_review_image_count: successfulImages.filter((image) => image.status === "needs-review").length,
    failed_image_count: images.length - successfulImages.length,
    detected_region_count: successfulImages.reduce(
      (count, image) => count + image.extraction.detected_region_count,
      0,
    ),
    extracted_word_count: successfulImages.reduce(
      (count, image) =>
        count +
        image.extraction.region_matches.filter((regionMatch) => regionMatch.candidate_text !== null)
          .length,
      0,
    ),
    uncertain_region_count: successfulImages.reduce(
      (count, image) => count + image.extraction.uncertain_region_count,
      0,
    ),
    unmatched_region_count: successfulImages.reduce(
      (count, image) => count + image.extraction.unmatched_region_count,
      0,
    ),
  };
}

async function extractOneImage(batchImage: SelectedBatchImage): Promise<SingleImageExtractionResponse> {
  const formData = new FormData();
  formData.append("image", batchImage.file);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/images/text-extraction`, {
      body: formData,
      method: "POST",
    });
  } catch {
    throw new Error("Tango Tori could not reach the local processing service.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorResponse(body) && typeof body.error?.message === "string") {
      throw new Error(body.error.message);
    }
    throw new Error("This page could not be processed. You can retry it later.");
  }

  return body as SingleImageExtractionResponse;
}

export async function extractBatchImage(
  batchImage: SelectedBatchImage,
  order: number,
): Promise<BatchExtractionImageResult> {
  try {
    const extraction = await extractOneImage(batchImage);
    const status =
      extraction.uncertain_region_count > 0 || extraction.unmatched_region_count > 0
        ? "needs-review"
        : "completed";
    return {
      image_id: batchImage.id,
      file_name: extraction.file_name,
      order,
      status,
      extraction,
    };
  } catch (error) {
    return {
      image_id: batchImage.id,
      file_name: batchImage.file.name,
      order,
      status: "failed",
      error: processingError(error),
    };
  }
}

function progressFor(
  batchImages: SelectedBatchImage[],
  statuses: ExtractionProgressStatus[],
): BatchExtractionProgress {
  return {
    completedImageCount: statuses.filter((status) => status !== "queued" && status !== "processing")
      .length,
    totalImageCount: batchImages.length,
    images: batchImages.map((batchImage, index) => ({
      imageId: batchImage.id,
      fileName: batchImage.file.name,
      order: index + 1,
      status: statuses[index],
    })),
  };
}

export async function extractBatchImagesSequentially(
  batchImages: SelectedBatchImage[],
  onProgress: (progress: BatchExtractionProgress) => void,
): Promise<BatchExtractionResponse> {
  const statuses: ExtractionProgressStatus[] = batchImages.map(() => "queued");
  const imageResults: BatchExtractionImageResult[] = [];
  onProgress(progressFor(batchImages, statuses));

  for (const [index, batchImage] of batchImages.entries()) {
    statuses[index] = "processing";
    onProgress(progressFor(batchImages, statuses));

    const imageResult = await extractBatchImage(batchImage, index + 1);
    statuses[index] = imageResult.status;
    imageResults.push(imageResult);
    onProgress(progressFor(batchImages, statuses));
  }

  return { summary: summarizeBatchExtractionResults(imageResults), images: imageResults };
}