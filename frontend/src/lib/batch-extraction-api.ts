/** Sends selected page photos to the batch extraction API and validates its response shape. */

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

type ApiErrorResponse = {
  error?: {
    code?: unknown;
    message?: unknown;
  };
};

function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return typeof value === "object" && value !== null && "error" in value;
}

export async function extractBatchImages(
  batchImages: SelectedBatchImage[],
): Promise<BatchExtractionResponse> {
  const formData = new FormData();
  for (const batchImage of batchImages) {
    formData.append("images", batchImage.file);
    formData.append("image_ids", batchImage.id);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/batches/text-extractions`, {
      body: formData,
      method: "POST",
    });
  } catch {
    throw new Error("Tango Tori could not reach the local processing service.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorResponse(body)) {
      const code = body.error?.code;
      const message = body.error?.message;
      if (typeof code === "string" && typeof message === "string") {
        throw new Error(message);
      }
    }
    throw new Error("Tango Tori could not start this batch. Please try again.");
  }

  return body as BatchExtractionResponse;
}