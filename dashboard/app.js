const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "—")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const pct = (n) => (Number.isFinite(n) ? n.toFixed(2) + "%" : "—"),
  date = (s) => (s ? new Date(s).toLocaleString() : "—");
const badge = (s, ok) =>
  '<span class="badge ' + (ok ? "" : "warn") + '">' + esc(s) + "</span>";
const line = (k, v) => '<div class="line">' + k + "<b>" + esc(v) + "</b></div>";
let data = { rows: [] },
  selected,
  active,
  busy = false;
function historyList() {
  const term = $("#search").value.toLowerCase(),
    filter = $("#filter").value.toLowerCase();
  const rows = data.rows.filter(
    (r) =>
      (!filter ||
        [r.mode, r.status].some((v) => v?.toLowerCase() === filter)) &&
      [r.task, r.file, r.id].join(" ").toLowerCase().includes(term),
  );
  $("#list").innerHTML = rows.length
    ? "<table><thead><tr><th>Run ID</th><th>Updated</th><th>Mode</th><th>Source</th><th>Baseline → Candidate</th><th>Decision</th></tr></thead><tbody>" +
      rows
        .map(
          (r) =>
            `<tr class="${r === active ? "active" : ""}"><td><button data-id="${esc(r.id)}">${esc(r.id.slice(0, 8))} ↗</button></td><td>${date(r.updated)}</td><td>${esc(r.mode)}</td><td>${esc(r.file)}</td><td>${pct(r.before)} → ${pct(r.after)}</td><td>${badge(r.status, r.status === "ACCEPTED")}</td></tr>`,
        )
        .join("") +
      "</tbody></table>"
    : '<div class="empty">No matching runs.</div>';
}
function render() {
  active = data.rows.find((r) => r.id === selected) || data.rows[0];
  
  const ns = $("#nightshifts");
  if (data.nightshifts?.length) {
    ns.innerHTML = `<article class="nightshift"><h2>Night Shift</h2>` + 
      data.nightshifts.map(n => `
        <div class="row">
            <span>Shift: ${n.shiftId}</span>
            <span class="push">${n.status}</span>
        </div>
        <progress value="${n.completedTasks.length}" max="${n.config.maxTasks}"></progress>
      `).join('') + `</article>`;
  } else {
    ns.innerHTML = '';
  }

  const r = active || {},
    s = data.sonar || {},
    m = s.metrics || {},
    delta =
      Number.isFinite(r.after) && Number.isFinite(r.before)
        ? r.after - r.before
        : null;
  $("#export").disabled = !active;
  const score = `<article class="hero"><div class="row"><span class="label">MUTATION SCORE · ${esc(r.mode?.toUpperCase())}</span><span class="push">${badge(r.status, r.status === "ACCEPTED")}</span></div>
 <div class="score"><svg class="dial" viewBox="0 0 220 220" role="img" aria-label="Candidate score ${pct(r.after)}">
 <g fill="none" transform="rotate(135 110 110)"><circle cx="110" cy="110" r="99" stroke="#556758" stroke-width="6" stroke-dasharray="1 5.48"/><circle cx="110" cy="110" r="85" stroke="#33413e" pathLength="100" stroke-dasharray="75 100" stroke-width="12" stroke-linecap="round"/><circle cx="110" cy="110" r="85" stroke="#bcfc68" pathLength="100" stroke-dasharray="${Number(r.after || 0) * 0.75} 100" stroke-width="12" stroke-linecap="round"/></g>
 <text x="110" y="116" fill="white" text-anchor="middle" font-size="35" font-weight="bold">${pct(r.after)}</text><text x="110" y="140" fill="#9aaabd" text-anchor="middle" font-size="13">Candidate</text></svg>
 <div class="details"><div class="label">BASELINE</div><div class="num">${pct(r.before)}</div><div class="label">CHANGE</div><div class="num ${delta >= 0 ? "green" : "orange"}">${delta === null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(2) + " pp"}</div><div class="sub">${esc(r.tests)} tests passed</div></div></div>
 ${line("Target", r.file ? r.file + " · #" + r.mutation : r.task)}${line("Mutation status", r.from ? r.from + " → " + r.to : "—")}
 <div class="row"><span class="sub">${esc(r.task)}</span>${r.candidate ? '<button id="view" class="push">View test ↗</button>' : ""}</div>
 ${r.reason ? '<p class="orange">' + esc(r.reason) + "</p>" : ""}</article>`;
  $("#detail").innerHTML =
    `<div class="grid">${active ? score : "<article>No runs recorded. Start a workflow to see results.</article>"}
 <article class="sonar"><h2 class="row">SonarQube Cloud <span class="push">${badge(s.gate ? "Gate · " + s.gate : s.state || "Unavailable", s.gate === "OK")}</span></h2>
 ${line("Bugs", m.bugs)}${line("Vulnerabilities", m.vulnerabilities)}${line("Code smells", m.code_smells)}${line("Duplication", pct(m.duplicated_lines_density))}${line("Coverage", m.coverage == null ? "Not reported" : pct(m.coverage))}${line("Lines of code", m.ncloc)}
 <p>Project snapshot · ${date(s.fetchedAt)}<br>Independent of the selected test run.</p></article></div>
 <article class="timeline"><div class="row"><h2>Omega activity</h2><span class="push sub">${esc(r.id?.slice(0, 8))}</span></div>
 <div class="steps">${[
   "input",
   "analysis",
   "generation",
   "verification",
   "final",
 ]
   .map((n) => {
     const events = (r.events || []).filter((e) => e.node === n),
       last = events.at(-1),
       tries = events.filter((e) => e.kind.endsWith("started")).length;
     return (
       '<div class="step ' +
       (last?.status === "succeeded" ? "ok" : "") +
       '">' +
       n +
       (tries > 1 ? " ×" + tries : "") +
       "<time>" +
       esc(last?.status || (last ? "Started" : "No event")) +
       " · " +
       (last ? new Date(last.at).toLocaleTimeString() : "—") +
       "</time></div>"
     );
   })
   .join("")}</div></article>`;
  historyList();
}
async function load() {
  if (busy) return;
  busy = true;
  try {
    const response = await fetch("/api");
    if (!response.ok) throw Error();
    const next = await response.json();
    if (!active || JSON.stringify(next) !== JSON.stringify(data)) {
      data = next;
      render();
    }
    $("#sync").textContent =
      "● Local · " +
      new Date().toLocaleTimeString() +
      (data.skipped ? " · " + data.skipped + " unreadable" : "");
  } catch {
    $("#sync").textContent = "Disconnected · retrying";
    $("#refresh").textContent = "Retry";
  } finally {
    busy = false;
  }
}
$("#list").onclick = (e) => {
  if (e.target.dataset.id) {
    selected = e.target.dataset.id;
    render();
    window.scrollTo(0, 0);
  }
};
$("#detail").onclick = (e) => {
  if (e.target.id === "view") {
    $("#code").textContent = active.candidate;
    $("dialog").showModal();
  }
};
$("#export").onclick = () => {
  if (!active) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ run: active, sonar: data.sonar }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "mutationwatch-" + active.id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
$("#search").oninput = historyList;
$("#filter").onchange = historyList;
$("#refresh").onclick = refreshData;
function refreshData(id) {
  load(id).catch(() => console.error("Dashboard refresh failed."));
}
refreshData();
setInterval(refreshData, 10000);
