import fs from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";

const base = "runs/agents",
  nightshiftBase = "runs/nightshift",
  local = (p) => new URL(p, import.meta.url);

function read(p, raw = false) {
  try {
    if (fs.lstatSync(p).isSymbolicLink() || fs.statSync(p).size > 4000000)
      return null;
    const s = fs.readFileSync(p, "utf8");
    return raw ? s : JSON.parse(s);
  } catch {
    return null;
  }
}

export function data() {
  const sonar =
    read("runs/quality/sonar.json") ??
    read("runs/quality/dashboard.json")?.sonar;
  
  const rows = [];
  let skipped = 0;

  // Existing runs
  for (const e of fs.existsSync(base)
    ? fs.readdirSync(base, { withFileTypes: true })
    : []) {
    if (!e.isDirectory() || !/^[-a-f0-9]{36}$/.test(e.name)) continue;
    const dir = base + "/" + e.name + "/",
      r = read(dir + "run.json");
    if (!r || r.runId !== e.name) {
      skipped++;
      continue;
    }
    const v = read(dir + "verification.json") || {};
    const events = [];
    for (const line of (read(dir + "execution.jsonl", true) || "").split(
      "\n",
    )) {
      try {
        const { node, at, kind, status } = JSON.parse(line);
        if (node && kind.startsWith("workflow.step."))
          events.push({ node, at, kind, status });
      } catch {}
    }
    rows.push({
      id: r.runId,
      task: r.taskId,
      mode: r.mode,
      status: r.status,
      updated: r.updated,
      baseline: r.baselineId,
      file: v.sourceFile,
      mutation: v.mutationId,
      before: v.originalScore,
      after: v.updatedScore,
      from: v.targetBefore,
      to: v.targetAfter,
      tests: v.testsPassed,
      regression: v.regressionDetected,
      reason: v.rejectionReason || r.reason,
      events,
      candidate: read(dir + "candidate.test.ts", true)?.slice(0, 20000),
    });
  }

  // Night Shift runs
  const nightshifts = [];
  for (const e of fs.existsSync(nightshiftBase)
    ? fs.readdirSync(nightshiftBase, { withFileTypes: true })
    : []) {
    if (!e.isDirectory()) continue;
    const dir = nightshiftBase + "/" + e.name + "/",
      r = read(dir + "shift.json");
    if (r) {
      nightshifts.push(r);
    }
  }

  return {
    rows: rows.sort((a, b) =>
      String(b.updated).localeCompare(String(a.updated)),
    ),
    nightshifts: nightshifts.sort((a, b) =>
      b.lastUpdated - a.lastUpdated,
    ),
    sonar,
    skipped,
  };
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.MW_PORT || 4173);
  const routes = {
    "/": "index.html",
    "/style.css": "style.css",
    "/app.js": "app.js",
  };
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    if (
      req.headers.host !== "127.0.0.1:" + port ||
      req.method !== "GET" ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.writeHead(403);
      return res.end();
    }
    try {
      if (req.url === "/api") {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify(data()));
      }
      if (!Object.hasOwn(routes, req.url)) {
        res.writeHead(404);
        return res.end();
      }
      res.setHeader(
        "Content-Type",
        {
          "/": "text/html",
          "/style.css": "text/css",
          "/app.js": "text/javascript",
        }[req.url] + "; charset=utf-8",
      );
      res.end(fs.readFileSync(local(routes[req.url])));
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  server.on("error", (e) => {
    console.error(e.code, "Set $env:MW_PORT to a free port.");
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () =>
    console.log(
      "MutationWatch  http://127.0.0.1:" + port + "   |   Ctrl+C to stop",
    ),
  );
}
