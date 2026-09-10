/** Shared Node <-> Go event names and payload shapes (Section 3a). */

export const EVENT_STREAM = "pm.events";

export const EventName = {
  passwordResetRequested: "password_reset_requested",
} as const;

export type PasswordResetRequestedV1 = {
  name: typeof EventName.passwordResetRequested;
  version: 1;
  occurredAt: string;
  payload: {
    userId: string;
    email: string;
    resetToken: string;
    expiresAt: string;
  };
};
