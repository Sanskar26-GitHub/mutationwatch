import { vi, test, expect, afterEach } from "vitest";
import {
  NightShiftController,
  acquire,
  safe,
} from "../../src/nightshift/controller.js";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});
function setup() {
  const root = mkdtempSync(join(tmpdir(), "mw-control-"));
  roots.push(root);
  const f = "src/sample/discount.ts",
    source = readFileSync(f, "utf8");
  for (const dir of ["src/sample", "reports/mutation", "tests/sample"])
    mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, f), source);
  writeFileSync(join(root, "tests/sample/discount.test.ts"), "");
  writeFileSync(
    join(root, "reports/mutation/mutation.json"),
    JSON.stringify({
      files: {
        [f]: {
          source,
          mutants: [1, 2, 3].map((i) => ({
            id: String(i),
            status: "Survived",
            replacement: String(i),
            mutatorName: "ConditionalExpression",
            location: {
              start: { line: 2, column: 3 },
              end: { line: 2, column: 5 },
            },
          })),
        },
      },
    }),
  );
  return root;
}
const cfg = { durationHours: 1, maxTasks: 2, retryLimit: 0 };
test("runs exactly two distinct tasks through offline Omega", async () => {
  const root = setup();
  const s = await new NightShiftController(
    "shift-test",
    { ...cfg, maxTasks: 2 },
    true,
    root,
  ).run();
  expect(s.completedTasks.length).toBe(2);
  expect(s.failedTasks).toEqual([]);
  expect(s.status).toBe("COMPLETED");
  expect(s.acceptedTasks).toEqual([]);
});
test("failed attempts consume the distinct task limit", async () => {
  const s = await new NightShiftController(
    "shift-test",
    cfg,
    true,
    setup(),
    async () => {
      throw Error("invalid candidate");
    },
  ).run();
  expect(s.failedTasks.length).toBe(2);
  expect(s.status).toBe("FAILED");
  expect(s.completedTasks).toEqual([]);
});
for (const op of ["stop", "pause"] as const)
  test(op + " persists across controllers", async () => {
    const root = setup(),
      other = new NightShiftController("shift-test", cfg, true, root);
    const s = await new NightShiftController(
      "shift-test",
      cfg,
      true,
      root,
      async () => {
        other.request(op);
        throw Error("injected failure");
      },
    ).run();
    expect(s.status).toBe(op === "stop" ? "CANCELLED" : "PAUSED");
    if (op === "pause") {
      const resumed = await other.run(true);
      expect(resumed.completedTasks.length).toBe(1);
      expect(resumed.completedTasks).not.toContain(s.failedTasks[0]);
    } else await expect(other.run(true)).rejects.toThrow("terminal");
  });
test("runs until duration exhausted", async () => {
  const root = setup();
  let now = 1000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  try {
    const controller = new NightShiftController(
      "shift-time",
      { ...cfg, durationHours: 1 },
      true,
      root,
      async () => {
        now += 3600000;
        throw Error("interrupted verification");
      },
    );
    const s = await controller.run();
    expect(s.failedTasks).toHaveLength(1);
    expect(s.reason).toContain("Duration limit");
    expect(s.status).toBe("FAILED");
  } finally {
    clock.mockRestore();
  }
});
test("successful duration boundary preserves the offline score", async () => {
  let now = 0;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  try {
    const c = new NightShiftController(
      "shift-clock",
      cfg,
      true,
      setup(),
      async (ctx, offline, resume) => {
        const real = new NightShiftController(
          "shift-other",
          cfg,
          true,
          ctx.root,
        );
        const r = await real.worker(ctx, offline, resume);
        now += 3600000;
        return r;
      },
    );
    const s = await c.run();
    expect(s.status).toBe("COMPLETED");
    expect(s.reason).toBe("Duration limit");
    expect(s.completedTasks).toHaveLength(1);
    expect(s.currentScore).toBe(s.originalScore);
  } finally {
    clock.mockRestore();
  }
});
test("real exhaustion before duration is explicit", async () => {
  const s = await new NightShiftController(
    "shift-empty",
    { ...cfg, maxTasks: 9 },
    true,
    setup(),
  ).run();
  expect(s.completedTasks).toHaveLength(3);
  expect(s.status).toBe("WORK_EXHAUSTED");
});
test("read only status never creates missing shifts", () =>
  expect(() =>
    new NightShiftController("shift-test", cfg, true, setup()).status(),
  ).toThrow());
test("blocks path traversal", () => expect(() => safe("../x")).toThrow());
test("exclusive writer", () => {
  const dir = setup();
  const release = acquire(dir);
  expect(() => acquire(dir)).toThrow("active");
  release();
});
