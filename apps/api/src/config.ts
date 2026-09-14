const DURATION_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function parseDurationToMs(input: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(input);
  if (!match) {
    throw new Error(`Invalid duration: ${input}`);
  }
  const amount = Number(match[1]);
  const unit = match[2];
  return amount * DURATION_MS[unit];
}

export type AppConfig = {
  nodeEnv: string;
  apiPort: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  refreshTokenExpiresIn: string;
  passwordResetExpiresIn: string;
  inviteExpiresIn: string;
  sseTicketExpiresIn: string;
  bcryptCost: number;
  redisUrl: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  const jwtSecret = env.JWT_SECRET ?? "dev-only-change-me";
  if (nodeEnv === "production" && (!env.JWT_SECRET || jwtSecret === "dev-only-change-me")) {
    throw new Error("JWT_SECRET is required in production");
  }

  return {
    nodeEnv,
    apiPort: Number(env.API_PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? "",
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? "15m",
    refreshTokenExpiresIn: env.REFRESH_TOKEN_EXPIRES_IN ?? "7d",
    passwordResetExpiresIn: env.PASSWORD_RESET_EXPIRES_IN ?? "1h",
    inviteExpiresIn: env.INVITE_EXPIRES_IN ?? "72h",
    sseTicketExpiresIn: env.SSE_TICKET_EXPIRES_IN ?? "2m",
    bcryptCost: Number(env.BCRYPT_COST ?? 10),
    redisUrl: env.REDIS_URL ?? "redis://localhost:6380",
  };
}
