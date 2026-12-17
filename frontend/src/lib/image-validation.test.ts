import { describe, expect, it } from "vitest";

import {
  MAX_BATCH_IMAGES,
  MAX_IMAGE_SIZE_BYTES,
  validateImageSelection,
} from "./image-validation";

function createFile(name: string, type: string, size = 1024): File {
  const file = new File(["image"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("validateImageSelection", () => {
  it("accepts supported image formats within the configured size limit", () => {
    const files = [
      createFile("page-one.jpg", "image/jpeg"),
      createFile("page-two.heic", "image/heic"),
    ];

    const selection = validateImageSelection(files, 0);

    expect(selection.acceptedFiles).toEqual(files);
    expect(selection.errors).toEqual([]);
  });

  it("uses a supported filename extension when a mobile browser omits the MIME type", () => {
    const file = createFile("page-one.HEIF", "");

    const selection = validateImageSelection([file], 0);

    expect(selection.acceptedFiles).toEqual([file]);
    expect(selection.errors).toEqual([]);
  });

  it("rejects unsupported files and oversized images with useful messages", () => {
    const textFile = createFile("notes.txt", "text/plain");
    const oversizedImage = createFile(
      "large-page.png",
      "image/png",
      MAX_IMAGE_SIZE_BYTES + 1,
    );

    const selection = validateImageSelection([textFile, oversizedImage], 0);

    expect(selection.acceptedFiles).toEqual([]);
    expect(selection.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "unsupported-type", fileName: "notes.txt" }),
        expect.objectContaining({ code: "file-too-large", fileName: "large-page.png" }),
      ]),
    );
  });

  it("accepts only the remaining number of images in the batch", () => {
    const files = [
      createFile("page-nine.jpg", "image/jpeg"),
      createFile("page-ten.jpg", "image/jpeg"),
      createFile("page-eleven.jpg", "image/jpeg"),
    ];

    const selection = validateImageSelection(files, MAX_BATCH_IMAGES - 2);

    expect(selection.acceptedFiles).toEqual(files.slice(0, 2));
    expect(selection.errors).toEqual([
      expect.objectContaining({ code: "batch-limit", fileName: "page-eleven.jpg" }),
    ]);
  });
});