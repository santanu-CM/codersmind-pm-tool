import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ErrorCode } from "../../errors.js";
import { hashToken, systemClock, systemTokenGenerator } from "../../lib/crypto.js";
import { testDatabaseUrl } from "../../test-support/database-url.js";
import { noopAuthEventPublisher } from "./auth.events.js";
import { createJwtSigner } from "./auth.jwt.js";
import { createPrismaAuthRepository } from "./auth.repository.js";
import { AuthService } from "./auth.service.js";

describe("single-use tokens (Postgres)", () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const userId = randomUUID();
  const repo = createPrismaAuthRepository(prisma);
  const service = new AuthService(
    repo,
    createJwtSigner("test-secret", "15m"),
    noopAuthEventPublisher,
    systemClock,
    systemTokenGenerator,
    { refreshTokenExpiresIn: "7d", passwordResetExpiresIn: "1h", bcryptCost: 4 },
  );

  const seedToken = async () => {
    const raw = randomUUID();
    const row = await prisma.refreshToken.create({
      data: { userId, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 60_000) },
    });
    return { raw, id: row.id };
  };
  const liveTokens = () => prisma.refreshToken.count({ where: { userId, revokedAt: null } });

  beforeAll(async () => {
    await prisma.user.create({
      data: { id: userId, email: `${userId}@refresh.test`, name: "Refresh", passwordHash: "x" },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("accepts one refresh token exactly once under concurrent requests", async () => {
    const { raw } = await seedToken();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.refresh({ refreshToken: raw })),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({
          code: ErrorCode.AUTH_REFRESH_REVOKED,
          statusCode: 401,
        });
      }
    }
    expect(await liveTokens()).toBe(1);
  });

  it("does not issue a replacement for a token that was already revoked", async () => {
    await prisma.refreshToken.deleteMany({ where: { userId } });
    const { id } = await seedToken();
    const rotate = () =>
      repo.rotateRefreshToken({
        oldId: id,
        userId,
        tokenHash: hashToken(randomUUID()),
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
      });

    expect(await rotate()).toBe(true);
    expect(await rotate()).toBe(false);
    expect(await liveTokens()).toBe(1);
  });

  it("accepts one password reset link exactly once under concurrent requests", async () => {
    const raw = randomUUID();
    await prisma.passwordResetToken.create({
      data: { userId, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 60_000) },
    });
    const passwords = Array.from({ length: 6 }, (_, i) => `NewPassword${i}!`);
    const results = await Promise.allSettled(
      passwords.map((password) => service.confirmPasswordReset({ token: raw, password })),
    );

    const winners = passwords.filter((_, i) => results[i].status === "fulfilled");
    expect(winners).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({
          code: ErrorCode.AUTH_RESET_TOKEN_USED,
          statusCode: 409,
        });
      }
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(winners[0], user.passwordHash!)).toBe(true);
  });

  it("cancels the user's other unused reset links when one is used", async () => {
    const otherUser = randomUUID();
    await prisma.user.create({
      data: { id: otherUser, email: `${otherUser}@refresh.test`, name: "Other", passwordHash: "x" },
    });
    const link = async (forUser: string) => {
      const raw = randomUUID();
      await prisma.passwordResetToken.create({
        data: { userId: forUser, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 60_000) },
      });
      return raw;
    };
    const [first, second, foreign] = [await link(userId), await link(userId), await link(otherUser)];
    const confirm = (token: string) =>
      service.confirmPasswordReset({ token, password: "AnotherPassword1!" });

    await confirm(second);
    await expect(confirm(first)).rejects.toMatchObject({
      code: ErrorCode.AUTH_RESET_TOKEN_INVALID,
      statusCode: 400,
    });
    await expect(confirm(second)).rejects.toMatchObject({ code: ErrorCode.AUTH_RESET_TOKEN_USED });
    await expect(confirm(foreign)).resolves.toBeUndefined();

    // Two different links at the same moment: one password wins, no deadlock.
    for (let round = 0; round < 5; round += 1) {
      const pair = [await link(userId), await link(userId)];
      const results = await Promise.allSettled(pair.map(confirm));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: { code: ErrorCode.AUTH_RESET_TOKEN_INVALID },
      });
    }
    await prisma.user.deleteMany({ where: { id: otherUser } });
  });

  it("runs the same database queries for known and unknown emails", async () => {
    const logged = new PrismaClient({
      datasourceUrl: testDatabaseUrl(),
      log: [{ emit: "event", level: "query" }],
    });
    let queries = 0;
    logged.$on("query", () => {
      queries += 1;
    });
    const lookups = createPrismaAuthRepository(logged);
    const count = async (email: string) => {
      queries = 0;
      const user = await lookups.findUserByEmail(email);
      return { found: user !== null, queries };
    };
    await count("warm-up@refresh.test");
    const known = await count(`${userId}@refresh.test`);
    const unknown = await count("nobody@refresh.test");
    await logged.$disconnect();
    expect(known.found).toBe(true);
    expect(unknown).toEqual({ found: false, queries: known.queries });
  });
});
