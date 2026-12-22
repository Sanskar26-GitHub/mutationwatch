# MutationWatch

![MutationWatch — Find the faults your passing tests missed. Midnight Protocol, Night Shift 2026](docs/media/banner.png)

[![TypeScript](https://img.shields.io/badge/TypeScript-6-34499A)](package.json)
[![Omega](https://img.shields.io/badge/Omega-1.5-6946DF)](src/analyzer/workflow-orchestrator.ts)
[![Tirion](https://img.shields.io/badge/Tirion-CLI-5933A9)](src/analyzer/tirion-worker.ts)
[![Vitest](https://img.shields.io/badge/Vitest-5-176650)](vitest.config.ts)
[![Stryker](https://img.shields.io/badge/StrykerJS-10-B24720)](stryker.config.json)
[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=Sanskar26-GitHub_mutationwatch&metric=alert_status)](https://sonarcloud.io/project/overview?id=Sanskar26-GitHub_mutationwatch)

[Results](#overnight-results) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Dashboard](#dashboard) · [Recovery](#recovery) · [Architecture](docs/architecture.md) · [SonarQube Cloud](https://sonarcloud.io/project/overview?id=Sanskar26-GitHub_mutationwatch)

**All 42 tests passed when a change broke the discount calculation for a zero-value order.** Changing `amount < 0` to `amount <= 0` made the function throw instead of returning zero. If zero is valid, add `expect(calculateDiscount(0)).toBe(0)` and rerun the surviving check.

MutationWatch uses small code changes to find behavior the tests miss. Omega coordinates two agents that use Tirion to propose stronger tests. The verifier measures which proposals catch previously undetected changes.

## Overnight results

**21–22 December 2026 · 22:58:46 to 05:58:47 IST · 7h 00m 01s active**

[Execution summary](runs/public/shift-1797874126549-a905063b/summary.json) · [34,247 timestamped events](runs/public/shift-1797874126549-a905063b/events.jsonl) · [Source at run time](https://github.com/Sanskar26-GitHub/mutationwatch/commit/25763d2ed1a08e4c643c215cda1e66f15882a823)

| Measure | Recorded result |
|---|---|
| Stryker mutation score | **76.06% → 98.59%** (+22.54 percentage points using unrounded scores) |
| Six mutation tasks | Five accepted across shipping, orders and discounts. One failed verification. |
| Separate interaction audit | 16,278 checks including 16,276 detections, the surviving discount edit and one passing control |

The deterministic audit counts are separate from the mutation score and the six saved Tirion generation records. SonarQube Cloud evaluates repository quality separately and did not report line coverage for this analysis.

### Check the evidence

The filtered UTC log records one START and one COMPLETED event, with no pause or resume. The longest gap between events was 24.233 seconds. Timestamps alone cannot establish whether anyone intervened.

~~~powershell
$events = Get-Content ./runs/public/shift-1797874126549-a905063b/events.jsonl | ForEach-Object { $_ | ConvertFrom-Json }
$events | Group-Object event | Select-Object Name, Count
$events | Where-Object { $_.event -eq 'RESULT' } | Format-Table at, status, score
~~~

## How it works

~~~mermaid
flowchart LR
  A[Stryker survivor] --> B[AnalysisAgent]
  B --> C[TestGenerationAgent]
  C --> D[Verify candidate]
  D --> E[Record outcome]
~~~

| Stage | What it contributes |
|---|---|
| **StrykerJS** | Identifies surviving mutations and code with no test coverage. The controller prioritises actionable targets. |
| **AnalysisAgent** | Uses Tirion to identify an input that distinguishes the original function from the mutation. |
| **TestGenerationAgent** | Receives the analysis and proposes up to four JSON test cases with expected values or errors. |
| **Verification tool** | Validates the case format and runs TypeScript, Vitest and Stryker in a test workspace. Measurements determine acceptance. |
| **Omega interaction audit** | Runs a clean control and supported single, paired and triple fault experiments using deterministic tool steps. No model call is needed for each combination. |

Omega coordinates the handoffs and records workflow checkpoints. SonarQube Cloud checks the committed repository independently. The gate badge links to the current project analysis. [Explore the workflow and source files](docs/architecture.md).

## Dashboard

**Overview** shows active time and score changes. **Tasks** lets you filter by outcome and open a specific decision. **Activity** shows recent Omega events. **Quality** shows the last available SonarQube snapshot and when it was captured.

Export **Morning report** to create a standalone printable HTML summary. The failed task has no verification report in the export, so its cause remains unresolved. Refresh project quality separately with `npm.cmd run watch:sonar`.

Studio reads full local run records. The public log is a filtered export for independent review. [Viewer guide](dashboard/studio/README.md)

## Quick start

Use a personal checkout and an approved sample project. These commands target Windows PowerShell with Node.js 24, npm, Git and a configured Tirion CLI. The Omega runtime dependencies install with npm. Live generation sends selected sample source and tests to your configured provider and can incur charges. Keep credentials outside the repository.

### 1. Prepare a clean checkout

Run these commands in a fresh directory. Give the Stryker baseline time to finish.

~~~powershell
git clone https://github.com/Sanskar26-GitHub/mutationwatch.git
Set-Location .\mutationwatch
New-Item -ItemType Directory -Force .\.mw-temp | Out-Null
$env:TEMP = (Resolve-Path .\.mw-temp).Path
$env:TMP = $env:TEMP
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run mutation
npm.cmd run shift:preflight -- --pilot
~~~

Stop on a failed command. Check for a current `reports/mutation/mutation.json`, a passing control and available audit work. Preflight checks local availability. Verify provider access separately before a live run.

### 2. Choose one run

For a short simulation of controller behavior with simulated verification, use the following command.

~~~powershell
npm.cmd run shift:start -- --offline --limit 2
~~~

For a live shift with a seven-hour target, run the following command after the simulation exits.

~~~powershell
npm.cmd run shift:start -- --duration-hours 7 --interactions
~~~

Copy the printed shift ID. The duration is a target. Work exhaustion or errors can end a shift early. Keep the machine awake and avoid changing code during the run.

### 3. Observe the shift

In a second terminal at the repository root, start the read-only viewer.

~~~powershell
node .\dashboard\studio\server.mjs
~~~

Open [MutationWatch Studio](http://127.0.0.1:4180), select the exact shift and enable 30-second refresh. The timer can be estimated between polls. Use the recorded heartbeat and task timestamps for evidence. The SonarQube panel is a dated project snapshot. Check the linked Cloud project for the current main-branch gate.

Use **Tasks** to inspect accepted, failed and surviving cases. Export **Morning report** for review. Inspect exports before sharing them.

## Recovery

~~~powershell
$id = Read-Host "Enter the live shift ID"
npm.cmd run shift:status -- --shift-id $id
node .\dashboard\studio\verify.cjs $id
~~~

Only after an interruption, confirm the old process has exited and the same shift is resumable. In the same shell run the following command.

~~~powershell
npm.cmd run shift:resume -- --shift-id $id
~~~

For an offline simulation add `--offline` to status and resume. Never run a second controller against an active shift. Compare completed task IDs before and after recovery. Preserve the original logs even if a task fails.

<details>
<summary><strong>Additional commands and report locations</strong></summary>

| Command | Purpose |
|---|---|
| `npm.cmd run typecheck` | Check TypeScript without emitting files |
| `npm.cmd run analyze` | Analyse the mutation report and persist a baseline under `runs/baselines/` |
| `npm.cmd run shift:check` | Run the night shift tests |
| `npm.cmd run shift:status -- --offline` | Inspect the latest simulation |

</details>

## Evidence and limitations

Live checkpoints and events are stored under `runs/nightshift/<shift-id>/` in `shift.json` and `execution.jsonl`. Offline evidence lives under `runs/nightshift-offline/`. Keep private workspaces, prompts, environment variables and credentials out of published evidence.

The sample targets cover discounts, shipping and order processing. New domains need explicit input schemas and verification rules. SonarQube evaluates repository quality separately from local candidate acceptance.

## Next steps

Confirm the discount contract, rerun the surviving edit with a regression test and investigate the verification failure using private diagnostics.

## AI development tools

We used Tirion for development work and as the runtime provider for the analysis and generation agents. ChatGPT and Codex assisted with planning, code and patch preparation, troubleshooting, dashboard development, verification and documentation. The interaction audit uses deterministic Omega tool steps without repeated model calls.

## Team and license

**Midnight Protocol** · [WeMakeDevs Night Shift 2026](https://www.wemakedevs.org/hackathons/nightshift) · [Contributors](https://github.com/Sanskar26-GitHub/mutationwatch/graphs/contributors) · [License](LICENSE)
