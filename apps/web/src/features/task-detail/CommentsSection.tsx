import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { OrgMember } from "../board/api";
import { formatInstant } from "./files";
import type { TaskComment } from "./api";
import { canMutateComment } from "./permissions";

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
}: {
  comments: TaskComment[];
  members: OrgMember[];
  userId: string;
  role: string | undefined;
  timeZone: string;
  canWrite: boolean;
  pending: boolean;
  error?: string;
  onCreate: (body: string) => Promise<void>;
  onPatch: (commentId: string, body: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const nameById = new Map(members.map((member) => [member.userId, member.name]));

  return (
    <section>
      <h3 className="text-label font-medium text-neutral-900">{t("commentsTitle")}</h3>
      {comments.length === 0 ? (
        <p className="mt-2 text-caption text-neutral-500">{t("commentsEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {comments.map((comment) => {
            const canMutate = canMutateComment(role, userId, comment.authorId);
            const editing = editingId === comment.id;
            return (
              <li key={comment.id} className="border border-neutral-200 px-2 py-2">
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
                      className="w-full border border-neutral-200 px-2 py-1.5 text-body outline-none focus:border-brand-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={pending || !editBody.trim()}
                        className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
                      >
                        {t("commentSave")}
                      </button>
                      <button
                        type="button"
                        className="px-2.5 py-1 text-caption text-neutral-700"
                        onClick={() => setEditingId(null)}
                      >
                        {t("commentCancel")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap text-body text-neutral-900">{comment.body}</p>
                )}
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
          className="mt-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const next = draft.trim();
            if (!next || pending) {
              return;
            }
            void onCreate(next).then(() => setDraft(""));
          }}
        >
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={3}
            placeholder={t("commentPlaceholder")}
            className="w-full border border-neutral-200 px-2 py-1.5 text-body outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-50"
          />
          {error ? (
            <p className="text-caption text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={pending || !draft.trim()}
            className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
          >
            {t("commentPost")}
          </button>
        </form>
      ) : null}
    </section>
  );
}
