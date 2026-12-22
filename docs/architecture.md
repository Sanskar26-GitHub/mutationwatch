# How a shift works

[Back to the README](../README.md)

~~~mermaid
flowchart TD
  A[Stryker baseline] --> B[Shift controller]
  B --> C{Work available}
  C -->|Mutation target| D[Omega AnalysisAgent]
  D --> E[Omega TestGenerationAgent]
  T[Tirion CLI] -. model responses .-> D
  T -. model responses .-> E
  E --> F[Validate structured cases]
  F --> G[TypeScript, Vitest and Stryker]
  G --> H[Record decision]
  C -->|Interaction queue| I[Omega measureInteraction tool]
  I --> J[Record control or fault outcome]
  H --> K[Shift state and event log]
  J --> K
  K -->|Next task| B
  K --> L[Studio and morning report]
  B -->|Limit or exhaustion| M[Final status]
  M --> L
~~~

The controller checks duration and available work before dispatch. A terminal state ends dispatch. The viewer only reads state.

| Component | Responsibility | Source |
|---|---|---|
| Controller | Shift identity, task queue, retries, duration and lifecycle | `src/nightshift/controller.ts` |
| Agent graph | Give the missing input identified by AnalysisAgent to TestGenerationAgent | `src/analyzer/agent-defs.ts` |
| Provider | Pass prompts through standard input to Tirion in ask mode | `src/analyzer/tirion-worker.ts` |
| Workflow runner | Record Omega events and resume saved steps | `src/analyzer/workflow-orchestrator.ts` |
| Candidate renderer | Check the shape of proposed data before rendering tests | `src/analyzer/candidate.ts` |
| Verifier | Measure candidate effects in a test workspace | `src/analyzer/verifier.ts` |
| Interaction audit | Apply supported fault combinations and measure test outcomes | `src/nightshift/interactions.ts` |
| Viewer | Read selected shift data and present evidence | `dashboard/studio/server.mjs` |

## Two different questions

**Would one changed expression escape our tests?** The analysis agent identifies a distinguishing input. The generation agent proposes one to four structured cases with expected values or exact errors. The verifier checks their behavior. A failed attempt is recorded separately from an accepted improvement.

**Would several changes hide each other?** The audit runs a clean control, then supported single, paired and triple faults. A surviving combination deserves investigation. It can indicate a missing assertion or a combination whose changes cancel out. Inspect the actual case before drawing conclusions.

## What recovery must prove

A shift checkpoint tracks completed work. An Omega workflow checkpoint can retain progress within a task. During a recovery demonstration compare the original shift ID, previously completed IDs, the interrupted step and the next recorded result. A retry of unfinished work and a duplicate acceptance are different outcomes.

## Independent checks

The developer reviews candidate tests and unresolved findings. SonarQube Cloud analyses the committed project. A passing local test suite cannot establish the Cloud quality gate.
