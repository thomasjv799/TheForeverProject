# 3. Coordinators and helpers sign in from day one

- Status: **Accepted** (Thomas, 2026-12-09)
- Date: 2026-12-09
- Issue: #6 (spec #1's open question)

## Context

Spec #1 left open whether coordinators and helpers can sign in from the start, or only once the couple is using the app.

## Decision

From #6 onwards, a partner can invite someone as `partner`, `coordinator` or `helper`. The invited person joins in that role the first time they sign in with Google using the invited email.

- `GET /me` returns `can`, one level per area for that role, taken from `docs/access.md`. The table lives in `forever_api/access.py`, which is the start of #7's access-policy module.
- Only partners can list, create or revoke invites. Coordinators and helpers get 403.

## Related rules settled in #6

- **One workspace per person.** You can't invite an email that already belongs to a workspace: the API returns 409 `/problems/already-a-member`.
  - This covers a partner who signed in early and got an empty workspace of their own.
  - Clearing that empty workspace is a manual job for now.
  - Since #31 this no longer happens: only emails on `WORKSPACE_CREATORS` can create a workspace, and prod's list holds only the creating partner. A partner who signs in before their invite is told it's invite-only, gets no workspace, and joins once invited.
- **At most two partners.** A workspace can't have more than two partners, counting pending partner invites (409 `/problems/partner-limit`). Revoking a pending invite frees its slot.
- **Joining needs a verified email.** You join by the email Google verifies, compared without case. A revoked invite can't be used to join.

## Consequences

- **Coordinator and helper access is area-level for now.** Until #7, `can` says what each area allows them. Item-level scope (sides, functions, task owners) is enforced as each area's routes are built, through `access.py`.
- **The access tests are written.** #6's tests already check that coordinators and helpers are refused member management.
