import {
  AgentWorkflowRunner,
  createOmega,
  defineWorkflow,
  inputStep,
  tool,
  toolStep,
} from "@future-agi/omega-core";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import * as fs from "node:fs";
import { logExecution, saveJson } from "../analyzer/logger.js";
import { prepareWorkspace } from "../analyzer/verifier.js";
import type { Report } from "../analyzer/report-check.js";
const exec = promisify(execFile);
const read = (p: string) => fs.readFileSync(p, "utf8").replaceAll("\r\n", "\n");
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 24);
const modules = ["discount", "shipping", "order"];
// Only supported Stryker replacement expressions from this educational fixture.
const allowed = new Set<string>([
  "true",
  "false",
  "amount < 0 && !Number.isFinite(amount)",
  "amount <= 0",
  "amount >= 0",
  "Number.isFinite(amount)",
  "{}",
  '""',
  "amount <= 1000",
  "amount >= 1000",
  "amount <= 5000",
  "amount >= 5000",
  "Math.round(amount * 0.1 * 100) * 100",
  "amount * 0.1 / 100",
  "amount / 0.1",
  "Math.round(amount * 0.2 * 100) * 100",
  "amount * 0.2 / 100",
  "amount / 0.2",
  "type !== 'standard'",
  "amount > 2000",
  "amount < 2000",
  "!Number.isInteger(order.quantity) && order.quantity <= 0",
  "Number.isInteger(order.quantity)",
  "order.quantity < 0",
  "order.quantity > 0",
  "order.unitPrice <= 0 && !Number.isFinite(order.unitPrice)",
  "order.unitPrice < 0",
  "order.unitPrice > 0",
  "Number.isFinite(order.unitPrice)",
  "order.quantity / order.unitPrice",
  "subtotal + discount",
  "discountedSubtotal - shipping",
  "Math.round(subtotal * 100) * 100",
  "subtotal / 100",
  "Math.round(total * 100) * 100",
  "total / 100",
]);
type Edit = {
  name: string;
  start: number;
  end: number;
  replacement: string;
  key: string;
};
export type Job = { taskId: string; edits: Edit[] };
export function discover(root: string, report: Report) {
  const groups = modules.map((name) => {
    const path = "src/sample/" + name + ".ts";
    const entry = Object.entries(report.files).find(
      ([k]) => k.replaceAll("\\", "/").replace(/^\.\//, "") === path,
    )?.[1];
    const source = read(join(root, path));
    if (!entry || entry.source.replaceAll("\r\n", "\n") !== source)
      throw Error("Stale interaction source " + path);
    const lines = source.split("\n");
    function offset({ line, column }: { line: number; column: number }) {
      if (
        !Number.isInteger(line) ||
        !Number.isInteger(column) ||
        line < 1 ||
        line > lines.length ||
        column < 1 ||
        column > lines[line - 1].length + 1
      )
        throw Error("Invalid mutant location");
      return (
        lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0) +
        column -
        1
      );
    }
    const unique = new Map<string, Edit>();
    for (const m of entry.mutants) {
      if (
        !["Killed", "Survived", "NoCoverage"].includes(m.status) ||
        !allowed.has(m.replacement)
      )
        continue;
      const start = offset(m.location.start),
        end = offset(m.location.end);
      if (end <= start) throw Error("Empty or reversed span");
      const changed =
        source.slice(0, start) + m.replacement + source.slice(end);
      if (changed === source) continue;
      const key = hash([name, changed]);
      unique.set(key, { name, start, end, replacement: m.replacement, key });
    }
    return [...unique.values()];
  });
  const jobs: Job[] = [];
  function add(edits: Edit[]) {
    jobs.push({ taskId: "QUALITY-" + hash(edits.map((e) => e.key)), edits });
  }
  add([]);
  for (const g of groups) for (const a of g) add([a]);
  for (const [i, g] of groups.entries())
    for (const h of groups.slice(i + 1))
      for (const a of g) for (const b of h) add([a, b]);
  // Also measure masking within a function. Apply later spans first so
  // length-changing replacements cannot shift the earlier coordinates.
  const pairs: [Edit, Edit][] = [];
  for (const group of groups) {
    for (const late of group)
      for (const early of group) {
        if (early.end > late.start) continue;
        pairs.push([late, early]);
        add([late, early]);
      }
  }
  // Couple two faults on the order path with a third in its caller/callee.
  // Discount and shipping are siblings, so exclude sibling-only triples.
  const linked: Edit[][] = [];
  for (const [late, early] of pairs) {
    const peers =
      late.name === "order" ? [...groups[0], ...groups[1]] : groups[2];
    for (const peer of peers) linked.push([late, early, peer]);
  }
  const cross: Edit[][] = [];
  for (const a of groups[0])
    for (const b of groups[1]) for (const c of groups[2]) cross.push([a, b, c]);
  for (let i = 0; i < Math.max(linked.length, cross.length); i++) {
    if (linked[i]) add(linked[i]);
    if (cross[i]) add(cross[i]);
  }
  return jobs;
}
// Domain checks are separate from the primary mutation score.
const probes = `import {test,expect} from 'vitest'
import {processOrder} from '../../src/sample/order'
for(const [price,discount,fee] of [[999.99,0,100],[1000,100,100],[2222.21,222.22,100],[2222.23,222.22,0],[4999.99,500,0],[5000,1000,0]]){
 for(const method of ['express','standard'] as const){
 test(method+' price '+price,()=>{
 const shipping=method==='express'?250:fee
 expect(processOrder({quantity:1,unitPrice:price},method)).toEqual({subtotal:price,discount,shipping,total:Math.round((price-discount+shipping)*100)/100})
 })
 }
}
test('split quantity',()=>expect(processOrder({quantity:2,unitPrice:2500},'standard')).toEqual(processOrder({quantity:1,unitPrice:5000},'standard')))
test('fractional quantity',()=>expect(()=>processOrder({quantity:0.5,unitPrice:10},'standard')).toThrow('Invalid quantity'))
test('infinite price',()=>expect(()=>processOrder({quantity:1,unitPrice:Infinity},'express')).toThrow('Invalid unit price'))
`;
export function signature(root: string) {
  return hash([
    "caller-callee-v2",
    probes,
    ...modules.flatMap((n) => [
      read(join(root, "src/sample/" + n + ".ts")),
      read(join(root, "tests/sample/" + n + ".test.ts")),
    ]),
    ...["tsconfig.json", "vitest.config.ts", "package.json"].map((n) =>
      read(join(root, n)),
    ),
  ]);
}
export type Observation = {
  status: "DETECTED" | "SURVIVED" | "CONTROL_PASS";
  failed: string[];
  total: number;
};
export async function inspect(
  root: string,
  job: Job,
  prior: string[],
  dir: string,
  runId: string,
) {
  const stage = tool({
    name: "measureInteraction",
    description: "Measure isolated order fault interactions",
    inputSchema: {},
    async execute() {
      const parent = join(root, ".mw-temp");
      fs.mkdirSync(parent, { recursive: true });
      const cwd = fs.mkdtempSync(join(parent, "interaction-"));
      try {
        prepareWorkspace(root, cwd, probes, prior);
        for (const edit of job.edits) {
          const file = join(cwd, "src/sample/" + edit.name + ".ts"),
            text = read(file);
          fs.writeFileSync(
            file,
            text.slice(0, edit.start) + edit.replacement + text.slice(edit.end),
          );
        }
        const opts = {
          cwd,
          timeout: 90000,
          windowsHide: true,
          maxBuffer: 4 * 1024 * 1024,
        };
        // Vitest transpiles without type checking. Exclude non-compilable combinations.
        try {
          await exec(
            process.execPath,
            [join(root, "node_modules/typescript/bin/tsc"), "--noEmit"],
            opts,
          );
        } catch (e) {
          throw Error(
            "Interaction compile failed: " +
              String((e as any).stdout || "timeout or process error").slice(
                0,
                160,
              ),
          );
        }
        const out = join(cwd, "results.json");
        try {
          await exec(
            process.execPath,
            [
              join(root, "node_modules/vitest/vitest.mjs"),
              "run",
              "--reporter=json",
              "--outputFile=" + out,
            ],
            opts,
          );
        } catch (e) {
          if ((e as any).code !== 1 || !fs.existsSync(out))
            throw Error("Vitest process failed or timed out");
        }
        const r = JSON.parse(read(out));
        const failed: string[] = [];
        const files = r.testResults;
        if (
          !Array.isArray(files) ||
          files.length !== 4 + prior.length ||
          r.numTotalTests < 27
        )
          throw Error("Incomplete Vitest run");
        for (const f of files) {
          if (!f.assertionResults?.length)
            throw Error("Empty suite or compilation failure");
          for (const t of f.assertionResults) {
            if (t.status === "failed")
              failed.push(
                f.name.replaceAll("\\", "/").split("/tests/").at(-1) +
                  "#" +
                  t.fullName,
              );
            else if (t.status !== "passed")
              throw Error("Skipped or incomplete check");
          }
        }
        if (
          r.numFailedTests !== failed.length ||
          r.numPassedTests + failed.length !== r.numTotalTests ||
          Boolean(r.success) !== !failed.length
        )
          throw Error("Unclassified Vitest error");
        if (!job.edits.length && failed.length)
          throw Error("Clean control failed");
        return {
          status: failed.length
            ? "DETECTED"
            : job.edits.length
              ? "SURVIVED"
              : "CONTROL_PASS",
          failed,
          total: r.numTotalTests,
        };
      } finally {
        fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
      }
    },
  });
  const graph = defineWorkflow({
    id: "interaction",
    name: "Interaction audit",
    steps: [inputStep(), toolStep("measure", stage, { arguments: {} })],
  });
  const app = createOmega({ providers: [], tools: graph.tools });
  const runner = new AgentWorkflowRunner({
    runtime: app.runtime,
    journal: false,
    onEvent: (e) =>
      logExecution(dir, {
        runId,
        taskId: job.taskId,
        event: e.kind,
        node: e.nodeId,
      }),
  });
  const result = await runner.run(graph.workflow, {
    input: { taskId: job.taskId },
  });
  if (result.status !== "succeeded")
    throw Error(
      "Omega audit: " +
        String(result.steps.find((s) => s.status === "failed")?.error).slice(
          0,
          160,
        ),
    );
  const o = result.output as unknown as Observation;
  if (
    !o ||
    !Array.isArray(o.failed) ||
    !["CONTROL_PASS", "DETECTED", "SURVIVED"].includes(o.status)
  )
    throw Error("Incomplete Omega observation");
  return o;
}
