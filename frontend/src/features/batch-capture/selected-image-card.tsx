import Image from "next/image";
import type { ReactNode } from "react";

import type { SelectedBatchImage } from "./batch-capture.types";

type SelectedImageCardProps = {
  batchImage: SelectedBatchImage;
  index: number;
  imageCount: number;
  isLocked: boolean;
  onMoveDown: (imageId: string) => void;
  onMoveUp: (imageId: string) => void;
  onPreviewError: (imageId: string) => void;
  onRemove: (imageId: string) => void;
};

function formatFileSize(fileSizeBytes: number): string {
  const fileSizeMebibytes = fileSizeBytes / (1024 * 1024);
  return `${fileSizeMebibytes.toFixed(fileSizeMebibytes >= 10 ? 0 : 1)} MiB`;
}

type IconButtonProps = {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

function IconButton({ label, disabled = false, onClick, children }: IconButtonProps) {
  return (
    <button
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-white text-[var(--ink)] transition hover:border-[var(--line-strong)] hover:bg-[var(--paper)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)] disabled:cursor-not-allowed disabled:opacity-35"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

export function SelectedImageCard({
  batchImage,
  index,
  imageCount,
  isLocked,
  onMoveDown,
  onMoveUp,
  onPreviewError,
  onRemove,
}: SelectedImageCardProps) {
  const position = index + 1;

  return (
    <li className="overflow-hidden rounded-[1.5rem] border border-[var(--line)] bg-white/75 shadow-[0_14px_38px_rgba(40,51,45,0.07)]">
      <div className="grid gap-4 p-4 sm:grid-cols-[9rem_1fr] sm:items-center">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[var(--sage-soft)]">
          {batchImage.previewStatus === "ready" ? (
            <Image
              alt={`Preview of ${batchImage.file.name}`}
              className="object-cover"
              fill
              onError={() => onPreviewError(batchImage.id)}
              sizes="(max-width: 639px) calc(100vw - 72px), 144px"
              src={batchImage.previewUrl}
              unoptimized
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center text-sm leading-5 text-[var(--sage-dark)]">
              <svg aria-hidden="true" className="mb-2 size-7" viewBox="0 0 24 24" fill="none">
                <path
                  d="m5 17 4-4 3 3 2-2 5 5M7.5 8.5h.01M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
              </svg>
              Preview unavailable. The file remains selected.
            </div>
          )}
          <span className="absolute left-2 top-2 rounded-full bg-[var(--ink)]/90 px-2.5 py-1 text-xs font-bold text-white">
            {position}
          </span>
        </div>

        <div className="min-w-0">
          <p className="truncate font-bold text-[var(--ink)]" title={batchImage.file.name}>
            {batchImage.file.name}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Image {position} of {imageCount} · {formatFileSize(batchImage.file.size)}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <IconButton
              disabled={isLocked || index === 0}
              label={`Move ${batchImage.file.name} up`}
              onClick={() => onMoveUp(batchImage.id)}
            >
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none">
                <path
                  d="m7 14 5-5 5 5"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
              </svg>
            </IconButton>
            <IconButton
              disabled={isLocked || index === imageCount - 1}
              label={`Move ${batchImage.file.name} down`}
              onClick={() => onMoveDown(batchImage.id)}
            >
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none">
                <path
                  d="m7 10 5 5 5-5"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
              </svg>
            </IconButton>
            <button
              className="min-h-11 rounded-xl border border-[var(--error-line)] bg-[var(--error-soft)] px-4 py-2 text-sm font-bold text-[var(--error)] transition hover:bg-[var(--error-soft-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
              disabled={isLocked}
              onClick={() => onRemove(batchImage.id)}
              type="button"
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}