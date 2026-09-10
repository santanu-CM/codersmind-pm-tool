import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { AppError, ErrorCode } from "../errors.js";

export async function registerErrorHandler(app: FastifyInstance): Promise<void> {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        data: null,
        error: { code: error.code, message: error.message },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        success: false,
        data: null,
        error: { code: ErrorCode.VALIDATION_ERROR, message: "Request validation failed" },
      });
    }

    const statusCode =
      error instanceof Error && "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : 500;
    if (statusCode === 429) {
      return reply.status(429).send({
        success: false,
        data: null,
        error: { code: ErrorCode.RATE_LIMITED, message: "Too many requests" },
      });
    }

    app.log.error({ err: error }, "unhandled_error");

    const isProduction = process.env.NODE_ENV === "production";
    return reply.status(500).send({
      success: false,
      data: null,
      error: {
        code: ErrorCode.INTERNAL_ERROR,
        message: isProduction
          ? "An unexpected error occurred"
          : error instanceof Error
            ? error.message
            : "An unexpected error occurred",
      },
    });
  });
}
