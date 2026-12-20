import { parseArgs } from "node:util";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { NightShiftController, json } from "./controller.js";
async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const { values: v } = parseArgs({
    args,
    options: {
      limit: { type: "string" },
      "duration-hours": { type: "string" },
      "retry-limit": { type: "string" },
      "shift-id": { type: "string" },
      offline: { type: "boolean" },
    },
  });
  if (!["start", "resume", "pause", "stop", "status"].includes(cmd))
    throw Error("Unknown command");
  const offline = v.offline ?? false;
  const folder = join("runs", offline ? "nightshift-offline" : "nightshift");
  const config = {
    durationHours: Number(v["duration-hours"] ?? 6),
    maxTasks: Number(v.limit ?? 100),
    retryLimit: Number(v["retry-limit"] ?? 2),
  };
  if (
    !Number.isFinite(config.durationHours) ||
    config.durationHours <= 0 ||
    config.durationHours > 24 ||
    !Number.isSafeInteger(config.maxTasks) ||
    config.maxTasks < 1 ||
    !Number.isSafeInteger(config.retryLimit) ||
    config.retryLimit < 0 ||
    config.retryLimit > 5
  )
    throw Error("Invalid limit, duration or retry count");
  if (cmd !== "start" && (v.limit || v["duration-hours"] || v["retry-limit"]))
    throw Error("Only start accepts configuration");
  const id =
    v["shift-id"] ??
    (cmd === "start"
      ? "shift-" + Date.now() + "-" + randomUUID().slice(0, 8)
      : undefined);
  if (!id && cmd !== "status")
    throw Error("Supply --shift-id shift-... and --offline for offline shifts");
  const selected =
    id ??
    (existsSync(folder)
      ? readdirSync(folder)
          .filter(
            (n) =>
              /^shift-\d+-[a-f0-9]{8}$/.test(n) &&
              existsSync(join(folder, n, "shift.json")),
          )
          .sort()
          .at(-1)
      : undefined);
  if (!selected) throw Error("No shift found for this mode");
  const c = new NightShiftController(selected, config, offline);
  if (cmd === "status") {
    console.log(c.status());
    return;
  }
  if (cmd === "stop" || cmd === "pause") {
    c.request(cmd);
    console.log("Requested", cmd, selected);
    return;
  }
  console.log(
    offline ? "OFFLINE simulated verification" : "LIVE",
    selected,
    join(c.dir, "shift.json"),
  );
  const s = await c.run(cmd === "resume");
  console.log(
    s.status,
    s.reason,
    "processed",
    Object.keys(s.results).length,
    "failed",
    s.failedTasks.length,
    "active ms",
    s.activeDurationMs,
  );
  if (s.failedTasks.length || s.status === "FAILED") process.exitCode = 1;
}
main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exitCode = 1;
});
