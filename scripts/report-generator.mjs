import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

function directory(parent, name) {
  const entry = fs
    .readdirSync(parent, { withFileTypes: true })
    .find((item) => item.name === name && item.isDirectory());
  if (!entry) throw Error("Missing directory");
  return path.join(parent, entry.name);
}

function generate(id) {
  if (typeof id !== "string" || !/^shift-[0-9]{13}-[a-f0-9]{8}$/.test(id))
    throw Error("Invalid shift");
  const root = directory(directory(process.cwd(), "runs"), "nightshift");
  const shift = directory(root, id);
  const input = path.join(shift, "shift.json");
  if (!fs.lstatSync(input).isFile()) throw Error("Invalid input");
  const data = JSON.parse(fs.readFileSync(input, "utf8"));
  if (data.shiftId !== id) throw Error("Shift mismatch");
  const report = `# Morning Report: Shift ${id}
- Status: ${data.status}
- Start: ${new Date(data.startTime).toLocaleString()}
- Completed Tasks: ${data.completedTasks.length}
`;
  try {
    fs.mkdirSync(path.join(shift, "reports"));
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const reports = directory(shift, "reports");
  const temp = path.join(reports, randomUUID() + ".tmp");
  const fd = fs.openSync(temp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, report);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, path.join(reports, "morning-report.md"));
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

try {
  generate(process.argv[2]);
  console.log("Report generated.");
} catch {
  console.error(
    "Report generation failed. Check the shift ID and local files.",
  );
  process.exitCode = 1;
}
