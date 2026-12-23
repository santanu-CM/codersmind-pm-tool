// Compares each running Go container with the source in this checkout and
// rebuilds the outdated ones.
//
//   node scripts/go-services.mjs           show versions, list what would be rebuilt, ask, rebuild
//   node scripts/go-services.mjs --check   only show versions; exit code 1 if any is outdated
//   node scripts/go-services.mjs --yes     rebuild without asking
//
// "Outdated" is decided by a hash of the service's source files, not by the
// commit: that catches uncommitted edits, and ignores commits that do not touch
// the service. Containers that are not running are left alone.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const SERVICES = [
  {
    name: "notification-service",
    container: "cm-pm-notification",
    port: 8081,
    sources: ["services/notification-service", "packages/redisutil"],
  },
  {
    name: "job-service",
    container: "cm-pm-job",
    port: 8082,
    sources: ["services/job-service", "packages/redisutil"],
  },
  {
    name: "realtime-service",
    container: "cm-pm-realtime",
    port: 8083,
    sources: [
      "services/realtime-service",
      "packages/redisutil",
      "packages/event-contract/never-broadcast.json",
    ],
  },
];

/** Files that end up in the image. */
export function affectsBuild(file) {
  return !file.endsWith(".md") && !file.endsWith("_test.go");
}

/** @returns {"not-running" | "current" | "outdated"} */
export function classify(running, wanted) {
  if (running === null) {
    return "not-running";
  }
  return running.source === wanted.source ? "current" : "outdated";
}

function git(args, input) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", input, stdio: ["pipe", "pipe", "ignore"] });
}

/** What the service would be built from right now, uncommitted edits included. */
export function sourceVersion(service) {
  const files = git(["ls-files", "-co", "--exclude-standard", "--", ...service.sources])
    .split("\n")
    .filter((file) => file && affectsBuild(file) && existsSync(path.join(ROOT, file)))
    .sort();
  // git hash-object normalises line endings, so a CRLF checkout hashes the same.
  const hashes = git(["hash-object", "--stdin-paths"], files.join("\n")).trim().split("\n");
  const source = createHash("sha256")
    .update(files.map((file, i) => `${hashes[i]} ${file}`).join("\n"))
    .digest("hex")
    .slice(0, 12);
  const edited = git(["status", "--porcelain", "--", ...service.sources]).trim() !== "";
  return { commit: git(["rev-parse", "--short", "HEAD"]).trim() + (edited ? "-dirty" : ""), source };
}

/** What the container says it was built from; null when it is not running. */
function runningVersion(service) {
  const state = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", service.container], {
    encoding: "utf8",
  });
  if (state.error) {
    throw new Error("Docker is not available. Is Docker Desktop running?");
  }
  if (state.stdout.trim() !== "true") {
    return null;
  }
  const reply = spawnSync(
    "docker",
    ["exec", service.container, "wget", "-qO-", `http://127.0.0.1:${service.port}/version`],
    { encoding: "utf8" },
  );
  try {
    const { commit, source } = JSON.parse(reply.stdout);
    return { commit, source };
  } catch {
    // Built before /version existed.
    return { commit: "unknown", source: "unknown" };
  }
}

function compose(args, env) {
  const result = spawnSync("docker", ["compose", "--profile", "go", ...args], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`docker compose ${args.join(" ")} failed`);
  }
}

async function rebuild(service, wanted) {
  // Built before the running container is touched: a failed build leaves it up.
  const env = { GIT_COMMIT: wanted.commit, SOURCE_HASH: wanted.source };
  compose(["build", service.name], env);
  compose(["up", "-d", "--no-deps", service.name], env);
  for (let i = 0; i < 30; i += 1) {
    if (runningVersion(service)?.source === wanted.source) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${service.name} did not report the new version; see: docker logs ${service.container}`);
}

async function main() {
  const flags = process.argv.slice(2);
  const unknown = flags.filter((flag) => flag !== "--check" && flag !== "--yes");
  if (unknown.length > 0) {
    throw new Error(`Unknown option ${unknown.join(" ")}. Use --check or --yes.`);
  }

  console.log(`Source: ${ROOT}\n`);
  const outdated = [];
  for (const service of SERVICES) {
    const running = runningVersion(service);
    const wanted = sourceVersion(service);
    const status = classify(running, wanted);
    const from = running ? `${running.commit} (${running.source})` : "-";
    console.log(`${service.name.padEnd(21)} ${status.padEnd(12)} running ${from}, source ${wanted.commit} (${wanted.source})`);
    if (status === "outdated") {
      outdated.push({ service, wanted });
    }
  }

  if (outdated.length === 0) {
    console.log("\nNothing to rebuild.");
    return;
  }
  console.log(`\nWill rebuild and restart: ${outdated.map(({ service }) => service.name).join(", ")}`);
  if (flags.includes("--check")) {
    process.exitCode = 1;
    return;
  }
  if (!flags.includes("--yes")) {
    if (!process.stdin.isTTY) {
      console.log("Not a terminal, so nothing was changed. Run again with --yes to rebuild.");
      process.exitCode = 1;
      return;
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question("Continue? [y/N] ");
    prompt.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Nothing was changed.");
      return;
    }
  }
  for (const { service, wanted } of outdated) {
    await rebuild(service, wanted);
    console.log(`${service.name}: now running ${wanted.commit} (${wanted.source})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
