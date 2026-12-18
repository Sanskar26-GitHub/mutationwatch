# MutationWatch
MutationWatch is an autonomous AI-powered test quality engineering platform that uses Omega, Tirion, StrykerJS and SonarQube to identify weak tests, generate stronger test cases and verify improvements overnight.

## Milestone 2: Mutation Analysis Engine
Implemented the analysis engine, prioritization, AI task generation, and baseline persistence.

### Features
- Mutation report analysis
- Actionable mutant extraction
- Deterministic mutation classification
- Explainable priority system
- Structured AI-ready task generation
- Baseline persistence

### Installation
```bash
npm install
```

### Commands
- `npm run analyze`: Run mutation analysis.
- `npm run test`: Run tests.
- `npm run typecheck`: Run type check.

### Report Location
Generated reports are stored in `runs/baselines/<baseline-id>/`.

### Tools
- Developed with Tirion and ChatGPT.
