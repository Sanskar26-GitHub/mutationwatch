const fs = require("node:fs"),
  path = require("node:path");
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
    lifecycle.push([e.event, e.at]);
    if (["START", "RESUME"].includes(e.event)) start = t;
    else {
      if (start) longest = Math.max(longest, t - start);
      start = 0;
    }
  }
}
for (const v of Object.values(s.results)) counts[v] = (counts[v] || 0) + 1;
console.log(
  JSON.stringify(
    {
      id,
      status: s.status,
      reason: s.reason,
      activeHours: s.activeDurationMs / 3600000,
      baseline: s.originalScore,
      finalScore: s.currentScore,
      counts,
      lifecycle,
      longestClosedSegmentHours: longest / 3600000,
      maxEventGapSeconds: gap / 1000,
      invalidLogLines: bad,
    },
    null,
    2,
  ),
);
