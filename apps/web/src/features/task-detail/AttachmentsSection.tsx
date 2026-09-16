import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { TaskAttachment } from "./api";
import { ALLOWED_ATTACHMENT_TYPES } from "./files";

export function AttachmentsSection({
  attachments,
  canWrite,
  pending,
  error,
  onUpload,
  onDownload,
}: {
  attachments: TaskAttachment[];
  canWrite: boolean;
  pending: boolean;
  error?: string;
  onUpload: (file: File) => Promise<void>;
  onDownload: (attachment: TaskAttachment) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section>
      <h3 className="text-label font-medium text-neutral-900">{t("attachmentsTitle")}</h3>
      {attachments.length === 0 ? (
        <p className="mt-2 text-caption text-neutral-500">{t("attachmentsEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="flex items-center justify-between gap-2 border border-neutral-200 px-2 py-1.5">
              <span className="min-w-0 truncate text-body text-neutral-900">{attachment.originalFilename}</span>
              <button
                type="button"
                className="shrink-0 text-caption font-medium text-brand-500 hover:text-brand-600"
                onClick={() => {
                  void onDownload(attachment);
                }}
              >
                {t("attachmentDownload")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <div className="mt-2">
          <input
            ref={inputRef}
            type="file"
            accept={ALLOWED_ATTACHMENT_TYPES.join(",")}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) {
                return;
              }
              void onUpload(file);
            }}
          />
          <button
            type="button"
            disabled={pending}
            className="text-caption font-medium text-brand-500 hover:text-brand-600 disabled:text-brand-400"
            onClick={() => inputRef.current?.click()}
          >
            {t("attachmentUpload")}
          </button>
          {error ? (
            <p className="mt-1 text-caption text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
