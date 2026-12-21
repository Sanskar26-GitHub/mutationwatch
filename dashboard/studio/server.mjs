import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
const port = Number(process.env.MW_VIEW_PORT || 4180),
  root = process.cwd();
const safe = /^(?:TASK|QUALITY)-[a-f0-9]{8,64}$/;
function read(name, text = false, max = 32000000) {
  try {
    let p = root;
    for (const part of name.split("/")) {
      if (!part || part === ".." || part.includes("\\")) return;
      p = path.join(p, part);
      if (fs.lstatSync(p).isSymbolicLink()) return;
    }
    const stat = fs.statSync(p);
    if (!stat.isFile() || stat.size > max) return;
    const s = fs.readFileSync(p, "utf8");
    return text ? s : JSON.parse(s);
  } catch {
    return;
  }
}
function shifts() {
  const list = [];
  for (const mode of ["live", "offline"]) {
    const dir = "runs/nightshift" + (mode === "live" ? "" : "-offline");
    if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) continue;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || !/^shift-[\w-]+$/.test(d.name)) continue;
      const s = read(dir + "/" + d.name + "/shift.json");
      if (s?.shiftId === d.name && s.mode === mode)
        list.push({ dir: dir + "/" + d.name, s });
    }
  }
  return list.sort((a, b) =>
    a.s.mode === b.s.mode
      ? b.s.lastUpdated - a.s.lastUpdated
      : a.s.mode === "live"
        ? -1
        : 1,
  );
}
function pick(o, keys) {
  return Object.fromEntries(
    keys
      .split(" ")
      .filter((k) => ["string", "number", "boolean"].includes(typeof o?.[k]))
      .map((k) => [k, o[k]]),
  );
}
function api(u) {
  const list = shifts();
  const items = list.map(({ s }) => pick(s, "shiftId mode status lastUpdated"));
  const entry = u.searchParams.has("id")
    ? list.find(({ s }) => s.shiftId === u.searchParams.get("id"))
    : list[0];
  if (!entry) return { items };
  const { dir, s } = entry;
  const task = u.searchParams.get("task");
  const results = s.results ?? {};
  if (task) {
    if (
      !safe.test(task) ||
      !(Object.hasOwn(results, task) || s.currentTaskId === task)
    )
      return {};
    const p = dir + "/tasks/" + task + "/";
    const v = read(p + "verification.json"),
      o = read(p + "observation.json");
    return {
      task,
      status: results[task] || "IN PROGRESS",
      proof: s.proofs?.[task],
      ...pick(
        v,
        "sourceFile mutationId targetBefore targetAfter originalScore updatedScore testsPassed regressionDetected rejectionReason",
      ),
      candidate: read(p + "candidate.test.ts", true, 40000),
      observation: o && {
        total: o.total,
        elapsedMs: o.elapsedMs,
        failed: o.failed,
        masked: o.masked,
        edits: o.job?.edits,
      },
      workflow: (read(p + "execution.jsonl", true, 2000000) || "")
        .split("\n")
        .flatMap((line) => {
          try {
            return [pick(JSON.parse(line), "at kind event node status")];
          } catch {
            return [];
          }
        })
        .slice(-20),
    };
  }
  const sonar =
    read("runs/quality/sonar.json") ??
    read("runs/quality/dashboard.json")?.sonar;
  const log = read(dir + "/execution.jsonl", true);
  const history = [],
    events = [],
    scores = [],
    times = new Map();
  let unreadable = 0;
  for (const line of (log || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (
        [
          "START",
          "RESUME",
          "PAUSED",
          "STOPPED",
          "FAILED",
          "COMPLETED",
          "WORK_EXHAUSTED",
        ].includes(e.event)
      )
        history.push(pick(e, "at event activeMs"));
      if (e.id) times.set(e.id, e.at);
      if (e.event === "RESULT" && Number.isFinite(e.score))
        scores.push(pick(e, "id at score status"));
      if (
        e.event !== "HEARTBEAT" &&
        !(e.event === "ATTEMPT" && e.category === "QUALITY")
      )
        events.push(
          pick(e, "event id at status masked order attempt elapsedMs"),
        );
    } catch {
      unreadable++;
    }
  }
  const rows = [],
    counts = Object.create(null);
  let generations = 0,
    checks = 0,
    mutations = 0;
  for (const [id, status] of Object.entries(results)) {
    if (!safe.test(id) || typeof status !== "string") continue;
    const quality = id.startsWith("QUALITY-");
    if (quality) checks++;
    else {
      mutations++;
      if (read(dir + "/tasks/" + id + "/generation.json") != null)
        generations++;
    }
    const v = quality
      ? null
      : read(dir + "/tasks/" + id + "/verification.json");
    rows.push({
      id,
      status,
      at: times.get(id),
      type: quality ? "Interaction" : "Mutation",
      ...pick(
        v,
        "sourceFile mutationId testsPassed targetBefore targetAfter originalScore updatedScore",
      ),
    });
    counts[status] = (counts[status] || 0) + 1;
  }
  return {
    items,
    shift: pick(
      s,
      "shiftId mode status startTime endTime activeDurationMs lastHeartbeat lastUpdated baselineId originalScore currentScore currentTaskId commit",
    ),
    generations,
    hours: s.config?.durationHours,
    counts,
    checks,
    mutations,
    rows: rows.reverse(),
    scores,
    history,
    captured: Date.now(),
    events: events.slice(-40).reverse(),
    unreadable,
    logMissing: !log,
    sonar: {
      ...pick(sonar, "key state gate fetchedAt"),
      metrics: pick(
        sonar?.metrics,
        "bugs vulnerabilities code_smells coverage duplicated_lines_density ncloc",
      ),
    },
  };
}
if (!fs.existsSync("runs"))
  throw Error("Start from the MutationWatch project root");
createServer((req, res) => {
  const stop = (code) => {
    res.writeHead(code);
    res.end();
  };
  if (
    req.method !== "GET" ||
    req.headers.host !== "127.0.0.1:" + port ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return stop(403);
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  try {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname === "/api") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify(api(u)));
    }
    const asset = new Map([
      ["/", ["index.html", "text/html"]],
      ["/app.js", ["app.js", "text/javascript"]],
      ["/style.css", ["style.css", "text/css"]],
    ]).get(u.pathname);
    if (!asset) return stop(404);
    res.setHeader("Content-Type", asset[1] + "; charset=utf-8");
    res.end(fs.readFileSync(new URL(asset[0], import.meta.url)));
  } catch {
    stop(500);
  }
}).listen(port, "127.0.0.1", () =>
  console.log("MutationWatch • read-only • http://127.0.0.1:" + port),
);
