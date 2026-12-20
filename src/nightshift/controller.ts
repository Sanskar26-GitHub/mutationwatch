import type { ShiftState, ShiftConfig, ShiftStatus } from "./types.js";
import * as fs from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import {
  loadBaseline,
  remaining,
  type Report,
} from "../analyzer/report-check.js";
import { executeTask, live } from "../analyzer/workflow-orchestrator.js";
import { saveJson, logExecution } from "../analyzer/logger.js";
import { renderCandidate } from "../analyzer/candidate.js";
import type { Context } from "../analyzer/verifier.js";
import type { Task } from "../analyzer/task-generator.js";

export const json = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
export type State = ShiftState & {
  version: 2;
  mode: "offline" | "live";
  results: Record<string, string>;
  reason?: string;
  proofs: Record<string, string>;
};
export const safe = (id: string) => {
  if (!/^shift-[a-zA-Z0-9-]{1,80}$/.test(id)) throw Error("Invalid shift id");
  return id;
};
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function acquire(folder: string) {
  fs.mkdirSync(folder, { recursive: true });
  const lock = join(folder, "shift.lock");
  if (fs.existsSync(lock)) {
    const { pid, host } = json(lock);
    if (host !== hostname() || !Number.isSafeInteger(pid) || pid <= 0)
      throw Error("Unknown lock owner");
    try {
      process.kill(pid, 0);
      throw Error("Another shift is active");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
    }
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(
    lock,
    JSON.stringify({ host: hostname(), pid: process.pid }),
    { flag: "wx" },
  );
  return () => fs.unlinkSync(lock);
}
export function example(task: Task) {
  const item = task.sourceFile.endsWith("shipping.ts")
    ? { args: [100, "overnight"], throws: "Unsupported shipping type" }
    : task.sourceFile.endsWith("order.ts")
      ? {
          args: [{ quantity: 0, unitPrice: 10 }, "standard"],
          throws: "Invalid quantity",
        }
      : { args: [1000], expected: 100 };
  return JSON.stringify({ cases: [item] });
}
async function work(ctx: Context, offline: boolean, resume: boolean) {
  if (!offline) return executeTask(ctx, live, resume);
  // Simulate verification only. No model, shell, fake kills or scored changes.
  return executeTask(
    ctx,
    async (id) =>
      id === "generation" ? example(ctx.task) : "Offline schema check",
    resume,
    async (scope, answer) => {
      renderCandidate(scope.task, answer);
      const result = {
        status: "REJECTED" as const,
        taskId: scope.task.taskId,
        sourceFile: scope.task.sourceFile,
        mutationId: scope.task.mutationId,
        rejectionReason: "OFFLINE: no measurement",
        originalScore: 0,
        updatedScore: 0,
        improvement: 0,
        targetBefore: "unknown",
        targetAfter: "unknown",
        targetMutationKilled: false,
        killedByCandidate: false,
        regressionDetected: false,
        regressions: [],
        testsPassed: 0,
        reportPath: "",
      };
      saveJson(scope.dir, "verification.json", result);
      return result;
    },
  );
}
export class NightShiftController {
  readonly dir: string;
  constructor(
    readonly id: string,
    readonly config: ShiftConfig,
    readonly offline = false,
    readonly root = process.cwd(),
    readonly worker = work,
  ) {
    this.dir = resolve(
      root,
      "runs",
      offline ? "nightshift-offline" : "nightshift",
      safe(id),
    );
  }
  status(): State {
    const s = json(join(this.dir, "shift.json"));
    if (
      s.version !== 2 ||
      s.shiftId !== this.id ||
      s.mode !== (this.offline ? "offline" : "live")
    )
      throw Error("Incompatible shift");
    return s;
  }
  request(command: "pause" | "stop") {
    if (this.status().status !== "RUNNING")
      throw Error("Only running shifts accept requests");
    saveJson(this.dir, "control.json", { command });
  }
  async run(resume = false) {
    const unlock = acquire(resolve(this.root, "runs", "quality"));
    try {
      return await this.loop(resume);
    } finally {
      unlock();
    }
  }
  private async loop(resume: boolean) {
    const base = loadBaseline(this.root),
      now = Date.now();
    if (!resume && fs.existsSync(this.dir)) throw Error("Shift already exists");
    const s: State = resume
      ? this.status()
      : {
          version: 2,
          shiftId: this.id,
          mode: this.offline ? "offline" : "live",
          status: "CREATED",
          config: this.config,
          startTime: now,
          lastUpdated: now,
          lastHeartbeat: now,
          activeDurationMs: 0,
          completedTasks: [],
          failedTasks: [],
          acceptedTasks: [],
          rejectedTasks: [],
          attemptCounts: {},
          acceptedTests: [],
          originalScore: base.score,
          currentScore: base.score,
          baselineId: base.id,
          results: {},
          proofs: {},
        };
    if (resume && !["RUNNING", "PAUSED", "FAILED"].includes(s.status))
      throw Error("Shift is terminal");
    if (base.id !== s.baselineId) throw Error("Baseline changed");
    const events = (event: string, extra = {}) =>
      logExecution(this.dir, { event, mode: s.mode, ...extra });
    let last = Date.now();
    const tick = () => {
      const t = Date.now();
      s.activeDurationMs += Math.max(0, t - last);
      last = t;
      s.lastHeartbeat = s.lastUpdated = t;
    };
    const persist = () => {
      tick();
      saveJson(this.dir, "shift.json", s);
    };
    const finish = (status: ShiftStatus, reason: string) => {
      s.status = status;
      s.reason = reason;
      s.endTime = Date.now();
      persist();
      events(status, { reason });
      return s;
    };
    const control = join(this.dir, "control.json");
    const boundary = () => {
      tick();
      if (fs.existsSync(control)) {
        const { command } = json(control);
        const result = finish(
          command === "pause" ? "PAUSED" : "CANCELLED",
          command,
        );
        fs.unlinkSync(control);
        return result;
      }
      if (s.activeDurationMs >= s.config.durationHours * 3600000)
        return finish("COMPLETED", "Duration limit");
      if (s.completedTasks.length + s.failedTasks.length >= s.config.maxTasks)
        return finish("COMPLETED", "Task limit");
    };
    s.status = "RUNNING";
    delete s.endTime;
    delete s.reason;
    persist();
    events(resume ? "RESUME" : "START");
    const timer = setInterval(persist, 5000);
    try {
      const prior: string[] = [];
      let baseline: Report = base.report;
      for (const id of s.acceptedTasks) {
        if (!base.tasks.some((t) => t.taskId === id))
          throw Error("Unknown accepted task");
        const src = fs.readFileSync(
          join(this.dir, "accepted", id + ".test.ts"),
          "utf8",
        );
        const report = fs.readFileSync(
          join(this.dir, "tasks", id, "mutation-after.json"),
          "utf8",
        );
        if (digest(src + report) !== s.proofs[id])
          throw Error("Accepted evidence changed");
        prior.push(src);
        baseline = JSON.parse(report);
      }
      for (;;) {
        const terminal = boundary();
        if (terminal) return terminal;
        const queue = remaining(base.report, baseline, base.tasks).filter(
          (t) => !Object.hasOwn(s.results, t.taskId),
        );
        const task = s.currentTaskId
          ? queue.find((t) => t.taskId === s.currentTaskId)
          : queue[0];
        if (!task && s.currentTaskId) throw Error("Interrupted task missing");
        if (!task) return finish("WORK_EXHAUSTED", "No eligible tasks");
        const id = task.taskId,
          dir = join(this.dir, "tasks", id);
        const runId = s.currentRunId ?? randomUUID();
        const ctx = { root: this.root, dir, runId, task, baseline, prior };
        s.currentRunId = runId;
        s.currentTaskId = id;
        s.attemptCounts[id] = (s.attemptCounts[id] ?? 0) + 1;
        fs.mkdirSync(dir, { recursive: true });
        persist();
        events("ATTEMPT", { id, runId, attempt: s.attemptCounts[id] });
        let result: Awaited<ReturnType<typeof work>> | undefined;
        try {
          result = await this.worker(
            ctx,
            this.offline,
            fs.existsSync(join(dir, "checkpoint.json")),
          );
        } catch (e) {
          const message = String(e).slice(0, 650);
          events("ERROR", { id, message });
          if (
            /429|rate.limit|resource_exhausted|ETIMEDOUT|ECONNRESET/i.test(
              message,
            ) &&
            s.attemptCounts[id] <= s.config.retryLimit
          ) {
            const until =
              Date.now() + Math.min(120000, 60000 * s.attemptCounts[id]);
            while (Date.now() < until) {
              const stop = boundary();
              if (stop) return stop;
              await delay(1000);
            }
            continue;
          }
          s.failedTasks.push(id);
          s.results[id] = "FAILED";
          console.error(id, message);
        }
        if (result) {
          if (result.taskId !== id) throw Error("Result task mismatch");
          if (result.status === "ACCEPTED") {
            if (
              this.offline ||
              !result.killedByCandidate ||
              result.regressionDetected ||
              !(result.updatedScore > s.currentScore) ||
              result.originalScore !== s.currentScore
            )
              throw Error("Invalid acceptance");
            const src = fs.readFileSync(join(dir, "candidate.test.ts"), "utf8"),
              report = fs.readFileSync(
                join(dir, "mutation-after.json"),
                "utf8",
              );
            baseline = JSON.parse(report);
            prior.push(src);
            fs.mkdirSync(join(this.dir, "accepted"), { recursive: true });
            fs.writeFileSync(join(this.dir, "accepted", id + ".test.ts"), src);
            s.proofs[id] = digest(src + report);
            s.acceptedTests.push(id + ".test.ts");
            s.acceptedTasks.push(id);
            s.currentScore = result.updatedScore;
          } else if (!this.offline) s.rejectedTasks.push(id);
          s.results[id] = this.offline ? "OFFLINE_CHECKED" : result.status;
          s.completedTasks.push(id);
        }
        delete s.currentTaskId;
        delete s.currentRunId;
        persist();
        console.log(id, s.results[id]);
        events("RESULT", { id, status: s.results[id], score: s.currentScore });
      }
    } catch (e) {
      finish("FAILED", String(e).slice(0, 500));
      throw e;
    } finally {
      clearInterval(timer);
    }
  }
}
