import { discover, inspect, signature } from "./interactions.js";
import { loadBaseline } from "../analyzer/report-check.js";
import { accessSync, constants, statSync } from "node:fs";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { saveJson } from "../analyzer/logger.js";
export async function preflight(root: string, pilot: boolean) {
  const b = loadBaseline(root),
    jobs = discover(root, b.report);
  const counts = [0, 1, 2, 3].map(
    (i) => jobs.filter((j) => j.edits.length === i).length,
  );
  const binary = process.platform === "win32" ? "tirion.exe" : "tirion";
  const tirion = (process.env.PATH ?? "").split(delimiter).some(dir => {
    if (!isAbsolute(dir)) return false;
    const file = join(dir, binary);
    try {
      accessSync(file, constants.X_OK);
      return statSync(file).isFile();
    } catch {
      return false;
    }
  });
  const tools = [
    "vitest/vitest.mjs",
    "@stryker-mutator/core/bin/stryker.js",
    "typescript/bin/tsc",
    "@future-agi/omega-core/package.json",
  ];
  const missing = tools.filter(
    (f) => !existsSync(join(root, "node_modules", f)),
  );
  const issues = [...missing];
  if (!tirion) issues.push("Tirion executable missing from PATH");
  if (counts.slice(1).some((n) => !n))
    issues.push("Insufficient supported interaction groups");
  const temp = join(root, ".mw-temp"),
    logs = join(root, "runs", "preflight");
  for (const parent of [temp, logs, join(root, "runs/nightshift")]) {
    mkdirSync(parent, { recursive: true });
    const dir = mkdtempSync(join(parent, "probe-"));
    try {
      writeFileSync(join(dir, "check"), "ok");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log("Baseline", b.id, "mutation targets", b.tasks.length);
  console.log(
    "Interaction audit • control, singles, pairs, triples",
    counts,
    "total",
    jobs.length,
  );
  console.log(
    "Tirion executable",
    tirion,
    "missing dependencies",
    missing,
    "workspace and log write probes passed",
  );
  console.log(
    "Duration mode requires --interactions to use this additional queue. No paid calls in the audit.",
  );
  const fingerprint = signature(root),
    file = join(logs, "pilot.json");
  let data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (pilot && !missing.length) {
    const dir = mkdtempSync(join(logs, "pilot-"));
    const timings: number[] = [];
    for (const i of [
      ...new Set([
        0,
        1,
        counts[1] + 1,
        counts[1] + counts[2],
        counts[1] + counts[2] + 1,
        Math.floor(jobs.length / 2),
        jobs.length - 1,
      ]),
    ]) {
      const started = Date.now();
      const observation = await inspect(root, jobs[i], [], dir, "pilot-" + i);
      timings.push(Date.now() - started);
      console.log(
        "Pilot",
        jobs[i].taskId,
        observation.status,
        observation.total,
        "tests",
        timings.at(-1),
        "ms",
      );
    }
    data = { fingerprint, baseline: b.id, timings, at: Date.now() };
    saveJson(logs, "pilot.json", data);
  }
  if (
    data?.fingerprint === fingerprint &&
    data.baseline === b.id &&
    Date.now() - data.at < 86400000
  ) {
    const times = [...data.timings].sort((a, b) => a - b);
    const hours = (times[Math.floor(times.length / 2)] * jobs.length) / 3600000;
    console.log(
      "Projected audit work",
      hours.toFixed(2),
      "hours at median pilot speed. Estimate only.",
    );
    if (hours < 6) issues.push("Measured queue too short for six hours");
  } else
    issues.push("Run shift:preflight -- --pilot to measure local execution");
  console.log(
    "Local checks:",
    issues.length
      ? issues.join(", ")
      : "PASS. Provider quota and authentication remain untested.",
  );
  if (issues.length) process.exitCode = 1;
}
