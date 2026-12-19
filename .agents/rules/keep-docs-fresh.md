---
trigger: always_on
description: Keep ARCHITECTURE.md and companion workspace documentation synchronized whenever code, architecture, routes, pipelines, or QA suites change
---

# Documentation Freshness Rule (`ARCHITECTURE.md` & Companion Docs)

Whenever a change in this workspace alters system structure, contracts, or developer/QA workflows, **update the internal documentation in the same change** before finishing so future updates, QA routines, and dead-code assessments can rely on it as ground truth.

## 1. Change-to-Document Update Matrix

| What Changed | Required Documentation Update |
| :--- | :--- |
| Added, removed, renamed, or moved files in `src/`, `worker/`, `scripts/`, `scripts/lib/`, or `tests/` | Update [`ARCHITECTURE.md`](../../ARCHITECTURE.md) Section 4 (Module Map), Section 6 (Pipelines), Section 7 (Dead-Code Entrypoints / Isomorphic Spine / Complexity Hotspots), and/or Section 9 (QA Matrix) + metadata counts. |
| Added/changed Worker `/api/*` routes, `_routes.json`, `_headers`, KV key prefixes, `caches.default` TTLs, or `sw.js` caching rules | Update [`ARCHITECTURE.md`](../../ARCHITECTURE.md) Section 5 (Edge Workers & Caching Contracts) and Section 4.1 (`sw.js`). |
| Changed AI model pools, quota/overflow guards, semantic triage schemas, time-based NFL lifecycle windows, or `data/` JSON schemas | Update [`ARCHITECTURE.md`](../../ARCHITECTURE.md) Section 2 (AI/Quality-vs-Speed), Section 3 (Lifecycle Invariants), and/or Section 6.1 (Data Schema). |
| Added/removed QA test suites, `npm run test:*` scripts, or performance budgets | Update [`ARCHITECTURE.md`](../../ARCHITECTURE.md) Section 9 (QA Matrix) and, if `npm` commands changed, [`README.md`](../../README.md). |
| Added/changed user-facing features, navigation/tabs, editorial rules, or major product workflows | Update [`PRD.md`](../../PRD.md) (and [`ARCHITECTURE.md`](../../ARCHITECTURE.md) Section 8 if mobile UX/viewport invariants changed). |
| Changed agent workflows, critical layout invariants, or strict naming/editorial rules | Update [`AGENTS.md`](../../AGENTS.md) and [`GEMINI.md`](../../GEMINI.md) identically (avoid duplicating volatile file/version counts that live in `ARCHITECTURE.md`). |

## 2. Anti-Churn & Quality Standards

1. **Skip When Contracts Don't Change**: Do **not** churn docs for pure scheduled data refreshes, internal bug fixes that preserve documented contracts, minor CSS spacing tweaks, or copy polish that leaves module boundaries, routes, invariants, and test suites unchanged.
2. **Verify Against Actual Repo State**: Never guess counts, routes, KV keys, or file paths—verify them against `src/`, `worker/`, `scripts/`, `tests/`, `sw.js`, and `package.json` before editing.
3. **Protect Dead-Code Assessment Accuracy**: Any new dynamically loaded file (e.g., Web Worker, HTML script/style entry, Worker build-rewritten import, CLI script, or `window.*` global) MUST be recorded in `ARCHITECTURE.md` Section 7.1, and any newly removed module MUST be removed from `ARCHITECTURE.md` and `sw.js` `CORE_ASSETS`.
4. **Stay Scannable & Compliant**: Prefer concise tables and bullet points over long prose, and strictly follow `.agents/rules/no-nerd-hq.md`.
