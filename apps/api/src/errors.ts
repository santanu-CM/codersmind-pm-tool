export const ErrorCode = {
  AUTH_INVALID_CREDENTIALS: "AUTH_INVALID_CREDENTIALS",
  AUTH_REFRESH_EXPIRED: "AUTH_REFRESH_EXPIRED",
  AUTH_REFRESH_REVOKED: "AUTH_REFRESH_REVOKED",
  AUTH_RESET_TOKEN_INVALID: "AUTH_RESET_TOKEN_INVALID",
  AUTH_RESET_TOKEN_USED: "AUTH_RESET_TOKEN_USED",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function invalidCredentials(): AppError {
  return new AppError(
    ErrorCode.AUTH_INVALID_CREDENTIALS,
    "Email or password is incorrect",
    401,
  );
}
