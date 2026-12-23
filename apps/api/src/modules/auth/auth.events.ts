import {
  EventName,
  EVENT_STREAM,
  type PasswordResetRequestedV1,
} from "@codersmind/event-contract";

type RedisStreamClient = {
  ping: () => Promise<string>;
  xAdd: (
    key: string,
    id: string,
    message: Record<string, string>,
  ) => Promise<string>;
};

export type PasswordResetRequestedInput = {
  userId: string;
  email: string;
  resetToken: string;
  expiresAt: Date;
  occurredAt: Date;
};

export type AuthEventPublisher = {
  /** Throws when events cannot be published right now. */
  assertAvailable: () => Promise<void>;
  passwordResetRequested: (input: PasswordResetRequestedInput) => Promise<void>;
};

export const noopAuthEventPublisher: AuthEventPublisher = {
  async assertAvailable(): Promise<void> {},
  async passwordResetRequested(): Promise<void> {
    // Used in unit tests. Production uses Redis streams.
  },
};

export function buildPasswordResetRequestedEvent(
  input: PasswordResetRequestedInput,
): PasswordResetRequestedV1 {
  return {
    name: EventName.passwordResetRequested,
    version: 1,
    occurredAt: input.occurredAt.toISOString(),
    payload: {
      userId: input.userId,
      email: input.email,
      resetToken: input.resetToken,
      expiresAt: input.expiresAt.toISOString(),
    },
  };
}

export function createRedisAuthEventPublisher(
  redis: RedisStreamClient,
  streamKey: string = EVENT_STREAM,
): AuthEventPublisher {
  return {
    async assertAvailable(): Promise<void> {
      await redis.ping();
    },
    async passwordResetRequested(input: PasswordResetRequestedInput): Promise<void> {
      await redis.xAdd(streamKey, "*", {
        data: JSON.stringify(buildPasswordResetRequestedEvent(input)),
      });
    },
  };
}
