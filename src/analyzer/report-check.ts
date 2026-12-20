import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Mutation, StrykerReport } from "./report-reader.js";
import { analyzeReport } from "./mutation-analyzer.js";
import { generateTasks, type Task } from "./task-generator.js";
import { prioritize } from "./priority-engine.js";
import { sample } from "./candidate.js";
import { generateSummary } from "./summary-generator.js";

export interface Report extends StrykerReport {
  testFiles?: Record<string, { tests: { id: string }[] }>;
}
const normalize = (file: string) =>
  file.replaceAll("\\", "/").replace(/^\.\//, "");
const clean = (s: string) => s.replace(/\r\n/g, "\n");
const detected = (m: Mutation) => ["Killed", "Timeout"].includes(m.status);
const pending = (m: Mutation) => ["Survived", "NoCoverage"].includes(m.status);
const candidateFile = "tests/candidates/candidate.test.ts";
function index(report: Report) {
  const records = new Map<string, Mutation & { killedBy?: string[] }>();
  const sources = new Map<string, string>();
  for (const [path, data] of Object.entries(report.files)) {
    const file = normalize(path);
    sources.set(file, clean(data.source));
    for (const m of data.mutants) {
      if (
        !pending(m) &&
        !detected(m) &&
        !["CompileError", "RuntimeError", "Ignored"].includes(m.status)
      )
        throw new Error("Incomplete or unknown mutation status: " + m.status);
      const { start, end } = m.location;
      const key = JSON.stringify([
        file,
        start.line,
        start.column,
        end.line,
        end.column,
        m.mutatorName,
        m.replacement,
      ]);
      if (records.has(key)) throw new Error("Ambiguous mutation at " + key);
      records.set(key, m);
    }
  }
  if (![...records.values()].some((m) => pending(m) || detected(m)))
    throw new Error("No scored mutants in report");
  return {
    records,
    sources,
    score: generateSummary(report, records.size).mutationScore as number,
  };
}

export function loadBaseline(root: string) {
  const path = join(root, "reports", "mutation", "mutation.json");
  const report: Report = JSON.parse(readFileSync(path, "utf8"));
  const { sources, score } = index(report);
  if (
    Object.keys(report.testFiles ?? {}).some(
      (p) => normalize(p) === candidateFile,
    )
  )
    throw new Error(
      "Baseline contains a candidate. Regenerate the clean report.",
    );
  const id = createHash("sha256")
    .update(JSON.stringify(report))
    .digest("hex")
    .slice(0, 8);
  // Reuse exactly the M2 transformation, even when runs/ was gitignored.
  const tasks = generateTasks(prioritize(analyzeReport(report)));
  for (const t of tasks) {
    const { file } = sample(t);
    if (clean(readFileSync(join(root, file), "utf8")) !== sources.get(file))
      throw new Error(
        "Stale report for " + file + ". Rebuild the baseline first.",
      );
  }
  const priority = ["HIGH", "MEDIUM", "LOW"];
  tasks.sort(
    (a, b) => priority.indexOf(a.priority) - priority.indexOf(b.priority),
  );
  return { id, score, tasks, report };
}

export function compareReports(before: Report, after: Report, task: Task) {
  const a = index(before),
    b = index(after);
  if (
    a.sources.size !== b.sources.size ||
    [...a.sources].some(([f, s]) => b.sources.get(f) !== s)
  )
    throw new Error("Source changed between reports");
  if (
    a.records.size !== b.records.size ||
    [...a.records.keys()].some((k) => !b.records.has(k))
  )
    throw new Error("Mutation population changed; cannot compare");
  const file = sample(task).file;
  const matches = [...a.records].filter(
    ([key, m]) =>
      JSON.parse(key)[0] === file && String(m.id) === String(task.mutationId),
  );
  if (matches.length !== 1 || !pending(matches[0][1]))
    throw new Error("Target missing, ambiguous or already detected");
  const [key, was] = matches[0];
  const now = b.records.get(key)!;
  const tests = Object.entries(after.testFiles ?? {}).find(
    ([name]) => normalize(name) === candidateFile,
  )?.[1].tests;
  if (!tests?.length)
    throw new Error("Stryker did not discover the generated test");
  const killedByCandidate =
    now.killedBy?.some((id) => tests.some((t) => t.id === id)) ?? false;
  const regressions: string[] = [];
  for (const [fingerprint, original] of a.records) {
    const current = b.records.get(fingerprint)!;
    if (
      (detected(original) && !detected(current)) ||
      (original.status === "Killed" && current.status !== "Killed") ||
      (pending(original) && !pending(current) && !detected(current))
    )
      regressions.push(original.id);
  }
  const reason =
    now.status !== "Killed"
      ? "Target status: " + now.status
      : !killedByCandidate
        ? "No target kill attributed to the candidate"
        : regressions.length
          ? "Regression in other mutants"
          : b.score <= a.score
            ? "No score improvement"
            : "";
  return {
    status: reason ? ("REJECTED" as const) : ("ACCEPTED" as const),
    rejectionReason: reason,
    originalScore: a.score,
    updatedScore: b.score,
    improvement: b.score - a.score,
    targetBefore: was.status,
    targetAfter: now.status,
    targetMutationKilled: now.status === "Killed",
    killedByCandidate,
    regressionDetected: regressions.length > 0,
    regressions,
  };
}

// Reconcile stable source spans and replacements when Stryker renumbers mutants.
export function remaining(original: Report, current: Report, tasks: Task[]) {
  const from = index(original).records,
    to = index(current).records;
  return tasks.flatMap((t) => {
    const entry = [...from].find(
      ([key, m]) =>
        JSON.parse(key)[0] === normalize(t.sourceFile) &&
        String(m.id) === String(t.mutationId),
    );
    const m = entry && to.get(entry[0]);
    if (!m) throw Error("Missing fingerprint for " + t.taskId);
    return pending(m) ? [{ ...t, mutationId: m.id }] : [];
  });
}
