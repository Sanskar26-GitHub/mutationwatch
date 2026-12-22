const fs = require("node:fs"),
  path = require("node:path");
function verify() {
  const id = process.argv[2] || "shift-1797779442617-e3cdf5fa";
  if (!/^shift-[\w-]+$/.test(id)) throw Error("Invalid ID");
  const file = (n) =>
    fs.readFileSync(path.join("runs/nightshift", id, n), "utf8");
  const s = JSON.parse(file("shift.json"));
  if (s.shiftId !== id) throw Error("Shift mismatch");
  let bad = 0,
    last = 0,
    start = 0,
    longest = 0,
    gap = 0;
  const lifecycle = [],
    counts = {};
  for (const line of file("execution.jsonl").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      bad++;
      continue;
    }
    const t = Date.parse(e.at);
    if (!Number.isFinite(t) || e.shiftId !== id) {
      bad++;
      continue;
    }
    if (last) gap = Math.max(gap, t - last);
    last = t;
    if (
      [
        "START",
        "RESUME",
        "FAILED",
        "PAUSED",
        "STOPPED",
        "COMPLETED",
        "WORK_EXHAUSTED",
      ].includes(e.event)
    ) {
      lifecycle.push([e.event, new Date(t).toISOString()]);
      if (["START", "RESUME"].includes(e.event)) start = t;
      else {
        if (start) longest = Math.max(longest, t - start);
        start = 0;
      }
    }
  }
  const outcomes = [
    "ACCEPTED",
    "FAILED",
    "REJECTED",
    "CONTROL_PASS",
    "CONTROL_FAIL",
    "DETECTED",
    "SURVIVED",
    "OFFLINE_CHECKED",
  ];
  for (const v of Object.values(s.results)) {
    const key = outcomes.find((name) => name === v) ?? "OTHER";
    counts[key] = (counts[key] || 0) + 1;
  }
  const statuses = [
    "COMPLETED",
    "RUNNING",
    "FAILED",
    "STOPPED",
    "PAUSED",
    "WORK_EXHAUSTED",
  ];
  const numeric = (value) => (Number.isFinite(value) ? value : null);
  return JSON.stringify(
    {
      status: statuses.find((name) => name === s.status) ?? "UNKNOWN",
      activeHours: s.activeDurationMs / 3600000,
      baseline: numeric(s.originalScore),
      finalScore: numeric(s.currentScore),
      counts,
      lifecycle,
      longestClosedSegmentHours: longest / 3600000,
      maxEventGapSeconds: gap / 1000,
      invalidLogLines: bad,
    },
    null,
    2,
  );
}
try {
  const summary = verify();
  const folder = fs.mkdtempSync(
    path.join(require("node:os").homedir(), "MutationWatch-verification-"),
  );
  fs.writeFileSync(path.join(folder, "summary.json"), summary, {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Summary saved in your home folder under MutationWatch-verification-*.");
} catch {
  console.error("Unable to verify shift.");
  process.exitCode = 1;
}
