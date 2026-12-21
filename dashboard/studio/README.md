# MutationWatch | Night shift
Extract all files together. On Windows with Node 24 and the project at D:\mutationwatch, double-click Launch.cmd and visit http://127.0.0.1:4180. Stop only this viewer with Ctrl+C in its own window.

Alternatively run node "FULL_PATH_TO_VIEWER/server.mjs" from the MutationWatch project root. To keep this version in Git, put the folder in dashboard/studio and run node dashboard/studio/server.mjs after the shift.

The server is loopback-only. It reads local evidence on load, Refresh, shift selection and evidence inspection. It never starts jobs, writes checkpoints or contacts a provider. Running shifts refresh every 30 seconds by default. Uncheck Auto-refresh to pause polling. Refresh manually after a paused or failed shift resumes. Local snapshot time is when the browser requested the data. Refresh to see progress. Individual evidence can be more recent. SonarQube uses the last local project snapshot, refreshed separately with npm.cmd run watch:sonar in your configured shell.

Select a chart point with Tab or hover to inspect a decision. Click an audit legend item to filter tasks. Click a task to read available evidence. The summary JSON includes task outcomes. Morning report creates a standalone printable HTML snapshot. Filters affect the task table only. Preserve the original evidence separately. Active time excludes downtime. A completed task-limited run does not certify six hours. The generation count uses readable generation.json records from mutation tasks, not individual model calls. History depends on execution.jsonl (32 MB limit).

The timer estimates active time from the latest heartbeat until the next refresh. It returns to saved time on stale data or failed sync. Exports use persisted values only. SonarQube data has an independent timestamp.

From your project root use node dashboard/studio/verify.cjs SHIFT_ID to inspect a live shift. The default ID selects the December 20 interrupted shift. Longest closed segment measures wall time from START or RESUME until the corresponding terminal or pause event. It cannot establish absence of human intervention. Investigate missing events, gaps, errors and manual actions before presenting evidence. Keep private logs out of the public repository until reviewed.
