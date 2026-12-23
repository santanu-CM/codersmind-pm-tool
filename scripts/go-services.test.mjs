// node --test scripts/go-services.test.mjs
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { affectsBuild, classify, SERVICES, sourceVersion } from "./go-services.mjs";

const job = SERVICES.find((service) => service.name === "job-service");
const realtime = SERVICES.find((service) => service.name === "realtime-service");

it("compares by source, not by commit", () => {
  const wanted = { commit: "bbb", source: "s1" };
  assert.equal(classify({ commit: "aaa", source: "s1" }, wanted), "current");
  assert.equal(classify({ commit: "bbb", source: "s0" }, wanted), "outdated");
  assert.equal(classify({ commit: "unknown", source: "unknown" }, wanted), "outdated");
  assert.equal(classify(null, wanted), "not-running");
});

it("ignores files that are not part of the image", () => {
  assert.equal(affectsBuild("services/job-service/README.md"), false);
  assert.equal(affectsBuild("services/job-service/internal/store/store_test.go"), false);
  assert.equal(affectsBuild("services/job-service/internal/store/store.go"), true);
});

it("notices an uncommitted new file, only in the service it belongs to", () => {
  const before = [sourceVersion(job).source, sourceVersion(realtime).source];
  const probe = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../services/job-service/internal/probe_go_services_check.go",
  );
  writeFileSync(probe, "package internal\n");
  try {
    const during = sourceVersion(job);
    assert.notEqual(during.source, before[0]);
    assert.match(during.commit, /-dirty$/);
    assert.equal(sourceVersion(realtime).source, before[1]);
    // Same content with Windows line endings is the same source.
    writeFileSync(probe, "package internal\r\n");
    assert.equal(sourceVersion(job).source, during.source);
  } finally {
    rmSync(probe);
  }
  assert.equal(sourceVersion(job).source, before[0]);
});
