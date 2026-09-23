import { useEffect, useRef } from "react";
import { requestRealtimeTicket } from "../notifications/api";

type RealtimeEnvelope = {
  name?: string;
  payload?: {
    orgId?: string;
    assigneeUserId?: string;
  };
};

type Options = {
  accessToken: string | null;
  orgId: string | null;
  userId: string | null;
  enabled?: boolean;
  onPersonalNotification?: () => void;
};

/**
 * Opens SSE via a short-lived ticket. On error/close, re-requests a ticket and
 * opens a new EventSource (native reconnect would retry a dead ticket).
 */
export function useRealtimeNotifications({
  accessToken,
  orgId,
  userId,
  enabled = true,
  onPersonalNotification,
}: Options) {
  const onPersonalRef = useRef(onPersonalNotification);
  onPersonalRef.current = onPersonalNotification;

  useEffect(() => {
    if (!enabled || !accessToken || !orgId || !userId) {
      return;
    }

    let closed = false;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const disconnect = () => {
      if (source) {
        source.close();
        source = null;
      }
    };

    const connect = async () => {
      if (closed) {
        return;
      }
      try {
        const { ticket } = await requestRealtimeTicket(accessToken, orgId);
        if (closed) {
          return;
        }
        disconnect();
        source = new EventSource(`/events?ticket=${encodeURIComponent(ticket)}`);
        source.onmessage = (event) => {
          let env: RealtimeEnvelope;
          try {
            env = JSON.parse(event.data) as RealtimeEnvelope;
          } catch {
            return;
          }
          if (env.name !== "task_assigned" && env.name !== "due_date_reminder") {
            return;
          }
          if (env.payload?.assigneeUserId && env.payload.assigneeUserId !== userId) {
            return;
          }
          onPersonalRef.current?.();
        };
        source.onerror = () => {
          disconnect();
          if (closed) {
            return;
          }
          retryTimer = setTimeout(() => {
            void connect();
          }, 1500);
        };
      } catch {
        if (closed) {
          return;
        }
        retryTimer = setTimeout(() => {
          void connect();
        }, 3000);
      }
    };

    void connect();

    return () => {
      closed = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      disconnect();
    };
  }, [accessToken, orgId, userId, enabled]);
}
