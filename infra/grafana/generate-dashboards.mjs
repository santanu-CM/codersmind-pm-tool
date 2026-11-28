// Regenerates infra/grafana/dashboards/*.json. Run: node infra/grafana/generate-dashboards.mjs
import { writeFileSync } from "node:fs";

const P = { type: "prometheus", uid: "prometheus" };
const L = { type: "loki", uid: "loki" };
let id = 0;
const ts = (title, exprs, { unit = "short", w = 12, h = 8 } = {}) => ({
  id: ++id, type: "timeseries", title, datasource: P,
  gridPos: { w, h, x: 0, y: 0 },
  fieldConfig: { defaults: { unit }, overrides: [] },
  targets: exprs.map(([expr, legendFormat], i) => ({ refId: String.fromCharCode(65 + i), datasource: P, expr, legendFormat })),
});
const stat = (title, expr, { unit = "short", w = 6 } = {}) => ({
  id: ++id, type: "stat", title, datasource: P, gridPos: { w, h: 4, x: 0, y: 0 },
  fieldConfig: { defaults: { unit }, overrides: [] },
  targets: [{ refId: "A", datasource: P, expr }],
});
const logs = (title, expr) => ({
  id: ++id, type: "logs", title, datasource: L, gridPos: { w: 24, h: 10, x: 0, y: 0 },
  targets: [{ refId: "A", datasource: L, expr }],
});
// Lay panels out left-to-right, wrapping at 24 columns.
const layout = (panels) => {
  let x = 0, y = 0, rowH = 0;
  for (const p of panels) {
    if (x + p.gridPos.w > 24) { x = 0; y += rowH; rowH = 0; }
    Object.assign(p.gridPos, { x, y });
    x += p.gridPos.w; rowH = Math.max(rowH, p.gridPos.h);
  }
  return panels;
};
const dash = (uid, title, panels) => ({
  uid, title, tags: ["pm-tool"], timezone: "utc", schemaVersion: 39, version: 1,
  refresh: "30s", time: { from: "now-1h", to: "now" }, panels: layout(panels),
});
const write = (d) => writeFileSync(new URL(`./dashboards/${d.uid}.json`, import.meta.url), JSON.stringify(d, null, 2) + "\n");

const H = 'http_request_duration_seconds';
write(dash("pm-api", "API latency & errors", [
  stat("Requests/s", `sum(rate(${H}_count{job="api"}[5m]))`, { unit: "reqps" }),
  stat("5xx ratio", `sum(rate(${H}_count{job="api",status_code=~"5.."}[5m])) / clamp_min(sum(rate(${H}_count{job="api"}[5m])),1e-9)`, { unit: "percentunit" }),
  stat("p95 latency", `histogram_quantile(0.95, sum by (le) (rate(${H}_bucket{job="api"}[5m])))`, { unit: "s" }),
  stat("API up", `up{job="api"}`),
  ts("Latency p50 / p95 / p99", [
    [`histogram_quantile(0.5, sum by (le) (rate(${H}_bucket{job="api"}[5m])))`, "p50"],
    [`histogram_quantile(0.95, sum by (le) (rate(${H}_bucket{job="api"}[5m])))`, "p95"],
    [`histogram_quantile(0.99, sum by (le) (rate(${H}_bucket{job="api"}[5m])))`, "p99"],
  ], { unit: "s" }),
  ts("Requests by status", [[`sum by (status_code) (rate(${H}_count{job="api"}[5m]))`, "{{status_code}}"]], { unit: "reqps" }),
  ts("p95 by route (top 10)", [[`topk(10, histogram_quantile(0.95, sum by (le, route) (rate(${H}_bucket{job="api"}[5m]))))`, "{{route}}"]], { unit: "s" }),
  ts("5xx by route", [[`sum by (route) (rate(${H}_count{job="api",status_code=~"5.."}[5m]))`, "{{route}}"]], { unit: "reqps" }),
  ts("Event loop lag", [["nodejs_eventloop_lag_p99_seconds{job=\"api\"}", "p99"]], { unit: "s" }),
  ts("Heap used", [["nodejs_heap_size_used_bytes{job=\"api\"}", "heap"]], { unit: "bytes" }),
  logs("API errors (Loki)", '{service="api"} | json | level >= 50'),
]));

write(dash("pm-services", "Go services & email", [
  stat("Emails sent today", "notification_emails_sent_today"),
  stat("SMTP daily limit used", "notification_emails_sent_today / notification_smtp_daily_limit", { unit: "percentunit" }),
  stat("SSE connections", "realtime_sse_connections"),
  stat("Go services up", 'sum(up{job=~"notification-service|job-service|realtime-service"})'),
  ts("Emails", [
    ["rate(notification_emails_sent_total[5m])", "sent"],
    ["rate(notification_emails_failed_total[5m])", "failed"],
    ["rate(notification_emails_deferred_limit_total[5m])", "deferred (limit)"],
    ["rate(notification_emails_limit_bypassed_total[5m])", "auth bypass"],
  ], { unit: "ops" }),
  ts("Notification events", [
    ["rate(notification_events_processed_total[5m])", "processed"],
    ["rate(notification_events_skipped_total[5m])", "skipped"],
  ], { unit: "ops" }),
  ts("Realtime broadcast vs dropped", [
    ["rate(realtime_events_broadcast_total[5m])", "broadcast"],
    ["rate(realtime_events_dropped_project_scope_total[5m])", "dropped: project scope"],
    ["rate(realtime_events_dropped_org_filter_total[5m])", "dropped: org filter"],
    ["rate(realtime_events_dropped_allowlist_total[5m])", "dropped: allowlist"],
    ["rate(realtime_events_dropped_never_broadcast_total[5m])", "dropped: never-broadcast"],
  ], { unit: "ops" }),
  ts("Job runs", [
    ["increase(job_runs_total[1h])", "runs/h"],
    ["increase(job_runs_failed_total[1h])", "failed/h"],
    ["increase(job_reminders_published_total[1h])", "reminders/h"],
  ]),
  logs("Go service warnings & errors (Loki)", '{service=~"notification-service|job-service|realtime-service", level=~"warn|error|WARN|ERROR"}'),
  logs("Nginx access (Loki)", '{service="web"} | json | status >= 400'),
]));

write(dash("pm-postgres", "Postgres health", [
  stat("Postgres up", "pg_up"),
  stat("Connections", "sum(pg_stat_database_numbackends)"),
  stat("DB size", 'pg_database_size_bytes{datname="pmtool"}', { unit: "bytes" }),
  stat("Cache hit ratio", 'sum(pg_stat_database_blks_hit) / clamp_min(sum(pg_stat_database_blks_hit) + sum(pg_stat_database_blks_read), 1)', { unit: "percentunit" }),
  ts("Connections by state", [["sum by (state) (pg_stat_activity_count)", "{{state}}"]]),
  ts("Transactions/s", [
    ['sum(rate(pg_stat_database_xact_commit[5m]))', "commit"],
    ['sum(rate(pg_stat_database_xact_rollback[5m]))', "rollback"],
  ], { unit: "ops" }),
  ts("Rows/s", [
    ['sum(rate(pg_stat_database_tup_fetched[5m]))', "fetched"],
    ['sum(rate(pg_stat_database_tup_inserted[5m]))', "inserted"],
    ['sum(rate(pg_stat_database_tup_updated[5m]))', "updated"],
    ['sum(rate(pg_stat_database_tup_deleted[5m]))', "deleted"],
  ], { unit: "ops" }),
  ts("Deadlocks & conflicts", [
    ['sum(increase(pg_stat_database_deadlocks[5m]))', "deadlocks"],
    ['sum(increase(pg_stat_database_conflicts[5m]))', "conflicts"],
  ]),
]));

write(dash("pm-system", "System resources", [
  stat("CPU busy", '1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))', { unit: "percentunit" }),
  stat("Memory used", "1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes", { unit: "percentunit" }),
  stat("Root disk used", '1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"}', { unit: "percentunit" }),
  stat("Load (1m)", "node_load1"),
  ts("CPU by mode", [['sum by (mode) (rate(node_cpu_seconds_total{mode!="idle"}[5m]))', "{{mode}}"]]),
  ts("Memory", [
    ["node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes", "used"],
    ["node_memory_MemAvailable_bytes", "available"],
  ], { unit: "bytes" }),
  ts("Disk used %", [['1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{fstype!~"tmpfs|overlay"}', "{{mountpoint}}"]], { unit: "percentunit" }),
  ts("Network", [
    ['sum(rate(node_network_receive_bytes_total{device!="lo"}[5m]))', "rx"],
    ['sum(rate(node_network_transmit_bytes_total{device!="lo"}[5m]))', "tx"],
  ], { unit: "Bps" }),
  ts("Service process memory (RSS)", [['process_resident_memory_bytes', "{{job}}"]], { unit: "bytes" }),
]));
console.log("dashboards written");
