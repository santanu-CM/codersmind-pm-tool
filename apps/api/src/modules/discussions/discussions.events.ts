import {
  EventName,
  EVENT_STREAM,
  type DiscussionMessageAddedV1,
  type DiscussionMessageChangedV1,
  type DiscussionNotifyV1,
} from "@codersmind/event-contract";

type RedisStreamClient = {
  xAdd: (
    key: string,
    id: string,
    message: Record<string, string>,
  ) => Promise<string>;
};

export type DiscussionMessageAddedInput = {
  orgId: string;
  projectId: string;
  discussionId: string;
  messageId: string;
  authorUserId: string;
  occurredAt: Date;
  /** Replies only (Slice E1). Omitted for top-level messages. */
  parentMessageId?: string;
  /** Private page-sync only. Omitted for public org-wide events. */
  recipientUserId?: string;
};

export type DiscussionMessageChangedInput = {
  orgId: string;
  projectId: string;
  discussionId: string;
  messageId: string;
  actorUserId: string;
  change: DiscussionMessageChangedV1["payload"]["change"];
  occurredAt: Date;
  parentMessageId?: string;
  /** Private page-sync only. */
  recipientUserId?: string;
};

export type DiscussionNotifyInput = {
  orgId: string;
  projectId: string;
  projectName: string;
  discussionId: string;
  discussionTitle: string;
  messageId: string;
  authorUserId: string;
  authorName: string;
  recipientUserId: string;
  email: string;
  reason: DiscussionNotifyV1["payload"]["reason"];
  occurredAt: Date;
};

export type DiscussionEventPublisher = {
  discussionMessageAdded: (input: DiscussionMessageAddedInput) => Promise<void>;
  discussionNotify: (input: DiscussionNotifyInput) => Promise<void>;
  discussionMessageChanged: (input: DiscussionMessageChangedInput) => Promise<void>;
};

export const noopDiscussionEventPublisher: DiscussionEventPublisher = {
  async discussionMessageAdded(): Promise<void> {},
  async discussionNotify(): Promise<void> {},
  async discussionMessageChanged(): Promise<void> {},
};

export function buildDiscussionMessageAddedEvent(
  input: DiscussionMessageAddedInput,
): DiscussionMessageAddedV1 {
  return {
    name: EventName.discussionMessageAdded,
    version: 1,
    occurredAt: input.occurredAt.toISOString(),
    payload: {
      orgId: input.orgId,
      projectId: input.projectId,
      discussionId: input.discussionId,
      messageId: input.messageId,
      authorUserId: input.authorUserId,
      ...(input.parentMessageId ? { parentMessageId: input.parentMessageId } : {}),
      ...(input.recipientUserId ? { recipientUserId: input.recipientUserId } : {}),
    },
  };
}

export function buildDiscussionMessageChangedEvent(
  input: DiscussionMessageChangedInput,
): DiscussionMessageChangedV1 {
  return {
    name: EventName.discussionMessageChanged,
    version: 1,
    occurredAt: input.occurredAt.toISOString(),
    payload: {
      orgId: input.orgId,
      projectId: input.projectId,
      discussionId: input.discussionId,
      messageId: input.messageId,
      actorUserId: input.actorUserId,
      change: input.change,
      ...(input.parentMessageId ? { parentMessageId: input.parentMessageId } : {}),
      ...(input.recipientUserId ? { recipientUserId: input.recipientUserId } : {}),
    },
  };
}

export function buildDiscussionNotifyEvent(input: DiscussionNotifyInput): DiscussionNotifyV1 {
  return {
    name: EventName.discussionNotify,
    version: 1,
    occurredAt: input.occurredAt.toISOString(),
    payload: {
      orgId: input.orgId,
      projectId: input.projectId,
      projectName: input.projectName,
      discussionId: input.discussionId,
      discussionTitle: input.discussionTitle,
      messageId: input.messageId,
      authorUserId: input.authorUserId,
      authorName: input.authorName,
      recipientUserId: input.recipientUserId,
      email: input.email,
      reason: input.reason,
    },
  };
}

export function createRedisDiscussionEventPublisher(
  redis: RedisStreamClient,
  streamKey: string = EVENT_STREAM,
): DiscussionEventPublisher {
  return {
    async discussionMessageAdded(input) {
      await redis.xAdd(streamKey, "*", {
        data: JSON.stringify(buildDiscussionMessageAddedEvent(input)),
      });
    },
    async discussionNotify(input) {
      await redis.xAdd(streamKey, "*", {
        data: JSON.stringify(buildDiscussionNotifyEvent(input)),
      });
    },
    async discussionMessageChanged(input) {
      await redis.xAdd(streamKey, "*", {
        data: JSON.stringify(buildDiscussionMessageChangedEvent(input)),
      });
    },
  };
}
