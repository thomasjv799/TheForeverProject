# shared/data

The API adapters Variant A uses in API mode (B and C are frozen on pinned copies, see `docs/frozen-variants.md`) (`VITE_DATA_SOURCE=api`). Each
module calls the generated client in `shared/api` and hands the screens data in
the mock's shapes from `shared/mock`, so a variant's pages work the same on
either source.

- `apiBase.ts`: the client on `/api/v1`, and member ids ↔ the mock's member
  slugs (`loadMembers` first).
- `filesApi.ts`: uploads; the other modules attach what it returns.
- One module per API area: `tasksApi`, `calendarApi`, `budgetApi`, `guestsApi`,
  `logisticsApi`, `seatingApi` (reception tables, households), `vendorsApi`, `documentsApi`, `shoppingApi`, `myspaceApi`,
  `journeyApi`, `connectionsApi` (the caller's connected MCP clients and the
  activity feed, with `via` for changes made through MCP, #20),
  `calendarFeedApi` (the caller's private `.ics` link for Google and Apple
  Calendar; its URL comes back only when it's made, #22), `slackApi` (the caller's
  Slack check-in: a one-time code, the hour, unlink, #64), and `alertsApi`
  (the caller's email alerts and who else gets them, #64).
- `sessionApi.ts`: who is signed in (`currentSession` from `/me`, a 401 means
  signed out), `signInHref(returnTo)`, `signOut`, and `onSignedOut`, called on
  any 401 from the client, so an expired session can show the sign-in screen (#30).
- `onboardingApi.ts`: `finishOnboarding(skipped)`, which ends the Workspace's
  Onboarding; whether the caller is due it is `Me.onboarding` (#37). Its steps
  save through the other modules (`calendarApi.createFunction`, ...). #39 adds
  `finishPersonalOnboarding()` (`POST /me/onboarding`: the caller's personal
  steps, `Me.personalOnboardedAt`), step 5's `partnerState`, `invitePartner`
  and `revokeInvite`, Members' `loadInvites` and `invite` (any role, #49), and `personalTarget`/`setPersonalTarget` for the
  invited Partner's first step.

- `sync.ts`: for a variant whose screens edit a local store (written for B and C, which are now frozen on their own pinned copies of it, #28; no current app imports this one). Diff
  functions compare a slice before and after a change and send the difference
  through the adapters above, in one ordered write queue, then reload that
  slice. `fromServer` applies loads without echoing them back; `apiId` maps a
  row the screens just made to the id its POST returned. This is the one module
  with state (the queue and that id map), one copy per app bundle.

A variant imports them through the `@data` alias (its `vite.config.ts` and
`tsconfig.json`), alongside `@api` and `@mock`. Apart from `sync.ts` they hold no state, and none
knows a variant's store or pages: when the API's shape changes, change
`docs/openapi.yaml`, regenerate `shared/api`, then fix these once.
