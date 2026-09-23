import { EventName, EVENT_STREAM } from "@codersmind/event-contract";
import type { NotificationsService } from "./notifications.service.js";

type RedisStreamClient = {
  xGroupCreate: (
    key: string,
    group: string,
    id: string,
    options?: { MKSTREAM?: boolean },
  ) => Promise<string>;
  xReadGroup: (
    group: string,
    consumer: string,
    streams: { key: string; id: string },
    options?: { COUNT?: number; BLOCK?: number },
  ) => Promise<
    | {
        name: string;
        messages: { id: string; message: Record<string, string> }[];
      }[]
    | null
  >;
  xAck: (key: string, group: string, ...ids: string[]) => Promise<number>;
  isOpen: boolean;
};

type DueDateReminderPayload = {
  orgId?: string;
  assigneeUserId?: string;
  taskId?: string;
  projectId?: string;
  title?: string;
  projectName?: string;
  kind?: "due_tomorrow" | "due_today" | "overdue";
  dueDate?: string;
};

const GROUP = "api-notifications";
const CONSUMER = "api-1";

export type NotificationEventConsumer = {
  start: (signal: AbortSignal) => Promise<void>;
};

export function createDueDateNotificationConsumer(
  redis: RedisStreamClient,
  service: NotificationsService,
  streamKey: string = EVENT_STREAM,
): NotificationEventConsumer {
  async function ensureGroup() {
    try {
      await redis.xGroupCreate(streamKey, GROUP, "$", { MKSTREAM: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("BUSYGROUP")) {
        throw error;
      }
    }
  }

  async function handleRaw(raw: string) {
    let env: { name?: string; payload?: DueDateReminderPayload };
    try {
      env = JSON.parse(raw) as { name?: string; payload?: DueDateReminderPayload };
    } catch {
      return;
    }
    if (env.name !== EventName.dueDateReminder || !env.payload) {
      return;
    }
    const p = env.payload;
    if (
      !p.orgId ||
      !p.assigneeUserId ||
      !p.taskId ||
      !p.projectId ||
      !p.title ||
      !p.projectName ||
      !p.kind ||
      !p.dueDate
    ) {
      return;
    }
    await service.createDueDate({
      orgId: p.orgId,
      userId: p.assigneeUserId,
      taskId: p.taskId,
      projectId: p.projectId,
      title: p.title,
      projectName: p.projectName,
      kind: p.kind,
      dueDate: p.dueDate,
    });
  }

  return {
    async start(signal) {
      await ensureGroup();
      while (!signal.aborted && redis.isOpen) {
        try {
          const streams = await redis.xReadGroup(
            GROUP,
            CONSUMER,
            { key: streamKey, id: ">" },
            { COUNT: 10, BLOCK: 5000 },
          );
          if (!streams) {
            continue;
          }
          for (const stream of streams) {
            for (const msg of stream.messages) {
              const raw = msg.message.data ?? "";
              try {
                await handleRaw(raw);
              } catch (error) {
                // Leave unACKed so pending reclaim can retry later.
                console.error("due_date_notification_write_failed", error);
                continue;
              }
              await redis.xAck(streamKey, GROUP, msg.id);
            }
          }
        } catch (error) {
          if (signal.aborted) {
            return;
          }
          console.error("notification_consumer_read_failed", error);
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    },
  };
}
