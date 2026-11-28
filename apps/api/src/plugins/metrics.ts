import type { FastifyInstance } from "fastify";
import { Histogram, Registry, collectDefaultMetrics } from "prom-client";

/**
 * Prometheus metrics (PROJECT.md Section 6) and a liveness probe.
 *
 * Both routes sit outside /api so Nginx never exposes them publicly; Prometheus
 * scrapes api:3000/metrics on the internal Docker network.
 */
export async function registerMetrics(app: FastifyInstance) {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });

  const httpDuration = new Histogram({
    name: "http_request_duration_seconds",
    help: "API request duration by method, route template and status code.",
    labelNames: ["method", "route", "status_code"] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  });

  app.addHook("onResponse", async (request, reply) => {
    // Route template (/api/v1/tasks/:id), never the raw URL, so label
    // cardinality stays bounded. Unmatched routes collapse to one series.
    const route = request.routeOptions.url ?? "unmatched";
    if (route === "/metrics" || route === "/healthz") return;
    httpDuration
      .labels(request.method, route, String(reply.statusCode))
      .observe(reply.elapsedTime / 1000);
  });

  app.get("/metrics", async (_request, reply) => {
    reply.header("Content-Type", registry.contentType);
    return registry.metrics();
  });

  app.get("/healthz", async () => ({ ok: true }));
}
