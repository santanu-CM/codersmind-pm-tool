import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddTaskForm } from "../board/AddTaskForm";
import type { BoardData, OrgMember, TaskPriority } from "../board/api";
import { formatDueDate } from "../board/dates";
import {
  visibleRows,
  type AssigneeFilter,
  type DueFilter,
  type PriorityFilter,
  type SortDir,
  type SortKey,
} from "./rows";

const PRIORITIES: TaskPriority[] = ["none", "low", "medium", "high", "urgent"];

export function TableView({
  board,
  members,
  timeZone,
  canCreate,
  createPending,
  createError,
  onCreate,
  onOpenTask,
}: {
  board: BoardData;
  members: OrgMember[];
  timeZone: string;
  canCreate: boolean;
  createPending: boolean;
  createError?: string;
  onCreate: (taskListId: string, title: string) => Promise<void> | void;
  onOpenTask: (taskId: string) => void;
}) {
  const { t } = useTranslation("board");
  const [listId, setListId] = useState("all");
  const [assignee, setAssignee] = useState<AssigneeFilter>("all");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [due, setDue] = useState<DueFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const { all, visible } = useMemo(
    () => visibleRows(board, { listId, assignee, priority, due }, sortKey, sortDir, timeZone),
    [board, listId, assignee, priority, due, sortKey, sortDir, timeZone],
  );

  const memberById = useMemo(() => new Map(members.map((member) => [member.userId, member])), [members]);
  const createListId = listId !== "all" ? listId : (board.lists[0]?.id ?? "");

  function toggleSort(key: SortKey) {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
      return;
    }
    if (sortDir === "asc") {
      setSortDir("desc");
      return;
    }
    setSortKey(null);
    setSortDir("asc");
  }

  function ariaSort(key: SortKey): "ascending" | "descending" | "none" {
    if (sortKey !== key) {
      return "none";
    }
    return sortDir === "asc" ? "ascending" : "descending";
  }

  function sortHint(key: SortKey) {
    if (sortKey !== key) {
      return t("table.sort.none");
    }
    return sortDir === "asc" ? t("table.sort.asc") : t("table.sort.desc");
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap gap-3 border-b border-neutral-200 px-6 py-3">
        <label className="flex items-center gap-2 text-caption text-neutral-700">
          {t("table.filters.list")}
          <select
            className="field"
            value={listId}
            onChange={(event) => setListId(event.target.value)}
          >
            <option value="all">{t("table.filters.all")}</option>
            {board.lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-caption text-neutral-700">
          {t("table.filters.assignee")}
          <select
            className="field"
            value={assignee}
            onChange={(event) => setAssignee(event.target.value as AssigneeFilter)}
          >
            <option value="all">{t("table.filters.all")}</option>
            <option value="unassigned">{t("unassigned")}</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-caption text-neutral-700">
          {t("table.filters.priority")}
          <select
            className="field"
            value={priority}
            onChange={(event) => setPriority(event.target.value as PriorityFilter)}
          >
            <option value="all">{t("table.filters.all")}</option>
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {t(`priority.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-caption text-neutral-700">
          {t("table.filters.due")}
          <select
            className="field"
            value={due}
            onChange={(event) => setDue(event.target.value as DueFilter)}
          >
            <option value="all">{t("table.filters.all")}</option>
            <option value="overdue">{t("table.due.overdue")}</option>
            <option value="hasDate">{t("table.due.hasDate")}</option>
            <option value="none">{t("table.due.none")}</option>
          </select>
        </label>
      </div>
      {canCreate && createListId ? (
        <div className="border-b border-neutral-200 px-6 py-2">
          <AddTaskForm
            listId={createListId}
            onSubmit={(title) => onCreate(createListId, title)}
            pending={createPending}
            error={createError}
          />
        </div>
      ) : null}
      {all.length === 0 ? (
        <p className="px-6 py-8 text-body text-neutral-700">{t("table.empty")}</p>
      ) : visible.length === 0 ? (
        <p className="px-6 py-8 text-body text-neutral-700">{t("table.noMatches")}</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead className="sticky top-0 bg-neutral-50">
              <tr className="border-b border-neutral-200">
                <th aria-sort={ariaSort("title")} className="px-6 py-2 text-caption font-medium text-neutral-500">
                  <button
                    type="button"
                    className={`block w-full p-0 text-left text-caption font-medium ${sortKey === "title" ? "text-brand-500" : "text-neutral-500"}`}
                    onClick={() => toggleSort("title")}
                    aria-label={`${t("table.columns.title")}. ${sortHint("title")}`}
                  >
                    {t("table.columns.title")}
                  </button>
                </th>
                <th className="px-3 py-2 text-caption font-medium text-neutral-500">{t("table.columns.assignee")}</th>
                <th aria-sort={ariaSort("dueDate")} className="px-3 py-2 text-caption font-medium text-neutral-500">
                  <button
                    type="button"
                    className={`block w-full p-0 text-left text-caption font-medium ${sortKey === "dueDate" ? "text-brand-500" : "text-neutral-500"}`}
                    onClick={() => toggleSort("dueDate")}
                    aria-label={`${t("table.columns.dueDate")}. ${sortHint("dueDate")}`}
                  >
                    {t("table.columns.dueDate")}
                  </button>
                </th>
                <th aria-sort={ariaSort("priority")} className="px-3 py-2 text-caption font-medium text-neutral-500">
                  <button
                    type="button"
                    className={`block w-full p-0 text-left text-caption font-medium ${sortKey === "priority" ? "text-brand-500" : "text-neutral-500"}`}
                    onClick={() => toggleSort("priority")}
                    aria-label={`${t("table.columns.priority")}. ${sortHint("priority")}`}
                  >
                    {t("table.columns.priority")}
                  </button>
                </th>
                <th className="px-3 py-2 text-caption font-medium text-neutral-500">{t("table.columns.status")}</th>
                <th className="px-3 py-2 pr-6 text-caption font-medium text-neutral-500">{t("table.columns.labels")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row, index) => {
                const assigneeMember = row.assigneeUserId ? memberById.get(row.assigneeUserId) : undefined;
                const dueLabel = formatDueDate(row.dueDate, timeZone);
                const nested = Boolean(row.parentTaskId && visible[index - 1]?.id === row.parentTaskId);
                return (
                  <tr key={row.id} className="border-b border-neutral-200 even:bg-neutral-50 hover:bg-brand-50">
                    <td className="px-6 py-2.5">
                      <button
                        type="button"
                        className={`block w-full p-0 text-left text-body font-medium text-brand-500 hover:text-brand-600 ${
                          nested ? "pl-4" : ""
                        }`}
                        onClick={() => onOpenTask(row.id)}
                        aria-label={t("table.openTask", { title: row.title })}
                      >
                        {row.title}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-body text-neutral-700">
                      {assigneeMember?.name ?? t("unassigned")}
                    </td>
                    <td className="px-3 py-2.5 text-body text-neutral-700">{dueLabel ?? "—"}</td>
                    <td className="px-3 py-2.5 text-body text-neutral-700">{t(`priority.${row.priority}`)}</td>
                    <td className="px-3 py-2.5 text-body text-neutral-700">{row.listName}</td>
                    <td className="px-3 py-2.5 pr-6">
                      {row.labels.length === 0 ? (
                        <span className="text-body text-neutral-500">—</span>
                      ) : (
                        <ul className="flex flex-wrap gap-1">
                          {row.labels.map((label) => (
                            <li
                              key={label.id}
                              className="rounded-sm px-1.5 py-0.5 text-caption text-neutral-700"
                              style={{
                                backgroundColor: `${label.color}22`,
                                borderLeft: `3px solid ${label.color}`,
                              }}
                            >
                              {label.name}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
