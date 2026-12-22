const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v ?? "—").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const num = (n) => (Number.isFinite(n) ? n.toLocaleString("en-GB") : "—"),
  pct = (n) => (Number.isFinite(n) ? n.toFixed(2) + "%" : "Not reported");
const date = (t) =>
    t && Number.isFinite(+new Date(t))
      ? new Date(t).toLocaleString("en-GB")
      : "—",
  time = (t) => date(t).split(", ").pop();
const clock = (n) =>
  Number.isFinite(n)
    ? [3600, 60, 1]
        .map((v, i) =>
          String(Math.floor(n / 1000 / v) % (i ? 60 : Infinity)).padStart(
            2,
            "0",
          ),
        )
        .join(":")
    : "—";
const tone = (x) =>
  /^(ACCEPTED|DETECTED|CONTROL_PASS|OK|COMPLETED)$/.test(x)
    ? "good"
    : /FAIL|ERROR|STALE/.test(x)
      ? "bad"
      : /SURVIVED|REJECTED|PAUSED/.test(x)
        ? "warn"
        : "accent";
const chip = (x) => '<span class="chip ' + tone(x) + '">' + esc(x) + "</span>";
const line = (k, v) =>
  '<div class="row"><span>' + esc(k) + "</span><b>" + esc(v) + "</b></div>";
const sky = `<svg class="sky" viewBox="0 0 760 220" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs><radialGradient id="glow"><stop stop-color="#ffd5cc" stop-opacity=".8"/><stop offset="1" stop-color="#feacdf" stop-opacity="0"/></radialGradient><linearGradient id="fade"><stop stop-color="#141637"/><stop offset="1" stop-color="#141637" stop-opacity="0"/></linearGradient></defs>
<circle cx="565" cy="94" r="178" fill="url(#glow)"/><circle cx="565" cy="94" r="48" fill="#fff2d8"/>
${Array.from({ length: 55 }, (_, i) => '<circle cx="' + ((i * 191) % 759) + '" cy="' + ((i * i * 31) % 146) + '" r="' + ((i % 3) * 0.43 + 0.45) + '" fill="white" opacity=".65"/>').join("")}
<path d="M350 72l83-38-76 39zM674 42h12m-6-6v12M483 91h10m-5-5v10" stroke="#fff" fill="#fff" opacity=".7"/>
<path fill="#8872da" d="M0 160L220 130 310 155 390 113 435 129 485 99 530 124 583 104 620 115 677 85 760 115V220H0"/>
<path fill="#5946b6" d="M0 170L208 112 317 147 417 131 500 162 615 111 645 126 713 76 760 103V220H0"/>
<path fill="#392f82" d="M0 144L200 173 353 126 480 171 577 158 636 135 680 140 760 91V220H0"/>
<path fill="#211e58" d="M0 166L215 119 377 169 482 198 606 174 717 132 760 138V220H0"/>
<path fill="#141636" d="M0 160L171 140 325 192 540 220 760 143V220H0"/>
${Array.from({ length: 55 }, (_, i) => '<path fill="#141636" transform="translate(' + (540 + i * 4) + " " + (221 - i * 1.39) + ") scale(" + (0.32 + ((i * 13) % 17) / 16) + ')" d="M-6 2L-3-5H-5L-2-12H-4L0-24 4-12H2L5-5H3L6 2Z"/>').join("")}
<rect width="360" height="220" fill="url(#fade)"/></svg>`;
let d,
  page = 0,
  seq = 0;
const snapshot =
  !!window.MW_SNAPSHOT || document.body.textContent.includes("Frozen preview");
function chart(data, print) {
  const s = data.shift,
    a = [{ score: s.originalScore }, ...data.scores].filter((x) =>
      Number.isFinite(x.score),
    );
  if (!a.length) return "<p>No recorded scores</p>";
  const lo = Math.max(
      0,
      Math.min(90, Math.floor(Math.min(...a.map((x) => x.score)) / 10) * 10),
    ),
    y = (n) => 12 + ((100 - n) * 126) / (100 - lo);
  const pts = a.map((v, i) => [
    48 + (i * 495) / Math.max(1, a.length - 1),
    y(v.score),
  ]);
  const every = Math.ceil(a.length / 7);
  return `<svg class="chart" viewBox="0 0 568 171" aria-label="Mutation score by decision"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#8864ff" stop-opacity=".32"/><stop offset="1" stop-color="#8864ff" stop-opacity=".01"/></linearGradient></defs>
 ${[100, (lo + 100) / 2, lo].map((n) => '<text y="' + (y(n) + 4) + '">' + n + '%</text><path stroke="var(--line)" d="M48 ' + y(n) + 'H545"/>').join("")}
 <path fill="url(#area)" d="M48 138 L${pts.join(" L")} V138Z"/><path stroke="var(--purple)" stroke-width="3.5" stroke-linejoin="round" fill="none" d="M${pts.join(" L")}"/>
 ${pts.map(([x, h], i) => `<g class="point" ${print ? "" : 'tabindex="0" data-point="' + i + '"'}><title>${i ? "Decision " + i : "Baseline"} · ${pct(a[i].score)}</title><circle cx="${x}" cy="${h}" r="5" stroke="var(--purple)" stroke-width="3" fill="var(--card)"/>${i % every === 0 ? '<text x="' + x + '" y="164" text-anchor="middle">' + (i || "Base") + "</text>" : ""}</g>`).join("")}</svg><p id="point">Baseline ${pct(s.originalScore)} · ${data.scores.length} mutation decisions</p>`;
}
function overview(data, print = false) {
  const s = data.shift,
    c = data.counts,
    total = data.hours * 36e5,
    progress =
      total > 0 && Number.isFinite(s.activeDurationMs)
        ? Math.min(100, (100 * s.activeDurationMs) / total)
        : null;
  const delta = s.currentScore - s.originalScore;
  const audit =
    data.audit ||
    data.rows
      .filter((r) => r.type === "Interaction")
      .reduce(
        (a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a),
        Object.create(null),
      );
  const colors = {
    DETECTED: "#7055ef",
    SURVIVED: "#f4a637",
    CONTROL_PASS: "#1cba9d",
    FAILED: "#e75672",
  };
  let off = 0;
  const ring = Object.entries(audit)
    .map(([k, v]) => {
      let val = (v * 100) / (data.checks || 1);
      let seg =
        '<circle cx="80" cy="80" r="68" pathLength="100" stroke="' +
        (colors[k] || "#8293ab") +
        '" stroke-dasharray="' +
        val +
        ' 100" stroke-dashoffset="' +
        -off +
        '"/>';
      off += val;
      return seg;
    })
    .join("");
  const run = s.status === "RUNNING";
  return `<div id="overview" class="hero">${sky}<div class="headline"><span class="chip ${run ? "ok" : tone(s.status)}">${esc(s.status)}</span><small>${esc(s.mode)} · ACTIVE TIME</small></div>
 <div class="clock">${clock(s.activeDurationMs)} <span>/ ${num(data.hours)} hours</span></div><div class="track"><i style="width:${progress || 0}%"></i></div>
 <p><span>${progress === null ? "No time target" : progress.toFixed(1) + "% of target"}</span> &nbsp; · &nbsp; ${s.currentTaskId?.startsWith("QUALITY-") ? "Interaction audit" : s.currentTaskId ? "Mutation verification" : "Started " + date(s.startTime)}</p></div>
 <div class="stats">${[
   ["Mutation tasks", data.mutations, "accent"],
   ["Accepted", c.ACCEPTED || 0, "good"],
   ["Rejected", c.REJECTED || 0, "warn"],
   ["All failures", c.FAILED || 0, "bad"],
 ]
   .map(
     ([k, n, t]) =>
       '<section><div class="hint">' +
       k +
       '</div><b class="' +
       t +
       '">' +
       num(n) +
       "</b></section>",
   )
   .join("")}</div>
 <div class="grid"><section><div class="headline"><h2>Mutation score</h2><small>STRYKER</small></div><span class="big">${pct(s.currentScore)}</span>${Number.isFinite(s.currentScore) && Number.isFinite(s.originalScore) ? '<b class="' + (delta >= 0 ? "good" : "bad") + '">' + (delta >= 0 ? "+" : "") + delta.toFixed(2) + " pp</b>" : ""}${chart(data, print)}</section>
 <section><div class="headline"><h2>Interaction audit</h2><small>CHECKS</small></div><div class="donut"><svg viewBox="0 0 160 160" fill="none" stroke-width="16"><circle cx="80" cy="80" r="68" stroke="var(--line)"/>${ring}</svg><div><b>${num(data.checks)}</b><br><span class="hint">total checks</span></div></div>
 <div class="legend">${Object.entries(audit)
   .map(
     ([k, n]) =>
       `<${print ? "span" : "button"} data-filter="${esc(k)}"><i class="dot" style="background:${colors[k] || "#8293ab"}"></i>${esc({ DETECTED: "Detected", SURVIVED: "Survived", CONTROL_PASS: "Control passed" }[k] || k)} ${num(n)}</${print ? "span" : "button"}>`,
   )
   .join(
     "",
   )}</div><p>Includes controls. These checks are separate from the mutation score.</p></section></div>`;
}
function quality(data) {
  const q = data.sonar || {},
    m = q.metrics || {};
  return `<section id="quality"><div class="headline"><h2>SonarQube Cloud</h2>${chip(q.gate || q.state || "Unavailable")}</div>${line("Bugs", m.bugs ?? "Not reported") + line("Vulnerabilities", m.vulnerabilities ?? "Not reported") + line("Code smells", m.code_smells ?? "Not reported") + line("Duplication", pct(m.duplicated_lines_density)) + line("Coverage", pct(m.coverage))}<p>Independent project snapshot · ${date(q.fetchedAt)}</p>${q.key ? '<a href="https://sonarcloud.io/project/overview?id=' + encodeURIComponent(q.key) + '" target="_blank" rel="noreferrer">Open project ↗</a>' : ""}</section>`;
}
function history(data) {
  const s = data.shift;
  return `<section><h2>Shift history</h2>${line("Started", date(s.startTime)) + line("Heartbeat", date(s.lastHeartbeat)) + line("Active time", clock(s.activeDurationMs)) + line("Commit", s.commit?.slice(0, 8)) + (data.generations != null ? line(s.mode === "live" ? "Tirion · saved generation records" : "Offline generation records", data.generations) : "")}<div class="stream">${(data.history || []).map((e) => line(e.event, date(e.at))).join("") || "<p>No lifecycle events available.</p>"}</div><p>Active time excludes downtime. A resume continues the same shift.</p></section>`;
}
function follow(data) {
  const n = data.counts.FAILED || 0,
    m = data.counts.SURVIVED || 0;
  return (
    "<p>" +
    (n
      ? "Investigate " + n + " failed task" + (n === 1 ? "" : "s") + ". "
      : "") +
    (m
      ? "Review " +
        m +
        " surviving interaction" +
        (m === 1 ? "" : "s") +
        " for missing assertions or equivalent behavior."
      : "") +
    (!n && !m ? "No failed tasks or surviving interactions recorded." : "") +
    "</p>"
  );
}
function foot(data) {
  return (
    "<footer>" +
    esc(data.shift.shiftId) +
    " · Baseline " +
    esc(data.shift.baselineId) +
    " · Commit " +
    esc(data.shift.commit) +
    "</footer>"
  );
}
async function reviewTask(data, row) {
  const title = "<h3>" + esc(row.status) + " · " + esc(row.id) + "</h3>";
  try {
    const task = await get("/api?" + new URLSearchParams({
      id: data.shift.shiftId, task: row.id,
    }));
    if (task.task !== row.id) throw Error("Task mismatch");
    if (row.status === "FAILED") {
      const failed = task.workflow?.find(x =>
        x.status === "failed" || (x.kind || x.event) === "workflow.step.failed");
      if (failed?.node) {
        return title + "<p>Omega recorded a failure during " + esc(failed.node) +
          " at " + esc(time(failed.at)) +
          ". Check the private task error before retrying. The workflow event alone does not explain the cause.</p>";
      }
    }
    const obs = task.observation;
    if (row.status === "SURVIVED" && obs?.edits?.length) {
      const edits = obs.edits.map(e => line(e.name, e.replacement)).join("");
      const discount = obs.edits.length === 1 && obs.edits[0].name === "discount" &&
        obs.edits[0].replacement === "amount <= 0";
      return title + "<p>The suite ran " + num(obs.total) +
        " tests without detecting this change. Review the replacement below.</p>" +
        edits + (discount ?
          "<p>Check the boundary at zero. If zero is valid, test that it returns zero without throwing, then rerun the surviving check.</p><pre>expect(calculateDiscount(0)).toBe(0)</pre>" :
          "<p>Compare the original and edited behaviour before adding an assertion.</p>");
    }
  } catch {
    return title + "<p>Task evidence unavailable during export.</p>";
  }
  return title + "<p>See the task record for further investigation.</p>";
}
async function exportMorning(data) {
  const focus = ["FAILED", "SURVIVED"].map(status =>
    data.rows.find(r => r.status === status)).filter(Boolean);
  const notes = await Promise.all(focus.map(row => reviewTask(data, row)));
  const css = Array.from(document.styleSheets[0].cssRules, x => x.cssText).join("\n");
  if (d?.shift.shiftId !== data.shift.shiftId) throw Error("Shift changed");
  download(reportHTML(data, css, notes.join("")), "text/html", "-morning.html");
}
function reportHTML(data, css, notes = "") {
  const shift = data.shift;
  const summary = `<section style="margin-bottom:1rem"><h2>Shift summary</h2>
  <p>Mutation score from ${pct(shift.originalScore)} to ${pct(shift.currentScore)}.
  Omega recorded ${num(data.mutations)} mutation tasks and ${num(data.checks)} separate audit checks.
  Tirion generation records saved: ${num(data.generations)}.</p></section>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MutationWatch | Morning report</title><style>${css}</style><main class="report"><small>MUTATIONWATCH / MIDNIGHT PROTOCOL</small><h1>Morning report</h1><p>Captured ${date(data.captured)} · ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)} · ${data.shift.status === "COMPLETED" ? "Shift ended" : "Interim snapshot"} · Status as recorded</p>${summary}${overview(data, true)}
 <section><h2>Mutation decisions · earliest first</h2>${
   data.rows
     .filter((r) => r.type === "Mutation")
     .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
     .map((r, index) =>
       line(
         (index + 1) + ". " + r.id + " · " + (r.sourceFile || "No verification report"),
         r.status +
           (r.targetBefore
             ? " · " + r.targetBefore + " → " + r.targetAfter
             : ""),
       ),
     )
     .join("") || "<p>No decisions yet.</p>"
 }<h3>Next steps</h3>${follow(data)}${notes}</section><div class="grid">${history(data) + quality(data)}</div>${foot(data)}</main></html>`;
}
function table() {
  const q = $("search").value.toLowerCase(),
    type = $("type").value,
    status = $("status").value;
  const items = d.rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (!type || r.type === type) &&
      [r.id, r.sourceFile, r.mutationId, r.status]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const pages = Math.max(1, Math.ceil(items.length / 10));
  page = Math.min(page, pages - 1);
  $("rows").innerHTML =
    items
      .slice(page * 10, page * 10 + 10)
      .map(
        (r) =>
          `<tr><td><button data-id="${esc(r.id)}">${esc(r.sourceFile?.split("/").pop() || r.type)}${r.mutationId != null ? " #" + esc(r.mutationId) : ""} ↗</button><br><span class="hint">${esc(r.id)}</span></td><td>${chip(r.status)}</td><td>${r.targetBefore ? esc(r.targetBefore) + " → " + esc(r.targetAfter) : "—"}</td><td>${time(r.at)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="4">No matching tasks</td></tr>';
  $("count").textContent =
    num(items.length) + " results · Page " + (page + 1) + " of " + pages;
  $("prev").disabled = !page;
  $("next").disabled = page + 1 >= pages;
}
function show() {
  const s = d.shift;
  $("view").innerHTML =
    overview(d) +
    `<section id="tasks"><div class="headline"><h2>Task explorer</h2><button id="reset">Clear filters</button></div>
 <div class="filters"><input id="search" aria-label="Search tasks" placeholder="Search by file, ID or outcome"><select id="type" aria-label="Task type"><option value="">All types</option><option>Mutation</option><option>Interaction</option></select><select id="status" aria-label="Outcome"><option value="">All outcomes</option>${Object.keys(
   d.counts,
 )
   .map((k) => "<option>" + esc(k) + "</option>")
   .join("")}</select></div>
 <div class="scroll"><table><thead><tr><th>Task</th><th>Outcome</th><th>Target</th><th>Time</th></tr></thead><tbody id="rows"></tbody></table></div><div id="pager" class="headline"><span class="hint" id="count"></span><div><button id="prev">← Prev</button> <button id="next">Next →</button></div></div>${follow(d)}</section>
 <div class="grid" id="activity"><section><h2>Omega activity</h2><p>Latest recorded events · Open a task for workflow evidence.</p><div class="stream">${d.events.map((e) => '<div class="row"><time>' + time(e.at) + "</time>" + (e.id ? '<button data-id="' + esc(e.id) + '">' + esc(e.id.slice(0, 17)) + "…</button>" : "") + chip(e.status || e.event) + "</div>").join("") || "<p>No events available.</p>"}</div></section>${quality(d)}</div>${history(d) + foot(d)}`;
  for (const k of ["type", "status", "search"])
    $(k).oninput = () => {
      page = 0;
      table();
    };
  $("prev").onclick = () => {
    page--;
    table();
  };
  $("next").onclick = () => {
    page++;
    table();
  };
  $("reset").onclick = () => filter("");
  table();
  function filter(v) {
    $("search").value = "";
    $("type").value = v ? "Interaction" : "";
    $("status").value = v;
    page = 0;
    table();
  }
  document.querySelectorAll("[data-filter]").forEach(
    (b) =>
      (b.onclick = () => {
        filter(b.dataset.filter);
        $("tasks").scrollIntoView();
      }),
  );
  document.querySelectorAll("[data-point]").forEach(
    (b) =>
      (b.onmouseenter = b.onfocus =
        () => {
          let i = Number(b.dataset.point),
            v = d.scores[i - 1];
          $("point").textContent = v
            ? "Decision " +
              i +
              " · " +
              pct(v.score) +
              " · " +
              v.status +
              " · " +
              time(v.at)
            : "Baseline · " + pct(s.originalScore);
        }),
  );
}
const dialog = document.querySelector("dialog");
$("close").onclick = () => dialog.close();
async function get(url) {
  const r = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error("Read failed");
  return r.json();
}
$("view").onclick = async (e) => {
  const id = e.target.closest("[data-id]")?.dataset.id;
  if (!id) return;
  $("details").textContent = "Reading task…";
  dialog.showModal();
  const ver = ++seq;
  try {
    const r = await get(
      "/api?" + new URLSearchParams({ id: d.shift.shiftId, task: id }),
    );
    if (ver !== seq) return;
    if (r.task !== id) throw Error();
    let h =
      "<small>TASK EVIDENCE</small><h2>" + esc(id) + "</h2>" + chip(r.status);
    for (const [key, label] of Object.entries({
      sourceFile: "File",
      mutationId: "Mutation",
      targetBefore: "Before",
      targetAfter: "After",
      testsPassed: "Tests passed",
      originalScore: "Baseline",
      updatedScore: "Candidate",
      regressionDetected: "Regression",
      rejectionReason: "Reason",
      proof: "Proof",
    }))
      if (r[key] != null)
        h += line(label, key.endsWith("Score") ? pct(r[key]) : r[key]);
    if (r.observation)
      h +=
        "<h3>Interaction evidence</h3><pre>" +
        esc(JSON.stringify(r.observation, null, 2)) +
        "</pre>";
    if (r.candidate)
      h += "<h3>Candidate test</h3><pre>" + esc(r.candidate) + "</pre>";
    if (r.workflow?.length)
      h +=
        "<h3>Omega workflow</h3>" +
        r.workflow
          .map((x) =>
            line(
              time(x.at),
              [x.kind || x.event, x.node, x.status].filter(Boolean).join(" · "),
            ),
          )
          .join("");
    if (!r.observation && !r.candidate && !r.workflow?.length)
      h += "<p>No additional evidence available in this copy.</p>";
    $("details").innerHTML = h;
  } catch {
    if (ver === seq)
      $("details").textContent =
        "Task evidence unavailable. Refresh the shift and try again.";
  }
};
function download(body, type, suffix) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = d.shift.shiftId + suffix;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$("json").onclick = () =>
  download(JSON.stringify(d, null, 2), "application/json", ".json");
$("report").onclick = () => {
  exportMorning(d).catch(() => window.alert("Refresh the selected shift and retry export."));
};
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("theme").textContent = dark ? "☀ Light" : "◐ Dark";
}
theme(localStorage.mwTheme === "dark");
$("theme").onclick = () => {
  let dark = !document.documentElement.classList.contains("dark");
  theme(dark);
  localStorage.mwTheme = dark ? "dark" : "light";
};
function notice() {
  const s = d.shift;
  $("notice").textContent =
    (snapshot ? "Frozen preview" : "Local snapshot") +
    " · " +
    date(d.captured) +
    " · " +
    s.shiftId +
    (d.logMissing ? " · Event log unavailable" : "") +
    (d.unreadable ? " · " + d.unreadable + " unreadable events" : "") +
    (!snapshot && s.status === "RUNNING" && d.captured - s.lastHeartbeat > 60000
      ? " · Heartbeat over a minute old at refresh"
      : "");
}
let busy = false,
  connected = false,
  nextPoll = 0;
const auto = $("auto");
auto.checked = !snapshot && localStorage.mwAuto !== "off";
auto.disabled = snapshot;
function tick() {
  const now = Date.now(),
    s = d?.shift,
    running = s?.status === "RUNNING" && !snapshot;
  const age = now - s?.lastHeartbeat;
  const fresh = running && age >= 0 && age <= 60000;
  const estimate =
    fresh && auto.checked && connected && now - d.captured < 45000;
  $("link").className = "chip " + (connected ? "good" : "bad");
  $("link").textContent = busy
    ? "Syncing…"
    : connected
      ? "Connected"
      : "Sync failed";
  $("pulse").className =
    "chip " + (running ? (fresh ? "good" : "warn") : "accent");
  $("pulse").textContent = snapshot
    ? "Frozen preview"
    : !s
      ? "No data"
      : !running
        ? s.status
        : fresh
          ? "Heartbeat " +
            Math.floor(age / 1000) +
            "s ago" +
            (estimate ? " · Estimated timer" : " · Saved time")
          : "Heartbeat stale or missing";
  if (s) {
    const active = s.activeDurationMs + (estimate ? age : 0);
    const el = document.querySelector(".clock");
    if (el && Number.isFinite(active)) {
      el.firstChild.nodeValue = clock(active) + " ";
      if (d.hours > 0) {
        const pct = Math.min(100, active / (d.hours * 36000));
        document.querySelector(".track i").style.width = pct + "%";
        document.querySelector(".track + p span").firstChild.nodeValue =
          pct.toFixed(1) + "% of target";
      }
    }
  }
  if (!busy && auto.checked && running && now >= nextPoll) refreshData(s.shiftId);
}
async function load(id = "") {
  if (busy) return;
  busy = true;
  $("refresh").disabled = $("shift").disabled = true;
  tick();
  try {
    const data = await get(
      "/api" + (id ? "?id=" + encodeURIComponent(id) : ""),
    );
    if (!data.shift) throw Error("Shift unavailable");
    const same = d?.shift.shiftId === data.shift.shiftId;
    const filters = ["search", "type", "status"].map((k) =>
      same ? $(k).value : "",
    );
    const pos = [scrollX, scrollY],
      streams = Array.from(
        document.querySelectorAll(".stream,.scroll"),
        (e) => [e.scrollLeft, e.scrollTop],
      );
    const focus = document.activeElement,
      cursor = focus.selectionStart;
    $("shift").innerHTML = data.items
      .map(
        (s) =>
          '<option value="' +
          esc(s.shiftId) +
          '">' +
          esc(s.mode + " · " + s.shiftId) +
          "</option>",
      )
      .join("");
    d = data;
    connected = true;
    $("shift").value = d.shift.shiftId;
    if (!same) page = 0;
    show();
    if (same) {
      ["search", "type", "status"].forEach((k, i) => ($(k).value = filters[i]));
      table();
      if (focus.id && $(focus.id) && !dialog.open) {
        $(focus.id).focus({ preventScroll: true });
        if (cursor != null) $(focus.id).setSelectionRange(cursor, cursor);
      }
      document.querySelectorAll(".stream,.scroll").forEach((e, i) => {
        if (streams[i]) e.scrollTo(...streams[i]);
      });
      window.scrollTo(...pos);
    }
    notice();
  } catch (e) {
    connected = false;
    if (d) $("shift").value = d.shift.shiftId;
    $("notice").textContent =
      (d
        ? "Showing last saved snapshot from " + date(d.captured)
        : "No readable shift") +
      " · " +
      e.message +
      " · Try Refresh.";
  } finally {
    busy = false;
    nextPoll = Date.now() + 30000;
    $("refresh").disabled = false;
    $("shift").disabled = !$("shift").options.length;
    $("report").disabled = $("json").disabled = !d;
    tick();
  }
}
auto.onchange = () => {
  localStorage.mwAuto = auto.checked ? "on" : "off";
  nextPoll = 0;
  tick();
};
$("refresh").onclick = () => refreshData(d?.shift?.shiftId);
$("shift").onchange = () => refreshData($("shift").value);
setInterval(tick, 1000);
function refreshData(id) {
  load(id).catch(() => console.error("Dashboard refresh failed."));
}
refreshData();
