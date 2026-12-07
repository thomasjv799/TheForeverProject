# The Forever Project

*Everything before forever.*

A private shared workspace for an engaged couple in India to plan their wedding together, prepare individually, and later run their life together.

**Plan together. Prepare individually. Grow together.**

## Status

Design phase. High-fidelity UI mockups exist for most core screens; several modules are still empty states. See [`docs/PLAN.md`](docs/PLAN.md) for what's done, the feedback applied so far, and what's next.

- Live design canvas (Claude Design): https://claude.ai/artifact/DiGF9BfKRhyES3f55iQ5sg
- Original product/UI spec: [`docs/original-spec.md`](docs/original-spec.md)

## Repo layout

```
README.md
CLAUDE.md               context for picking the work up in Claude Code
docs/
  PLAN.md               status, decisions, feedback log, backlog
  original-spec.md      the master prompt + per-screen spec (Part A / Part B)
design/
  canvas/               source of the design canvas, one file per artboard
    canvas.json         artboard layout and titles
    *.dc.html           artboards (Design Component format)
```

### About `design/canvas/`

These files are the exact source of the Claude Design canvas. Each `*.dc.html` is one screen; the markup inside `<x-dc>` is plain HTML with inline styles, and the `<script data-dc-script>` block holds the screen's sample data and interactions (`renderVals()` returns the values the template binds with `{{ }}`).

They render inside the Claude Design viewer (they load its `support.js` runtime), so opening them directly in a browser won't work. Treat them as a precise visual and data reference when building the real app: colours, spacing, copy, sample data and interactions are all there.

Shared pieces: `Sidebar.dc.html`, `Topbar.dc.html` and `ModuleShell.dc.html` (empty-state template) are imported by the other screens.
