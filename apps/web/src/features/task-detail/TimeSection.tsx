import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OrgMember } from "../board/api";
import type { TimeEntry } from "./api";
import { formatDuration, formatInstant } from "./files";

export function TimeSection({
  entries,
  members,
  timeZone,
  canWrite,
  runningOnThis,
  runningElsewhereTitle,
  elapsedSeconds,
  pending,
  error,
  onStart,
  onStop,
  onStopOther,
  onManual,
}: {
  entries: TimeEntry[];
  members: OrgMember[];
  timeZone: string;
  canWrite: boolean;
  runningOnThis: boolean;
  runningElsewhereTitle: string | null;
  elapsedSeconds: number;
  pending: boolean;
  error?: string;
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
  onStopOther: () => Promise<void>;
  onManual: (startedAt: string, endedAt: string, billable: boolean) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const nameById = new Map(members.map((member) => [member.userId, member.name]));
  const [startedAt, setStartedAt] = useState("");
  const [endedAt, setEndedAt] = useState("");
  const [billable, setBillable] = useState(true);

  return (
    <section>
      <h3 className="text-label font-medium text-neutral-900">{t("timeTitle")}</h3>
      {canWrite ? (
        <div className="mt-2 space-y-2">
          {runningOnThis ? (
            <div className="flex items-center justify-between gap-2 border border-neutral-200 px-2 py-2">
              <p className="text-body text-neutral-900">
                {t("timerRunningHere")} · {formatDuration(elapsedSeconds)}
              </p>
              <button
                type="button"
                disabled={pending}
                className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
                onClick={() => {
                  void onStop();
                }}
              >
                {t("timerStop")}
              </button>
            </div>
          ) : runningElsewhereTitle !== null ? (
            <div className="space-y-2 border border-neutral-200 px-2 py-2">
              <p className="text-body text-neutral-700">
                {runningElsewhereTitle
                  ? t("timerRunningElsewhere", { title: runningElsewhereTitle })
                  : t("timerRunningElsewhereUnknown")}
              </p>
              <button
                type="button"
                disabled={pending}
                className="text-caption font-medium text-brand-500 hover:text-brand-600"
                onClick={() => {
                  void onStopOther();
                }}
              >
                {t("timerStopOther")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={pending}
              className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
              onClick={() => {
                void onStart();
              }}
            >
              {t("timerStart")}
            </button>
          )}
          <form
            className="space-y-2 border border-neutral-200 px-2 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!startedAt || !endedAt || pending) {
                return;
              }
              void onManual(new Date(startedAt).toISOString(), new Date(endedAt).toISOString(), billable).then(
                () => {
                  setStartedAt("");
                  setEndedAt("");
                  setBillable(true);
                },
              );
            }}
          >
            <p className="text-caption font-medium text-neutral-500">{t("manualTitle")}</p>
            <label className="block text-caption text-neutral-700">
              {t("manualStart")}
              <input
                type="datetime-local"
                value={startedAt}
                onChange={(event) => setStartedAt(event.target.value)}
                className="mt-1 w-full border border-neutral-200 px-2 py-1 text-body outline-none focus:border-brand-500"
              />
            </label>
            <label className="block text-caption text-neutral-700">
              {t("manualEnd")}
              <input
                type="datetime-local"
                value={endedAt}
                onChange={(event) => setEndedAt(event.target.value)}
                className="mt-1 w-full border border-neutral-200 px-2 py-1 text-body outline-none focus:border-brand-500"
              />
            </label>
            <label className="flex items-center gap-2 text-caption text-neutral-700">
              <input type="checkbox" checked={billable} onChange={(event) => setBillable(event.target.checked)} />
              {t("manualBillable")}
            </label>
            <button
              type="submit"
              disabled={pending || !startedAt || !endedAt}
              className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
            >
              {t("manualSubmit")}
            </button>
          </form>
        </div>
      ) : null}
      {error ? (
        <p className="mt-2 text-caption text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {entries.length === 0 ? (
        <p className="mt-2 text-caption text-neutral-500">{t("timeEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {entries.map((entry) => (
            <li key={entry.id} className="border border-neutral-200 px-2 py-1.5 text-caption text-neutral-700">
              <span className="font-medium text-neutral-900">
                {nameById.get(entry.userId) ?? t("byUser", { name: entry.userId.slice(0, 8) })}
              </span>
              {" · "}
              {formatInstant(entry.startedAt, timeZone)}
              {entry.durationSeconds != null ? ` · ${formatDuration(entry.durationSeconds)}` : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function useElapsedSeconds(startedAt: string | null, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !startedAt) {
      return;
    }
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active, startedAt]);
  if (!active || !startedAt) {
    return 0;
  }
  return Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
}
