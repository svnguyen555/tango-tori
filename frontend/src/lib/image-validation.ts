import type { ImageValidationError } from "@/features/batch-capture/batch-capture.types";

export const MAX_BATCH_IMAGES = 10;
export const MAX_IMAGE_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGE_SIZE_MEBIBYTES = 15;

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  ".heic",
  ".heif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp",
]);

export const IMAGE_INPUT_ACCEPT = [
  ...SUPPORTED_IMAGE_MIME_TYPES,
  ...SUPPORTED_IMAGE_EXTENSIONS,
].join(",");

type ValidatedImageSelection = {
  acceptedFiles: File[];
  errors: ImageValidationError[];
};

function getLowercaseExtension(fileName: string): string {
  const extensionStart = fileName.lastIndexOf(".");
  return extensionStart === -1 ? "" : fileName.slice(extensionStart).toLowerCase();
}

function isSupportedImage(file: File): boolean {
  return (
    SUPPORTED_IMAGE_MIME_TYPES.has(file.type.toLowerCase()) ||
    SUPPORTED_IMAGE_EXTENSIONS.has(getLowercaseExtension(file.name))
  );
}

function createErrorId(
  file: File,
  code: ImageValidationError["code"],
  selectionIndex: number,
): string {
  return `${file.name}-${file.size}-${file.lastModified}-${code}-${selectionIndex}`;
}

export function validateImageSelection(
  files: File[],
  currentImageCount: number,
): ValidatedImageSelection {
  const acceptedFiles: File[] = [];
  const errors: ImageValidationError[] = [];

  for (const [selectionIndex, file] of files.entries()) {
    if (!isSupportedImage(file)) {
      errors.push({
        id: createErrorId(file, "unsupported-type", selectionIndex),
        code: "unsupported-type",
        fileName: file.name,
        message: `${file.name} is not a supported image. Choose a JPEG, PNG, WebP, HEIC, or HEIF file.`,
      });
      continue;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      errors.push({
        id: createErrorId(file, "file-too-large", selectionIndex),
        code: "file-too-large",
        fileName: file.name,
        message: `${file.name} is larger than ${MAX_IMAGE_SIZE_MEBIBYTES} MiB. Choose a smaller image.`,
      });
      continue;
    }

    if (currentImageCount + acceptedFiles.length >= MAX_BATCH_IMAGES) {
      errors.push({
        id: createErrorId(file, "batch-limit", selectionIndex),
        code: "batch-limit",
        fileName: file.name,
        message: `${file.name} was not added because a batch can contain up to ${MAX_BATCH_IMAGES} images.`,
      });
      continue;
    }

    acceptedFiles.push(file);
  }

  return { acceptedFiles, errors };
}