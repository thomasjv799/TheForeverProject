# shared/data

The API adapters every variant uses in API mode (`VITE_DATA_SOURCE=api`). Each
module calls the generated client in `shared/api` and hands the screens data in
the mock's shapes from `shared/mock`, so a variant's pages work the same on
either source.

- `apiBase.ts`: the client on `/api/v1`, and member ids ↔ the mock's member
  slugs (`loadMembers` first).
- `filesApi.ts`: uploads; the other modules attach what it returns.
- One module per API area: `tasksApi`, `calendarApi`, `budgetApi`, `guestsApi`,
  `logisticsApi`, `vendorsApi`, `documentsApi`, `shoppingApi`, `myspaceApi`,
  `journeyApi`.

A variant imports them through the `@data` alias (its `vite.config.ts` and
`tsconfig.json`), alongside `@api` and `@mock`. They hold no state and know
nothing of a variant's store or pages: when the API's shape changes, change
`docs/openapi.yaml`, regenerate `shared/api`, then fix these once.
