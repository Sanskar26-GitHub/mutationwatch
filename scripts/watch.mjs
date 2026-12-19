import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import os from "node:os";
import assert from "node:assert/strict";
import { createServer } from "node:http";
const file = fileURLToPath(import.meta.url),
  root = process.cwd(),
  runs = "runs/agents",
  out = "runs/quality";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const friend =
  read("package.json").scripts["agents:run"].includes("scripts/mw-live");
const lib = friend ? "scripts/mw-live" : "dist/src";
const cli = lib + "/cli/agents.js";
const uuid = /^[a-f0-9-]{36}$/;
function save(name, obj) {
  fs.mkdirSync(out, { recursive: true });
  const temp = out + "/" + randomUUID() + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(obj, null, 2));
  fs.renameSync(temp, out + "/" + name + ".json");
}
function history() {
  return (fs.existsSync(runs) ? fs.readdirSync(runs) : [])
    .filter(
      (id) => uuid.test(id) && fs.existsSync(runs + "/" + id + "/run.json"),
    )
    .map((id) => {
      const folder = runs + "/" + id + "/";
      const r = read(folder + "run.json");
      assert.equal(r.runId, id);
      const v = fs.existsSync(folder + "verification.json")
        ? read(folder + "verification.json")
        : {};
      return {
        id,
        task: r.taskId,
        status: r.status,
        mode: r.mode,
        updated: r.updated,
        baseline: r.baselineId,
        before: v.originalScore,
        after: v.updatedScore,
        target: v.targetAfter,
        regression: v.regressionDetected,
      };
    })
    .sort((a, b) => b.updated.localeCompare(a.updated));
}
function snapshot() {
  const rows = history();
  const sonar = fs.existsSync(out + "/sonar.json")
    ? read(out + "/sonar.json")
    : { state: "NOT_CONFIGURED" };
  save("dashboard", {
    schemaVersion: 1,
    generatedAt: new Date(),
    runs: rows,
    sonar,
  });
  console.log(
    "Dashboard data: runs/quality/dashboard.json | runs:",
    rows.length,
    "| Sonar:",
    sonar.state,
    sonar.gate ?? "",
  );
}
async function query(host, key, token) {
  if (!host || !key || !token)
    throw Error(
      "Set SONAR_HOST_URL, SONAR_PROJECT_KEY and SONAR_TOKEN locally",
    );
  const u = new URL(host);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    )
  )
    throw Error("Use an HTTPS server or local HTTP endpoint");
  async function get(route, params) {
    const url = new URL(u);
    url.pathname = url.pathname.replace(/\/$/, "") + "/api/" + route;
    url.search = new URLSearchParams(params);
    const r = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error("Sonar " + route + " HTTP " + r.status);
    return r.json();
  }
  const [q, m] = await Promise.all([
    get("qualitygates/project_status", { projectKey: key }),
    get("measures/component", {
      component: key,
      metricKeys:
        "coverage,duplicated_lines_density,ncloc,code_smells,bugs,vulnerabilities",
    }),
  ]);
  const gate = q.projectStatus?.status;
  if (
    !["OK", "WARN", "ERROR", "NONE"].includes(gate) ||
    m.component?.key !== key ||
    !Array.isArray(m.component.measures)
  )
    throw Error("Invalid Sonar response");
  const metrics = {};
  for (const { metric, value } of m.component.measures)
    if (
      typeof value === "string" &&
      value.trim() &&
      Number.isFinite(Number(value))
    )
      metrics[metric] = Number(value);
  if (!Object.keys(metrics).length)
    throw Error("No project measures available");
  return {
    state: "LIVE",
    key,
    gate,
    metrics,
    fetchedAt: new Date().toISOString(),
    scope: "Latest server project analysis, independent of candidate run",
  };
}
async function sonar() {
  try {
    const result = await query(
      process.env.SONAR_HOST_URL,
      process.env.SONAR_PROJECT_KEY,
      process.env.SONAR_TOKEN,
    );
    save("sonar", result);
    console.log(result);
    if (result.gate !== "OK") process.exitCode = 2;
  } catch (e) {
    save("sonar", { state: "UNAVAILABLE", at: new Date() });
    throw e;
  } finally {
    snapshot();
  }
}
async function check() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mw-recovery-"));
  try {
    for (const [stage, exit] of [
      ["interrupt", 37],
      ["continue", 0],
    ]) {
      const p = spawnSync(process.execPath, [file, stage, tmp], {
        stdio: "inherit",
        timeout: 30000,
      });
      assert.equal(p.status, exit);
    }
    assert.deepEqual(
      fs
        .readFileSync(tmp + "/calls", "utf8")
        .trim()
        .split(","),
      ["analysis", "generation", "verified"],
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const server = createServer((req, res) => {
    if (req.headers.authorization !== "Bearer local-test") {
      res.writeHead(401);
      return res.end();
    }
    res.end(
      JSON.stringify(
        req.url.includes("qualitygates")
          ? { projectStatus: { status: "ERROR" } }
          : {
              component: {
                key: "sample",
                measures: [{ metric: "coverage", value: "0" }],
              },
            },
      ),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const host = "http://127.0.0.1:" + server.address().port;
    const result = await query(host, "sample", "local-test");
    assert.equal(result.gate, "ERROR");
    assert.equal(result.metrics.coverage, 0);
    await assert.rejects(query(host, "sample", "wrong"), /401/);
    await assert.rejects(
      query("http://example.org", "sample", "fake"),
      /HTTPS/,
    );
  } finally {
    server.close();
  }
  save("selftest", {
    testedAt: new Date(),
    recovery: "PASS",
    omegaProcesses: 2,
    modelCalls: 0,
    verification: "simulated",
    sonar: "mock server checks passed",
  });
  console.log(
    "PASS: Omega resumed after process exit without repeating analysis or generation. Sonar API mock checks passed.",
  );
  snapshot();
}
async function probe(stage, dir) {
  const { executeTask, fixture } = await import(
    pathToFileURL(path.resolve(lib, "analyzer/workflow-orchestrator.js"))
  );
  const task = {
    taskId: "probe",
    mutationId: "probe",
    sourceFile: friend ? "src/sample/discount.ts" : "src/sample/shipping.ts",
    originalCode: "example",
    replacementCode: "{}",
    priority: "HIGH",
    priorityReason: "self-test",
  };
  const record = (s) => fs.appendFileSync(dir + "/calls", s);
  await executeTask(
    { dir, root, runId: "probe", task, baseline: {} },
    async (id, prompt) => {
      record(id + ",");
      return fixture(id, prompt);
    },
    stage === "continue",
    async (ctx, response) => {
      if (stage === "interrupt") process.exit(37);
      assert.equal(response, await fixture("generation", ""));
      record("verified");
      return {
        status: "REJECTED",
        taskId: task.taskId,
        rejectionReason: "offline recovery test",
      };
    },
  );
}
function guarded(cmd, args) {
  fs.mkdirSync(out, { recursive: true });
  const lock = out + "/agent.lock";
  if (fs.existsSync(lock)) {
    const { pid, host } = read(lock);
    if (host !== os.hostname() || !Number.isSafeInteger(pid) || pid <= 0)
      throw Error("Unknown lock owner");
    try {
      process.kill(pid, 0);
      throw Error("Runner already active");
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(
    lock,
    JSON.stringify({ pid: process.pid, host: os.hostname() }),
    { flag: "wx" },
  );
  try {
    if (cmd === "resume") {
      const id = args[0];
      if (!uuid.test(id)) throw Error("Specify one run UUID");
      const dir = runs + "/" + id + "/";
      const r = read(dir + "run.json");
      if (r.runId !== id || !["FAILED", "RUNNING"].includes(r.status))
        throw Error("Only interrupted runs can resume");
      const cp = read(dir + "checkpoint.json");
      if (!cp.state?.input || !Array.isArray(cp.completedNodeIds))
        throw Error("Invalid checkpoint");
      const hash = createHash("sha256")
        .update(JSON.stringify(read("reports/mutation/mutation.json")))
        .digest("hex")
        .slice(0, 8);
      if (hash !== r.baselineId) throw Error("Baseline changed");
      args = ["--run-id", id];
    }
    const env = { ...process.env };
    delete env.SONAR_TOKEN;
    const p = spawnSync(process.execPath, [cli, cmd, ...args], {
      stdio: "inherit",
      env,
    });
    process.exitCode = p.status ?? 1;
  } finally {
    fs.unlinkSync(lock);
    snapshot();
  }
}
const [command, ...args] = process.argv.slice(2);
try {
  switch (command) {
    case "interrupt":
    case "continue":
      await probe(command, args[0]);
      break;
    case "check":
      await check();
      break;
    case "sonar":
      await sonar();
      break;
    case "resume":
    case "run":
      guarded(command, args);
      break;
    case "report":
      snapshot();
      break;
    default:
      throw Error("Expected check, sonar, report, run or resume");
  }
} catch (e) {
  console.error("FAILED:", e.message);
  process.exitCode = 1;
}
