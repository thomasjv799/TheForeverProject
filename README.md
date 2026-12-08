# The Forever Project

*Everything before forever.*

A private shared workspace for an engaged couple in India to plan their wedding together, prepare individually, and later run their life together.

**Plan together. Prepare individually. Grow together.**

## Status

Design phase. High-fidelity UI mockups exist for most core screens; several modules are still empty states. See [`docs/PLAN.md`](docs/PLAN.md) for what's done, the feedback applied so far, and what's next.

- Live design canvas (Claude Design): https://claude.ai/artifact/DiGF9BfKRhyES3f55iQ5sg
- Original product/UI spec: [`docs/original-spec.md`](docs/original-spec.md)

## How the repo is organised

One product, one shared API, several UI variants. Every variant reads and writes the same data through the API in [`docs/API.md`](docs/API.md); only the presentation differs. A variant can be picked per user or device, or one can be chosen as the final design.

```
README.md
CLAUDE.md                     context for continuing in Claude Code
docs/
  API.md                      shared data model and endpoints (draft), the contract every UI uses
  PLAN.md                     status, design tokens, feedback log, budget template, backlog
  original-spec.md            the master prompt + per-screen spec
design/
  variant-a-editorial/        Variant A: Playfair + Inter, editorial look, all screens
  variant-b-fluid/            Variant B: Apple-style fluid UI, springs and materials, in progress
  variant-c-claude-design/    Variant C: a full clickable prototype (open The_Forever_Project.html)
```

Each variant folder has a README; A and B also hold a `canvas.json` (artboard layout).

### About the `*.dc.html` files

These files are the exact source of the Claude Design canvas: one file per screen. The markup inside `<x-dc>` is plain HTML with inline styles. The `<script data-dc-script>` block holds the screen's sample data and interactions; `renderVals()` returns the values the template binds with `{{ }}`.

They render inside the Claude Design viewer (they load its `support.js` runtime), so opening them directly in a browser won't work. Treat them as a precise reference for colours, spacing, copy, sample data and interactions when building each UI.
