import { expect, test } from "vitest";
import { discover } from "../../src/nightshift/interactions.js";
import { loadBaseline } from "../../src/analyzer/report-check.js";
test("audit controls precede cross-module experiments and duplicates collapse", () => {
  const root = process.cwd(),
    { report } = loadBaseline(root);
  const jobs = discover(root, report);
  expect(jobs[0].edits).toEqual([]);
  expect(new Set(jobs.map((j) => j.edits.length))).toEqual(
    new Set([0, 1, 2, 3]),
  );
  expect(new Set(jobs.map((j) => j.taskId)).size).toBe(jobs.length);
  const files = Object.values(report.files);
  for (const f of files) f.mutants.push(...f.mutants);
  expect(discover(root, report).map((j) => j.taskId)).toEqual(
    jobs.map((j) => j.taskId),
  );
});
test("a stale sample blocks experiments", () => {
  const root = process.cwd(),
    { report } = loadBaseline(root);
  Object.values(report.files)[0].source += " "; // deliberate source drift
  expect(() => discover(root, report)).toThrow("Stale");
});
test("same-module pairs have disjoint descending spans and linked triples involve order", () => {
  const root = process.cwd(),
    jobs = discover(root, loadBaseline(root).report);
  const pairs = jobs.filter(
    (j) => j.edits.length >= 2 && j.edits[0].name === j.edits[1].name,
  );
  expect(pairs.some((j) => j.edits.length === 2)).toBe(true);
  expect(pairs.some((j) => j.edits.length === 3)).toBe(true);
  expect(
    pairs.every(
      ({ edits: [late, early, peer] }) =>
        early.end <= late.start &&
        (!peer ||
          (late.name !== peer.name &&
            [late.name, peer.name].includes("order"))),
    ),
  ).toBe(true);
});
