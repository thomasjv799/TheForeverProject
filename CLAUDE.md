# CLAUDE.md

Context for continuing The Forever Project in Claude Code.

- What it is: a wedding-planning workspace for one couple, split into **Our space** (shared) and **My space** (private per partner). Read `docs/original-spec.md` for the full product and UI spec, and `docs/PLAN.md` for status, design tokens, feedback already applied and the backlog.
- Architecture: one shared API (`docs/API.md`), several UI variants on top of it. Variants may look and move differently but must use only the API's data; add any new data to `docs/API.md` first.
- Current phase: UI design. Variants live in `design/variant-a-editorial/`, `design/variant-b-fluid/` and `design/variant-c-claude-design/` (a full clickable prototype; its README lists the UX worth carrying over). All three are Claude Design source (`*.dc.html`); A and B are also on the live canvas linked in the README. Clickable wireframes for all three live in `apps/` (React + Vite + TS). Variant A imports mock data from `shared/mock/` and, in API mode, the API adapters in `shared/data/`; B and C use their own pinned copies (see below). Keep `shared/mock/` in step with `docs/API.md`, and run each app's `tests/smoke.py` after changes.
- Variant A is the production UI (#27). Variants B and C are frozen on mock data (#28): each builds from its own pinned copy of the mock and data layer in `src/pinned/`, so API and `shared/` changes are made for Variant A only. Don't update B or C to follow the API, and don't run their API-mode smoke tests (retired). `docs/frozen-variants.md` lists what bringing either back would take.
- When designing new screens in Variant A, match what's there: Playfair Display for display text (no italics), Inter for UI, palette and urgency colours from `docs/PLAN.md`, flat rows with hairline dividers over boxed cards, INR lakh formatting.
- Variant B follows Apple's fluid-interface rules: system font, translucent materials, grouped lists, springs, interruptible gestures, reduced-motion and reduced-transparency fallbacks.
- Never show what a partner keeps Private in My space to the other partner: Private items show as status only (rings, "4/5 done"), Visible items read-only, the Journal never (ADR 0006). Coordinators and helpers see none of My space.
- The budget must follow the user's Sheets template (see `docs/PLAN.md`), with user-editable columns.
- Next up: design the empty modules listed in the backlog, then the gaps in existing screens.

## Agent skills

### Issue tracker

GitHub Issues in thomasjv799/TheForeverProject, via the gh CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
