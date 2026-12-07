# CLAUDE.md

Context for continuing The Forever Project in Claude Code.

- What it is: a wedding-planning workspace for one couple, split into **Our space** (shared) and **My space** (private per partner). Read `docs/original-spec.md` for the full product and UI spec, and `docs/PLAN.md` for status, design tokens, feedback already applied and the backlog.
- Current phase: UI design. The design lives in `design/canvas/` (Claude Design source, one `*.dc.html` per screen) and on the live canvas linked in the README. No app code yet.
- When designing new screens, match what's there: Playfair Display for display text (no italics), Inter for UI, palette and urgency colours from `docs/PLAN.md`, flat rows with hairline dividers over boxed cards, INR lakh formatting.
- Never show one partner's private details to the other; show status only (rings, "4/5 done").
- The budget must follow the user's Sheets template (see `docs/PLAN.md`), with user-editable columns.
- Next up: design the empty modules listed in the backlog, then the gaps in existing screens.
