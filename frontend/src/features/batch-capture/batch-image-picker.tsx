import { IMAGE_INPUT_ACCEPT, MAX_BATCH_IMAGES } from "@/lib/image-validation";

type BatchImagePickerProps = {
  hasImages: boolean;
  isBatchFull: boolean;
  isLocked: boolean;
  onSelectFiles: (files: File[]) => void;
};

export function BatchImagePicker({
  hasImages,
  isBatchFull,
  isLocked,
  onSelectFiles,
}: BatchImagePickerProps) {
  return (
    <div className="rounded-[1.75rem] border border-dashed border-[var(--line-strong)] bg-white/55 p-5 text-center sm:p-7">
      <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-dark)]">
        <svg aria-hidden="true" className="size-6" viewBox="0 0 24 24" fill="none">
          <path
            d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1-1.5h5L16 5h1.5A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9Z"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      </div>
      <h2 className="mt-4 text-xl font-bold tracking-[-0.025em] text-[var(--ink)]">
        {hasImages ? "Add more page photos" : "Choose your page photos"}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
        Select saved photos of physically highlighted Japanese pages. Your images stay
        in this browser until you explicitly start extraction.
      </p>

      <label
        className={`mx-auto mt-5 flex min-h-12 w-full max-w-xs items-center justify-center rounded-2xl px-5 py-3 font-bold transition focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent-dark)] ${
          isBatchFull || isLocked
            ? "cursor-not-allowed bg-stone-200 text-stone-500"
            : "cursor-pointer bg-[var(--ink)] text-white shadow-[0_12px_24px_rgba(40,51,45,0.16)] hover:bg-[var(--ink-soft)]"
        }`}
      >
        <span>
          {isLocked
            ? "Extraction in progress"
            : isBatchFull
              ? `Batch full (${MAX_BATCH_IMAGES})`
              : "Select photos"}
        </span>
        <input
          accept={IMAGE_INPUT_ACCEPT}
          className="sr-only"
          disabled={isBatchFull || isLocked}
          multiple
          onChange={(event) => {
            onSelectFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }}
          type="file"
        />
      </label>
      <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
        JPEG, PNG, WebP, HEIC, or HEIF · up to 15 MiB each · {MAX_BATCH_IMAGES} images
        per batch
      </p>
    </div>
  );
}