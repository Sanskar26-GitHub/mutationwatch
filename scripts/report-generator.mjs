import fs from "node:fs";
import path from "node:path";

const runDir = process.argv[2];
if (!runDir) {
  console.error("Usage: node scripts/report-generator.mjs <run-id>");
  process.exit(1);
}

const shiftPath = path.join("runs/nightshift", runDir, "shift.json");
if (!fs.existsSync(shiftPath)) {
  console.error("Shift not found:", shiftPath);
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(shiftPath, "utf8"));
const report = `# Morning Report: Shift ${data.shiftId}
- Status: ${data.status}
- Start: ${new Date(data.startTime).toLocaleString()}
- Completed Tasks: ${data.completedTasks.length}
`;

fs.writeFileSync(path.join("runs/nightshift", runDir, "reports/morning-report.md"), report);
console.log("Report generated.");
