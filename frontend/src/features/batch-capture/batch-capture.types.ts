export type BatchImagePreviewStatus = "ready" | "unavailable";

export type SelectedBatchImage = {
  id: string;
  file: File;
  previewUrl: string;
  previewStatus: BatchImagePreviewStatus;
};

export type ImageValidationErrorCode =
  | "unsupported-type"
  | "file-too-large"
  | "batch-limit";

export type ImageValidationError = {
  id: string;
  code: ImageValidationErrorCode;
  fileName: string;
  message: string;
};