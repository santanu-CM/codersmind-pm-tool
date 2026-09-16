import { useEffect, useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { OrgMember } from "../board/api";
import type { TaskAttachment, TaskComment } from "./api";
import {
  ALLOWED_ATTACHMENT_TYPES,
  clipboardImageFiles,
  declaredContentType,
  formatInstant,
  isImageAttachmentType,
  MAX_ATTACHMENT_BYTES,
} from "./files";
import { canMutateComment } from "./permissions";

type DraftChip = {
  localId: string;
  file: File;
  previewUrl: string;
  attachment?: TaskAttachment;
  error?: string;
};

function CommentFileChip({
  name,
  contentType,
  previewUrl,
  pending,
  onRemove,
  onOpen,
}: {
  name: string;
  contentType: string;
  previewUrl?: string | null;
  pending?: boolean;
  onRemove?: () => void;
  onOpen?: () => void;
}) {
  const image = isImageAttachmentType(contentType);
  return (
    <li className="flex items-center gap-2 border border-neutral-200 bg-white px-1.5 py-1">
      {image && previewUrl ? (
        <button type="button" className="shrink-0" onClick={onOpen} disabled={!onOpen}>
          <img src={previewUrl} alt={name} className="h-10 w-10 object-cover" />
        </button>
      ) : (
        <span className="truncate text-caption text-neutral-700">{name}</span>
      )}
      {image && previewUrl ? <span className="min-w-0 truncate text-caption text-neutral-700">{name}</span> : null}
      {pending ? <span className="text-caption text-neutral-500">…</span> : null}
      {onRemove ? (
        <button type="button" className="ml-auto shrink-0 text-neutral-500 hover:text-neutral-900" onClick={onRemove}>
          <X size={14} strokeWidth={2} />
        </button>
      ) : onOpen && !image ? (
        <button type="button" className="ml-auto shrink-0 text-caption font-medium text-brand-500" onClick={onOpen}>
          {name}
        </button>
      ) : null}
    </li>
  );
}

function PostedAttachmentChip({
  attachment,
  getPreviewUrl,
  onOpen,
}: {
  attachment: TaskAttachment;
  getPreviewUrl: (attachment: TaskAttachment) => Promise<string>;
  onOpen: (attachment: TaskAttachment) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isImageAttachmentType(attachment.contentType)) {
      return;
    }
    let cancelled = false;
    void getPreviewUrl(attachment).then((next) => {
      if (!cancelled) {
        setUrl(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [attachment, getPreviewUrl]);

  return (
    <CommentFileChip
      name={attachment.originalFilename}
      contentType={attachment.contentType}
      previewUrl={url}
      onOpen={() => onOpen(attachment)}
    />
  );
}

export function CommentsSection({
  comments,
  members,
  userId,
  role,
  timeZone,
  canWrite,
  pending,
  error,
  onCreate,
  onPatch,
  onDelete,
  onUploadFile,
  onPreviewUrl,
  onOpenAttachment,
}: {
  comments: TaskComment[];
  members: OrgMember[];
  userId: string;
  role: string | undefined;
  timeZone: string;
  canWrite: boolean;
  pending: boolean;
  error?: string;
  onCreate: (body: string, attachmentIds: string[]) => Promise<void>;
  onPatch: (commentId: string, body: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<TaskAttachment>;
  onPreviewUrl: (attachment: TaskAttachment) => Promise<string>;
  onOpenAttachment: (attachment: TaskAttachment) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [chips, setChips] = useState<DraftChip[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameById = new Map(members.map((member) => [member.userId, member.name]));
  const uploading = chips.some((chip) => !chip.attachment && !chip.error);
  const readyIds = chips.flatMap((chip) => (chip.attachment ? [chip.attachment.id] : []));
  const canPost = draft.trim().length > 0 || readyIds.length > 0;

  const removeChip = (localId: string) => {
    setChips((current) => {
      const row = current.find((chip) => chip.localId === localId);
      if (row) {
        URL.revokeObjectURL(row.previewUrl);
      }
      return current.filter((chip) => chip.localId !== localId);
    });
  };

  const queueFiles = (files: File[]) => {
    if (!canWrite || files.length === 0) {
      return;
    }
    for (const file of files) {
      const contentType = declaredContentType(file);
      if (!contentType) {
        setAttachError(t("errors.fileType"));
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setAttachError(t("errors.fileTooLarge"));
        continue;
      }
      const localId = `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(16).slice(2)}`;
      const previewUrl = URL.createObjectURL(file);
      setAttachError(null);
      setChips((current) => [...current, { localId, file, previewUrl }]);
      void onUploadFile(file)
        .then((attachment) => {
          setChips((current) =>
            current.map((chip) => (chip.localId === localId ? { ...chip, attachment } : chip)),
          );
        })
        .catch(() => {
          setChips((current) =>
            current.map((chip) =>
              chip.localId === localId ? { ...chip, error: t("errors.uploadFailed") } : chip,
            ),
          );
        });
    }
  };

  return (
    <section className="-mx-4 border-t-2 border-brand-500 bg-white px-4 py-4">
      <h3 className="text-subtitle font-semibold text-neutral-900">{t("commentsTitle")}</h3>
      {comments.length === 0 ? (
        <p className="mt-2 text-caption text-neutral-500">{t("commentsEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-3 bg-neutral-50 px-2 py-2">
          {comments.map((comment) => {
            const canMutate = canMutateComment(role, userId, comment.authorId);
            const editing = editingId === comment.id;
            const attachments = comment.attachments ?? [];
            return (
              <li key={comment.id} className="border border-neutral-200 bg-white px-2 py-2">
                <p className="text-caption text-neutral-500">
                  {nameById.get(comment.authorId) ?? t("byUser", { name: comment.authorId.slice(0, 8) })}
                  {" · "}
                  {formatInstant(comment.createdAt, timeZone)}
                </p>
                {editing ? (
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const next = editBody.trim();
                      if (!next || pending) {
                        return;
                      }
                      void onPatch(comment.id, next).then(() => setEditingId(null));
                    }}
                  >
                    <textarea
                      value={editBody}
                      onChange={(event) => setEditBody(event.target.value)}
                      rows={3}
                      className="field w-full"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={pending || !editBody.trim()}
                        className="btn-primary px-2.5 py-1 text-caption"
                      >
                        {t("commentSave")}
                      </button>
                      <button
                        type="button"
                        className="btn-quiet px-2.5 py-1 text-caption"
                        onClick={() => setEditingId(null)}
                      >
                        {t("commentCancel")}
                      </button>
                    </div>
                  </form>
                ) : comment.body.trim() ? (
                  <p className="mt-1 whitespace-pre-wrap text-body text-neutral-900">{comment.body}</p>
                ) : null}
                {attachments.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {attachments.map((attachment) => (
                      <PostedAttachmentChip
                        key={attachment.id}
                        attachment={attachment}
                        getPreviewUrl={onPreviewUrl}
                        onOpen={(row) => {
                          void onOpenAttachment(row);
                        }}
                      />
                    ))}
                  </ul>
                ) : null}
                {canMutate && !editing ? (
                  <div className="mt-2 flex gap-3">
                    <button
                      type="button"
                      className="text-caption font-medium text-brand-500"
                      onClick={() => {
                        setEditingId(comment.id);
                        setEditBody(comment.body);
                      }}
                    >
                      {t("commentEdit")}
                    </button>
                    <button
                      type="button"
                      className="text-caption font-medium text-danger"
                      onClick={() => {
                        void onDelete(comment.id);
                      }}
                    >
                      {t("commentDelete")}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canWrite ? (
        <form
          className="mt-3 space-y-2 border border-neutral-200 bg-white p-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canPost || pending || uploading) {
              return;
            }
            void onCreate(draft.trim(), readyIds).then(() => {
              setDraft("");
              setChips((current) => {
                for (const chip of current) {
                  URL.revokeObjectURL(chip.previewUrl);
                }
                return [];
              });
            });
          }}
        >
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onPaste={(event) => {
              const files = clipboardImageFiles(event.clipboardData);
              if (files.length === 0) {
                return;
              }
              event.preventDefault();
              queueFiles(files);
            }}
            rows={3}
            placeholder={t("commentPlaceholder")}
            className="field w-full"
          />
          {chips.length > 0 ? (
            <ul className="space-y-1">
              {chips.map((chip) => (
                <CommentFileChip
                  key={chip.localId}
                  name={chip.file.name}
                  contentType={declaredContentType(chip.file) ?? chip.file.type}
                  previewUrl={chip.previewUrl}
                  pending={!chip.attachment && !chip.error}
                  onRemove={() => removeChip(chip.localId)}
                />
              ))}
            </ul>
          ) : null}
          {chips.some((chip) => chip.error) ? (
            <p className="text-caption text-danger" role="alert">
              {chips.find((chip) => chip.error)?.error}
            </p>
          ) : null}
          {attachError || error ? (
            <p className="text-caption text-danger" role="alert">
              {attachError ?? error}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={ALLOWED_ATTACHMENT_TYPES.join(",")}
              className="sr-only"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                queueFiles(files);
              }}
            />
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center text-neutral-700 hover:text-brand-500"
              aria-label={t("commentAttach")}
              title={t("commentAttach")}
              disabled={pending}
              onClick={() => fileRef.current?.click()}
            >
              <Paperclip size={16} strokeWidth={2} />
            </button>
            <button
              type="submit"
              disabled={pending || uploading || !canPost}
              className="btn-primary px-2.5 py-1 text-caption"
            >
              {t("commentPost")}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
