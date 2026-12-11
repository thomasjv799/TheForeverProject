# shared/api

The TypeScript client for the Forever API, for every app.

- `schema.d.ts` is **generated** from [`docs/openapi.yaml`](../../docs/openapi.yaml). Don't edit it; change the spec, then regenerate.
- `client.ts` wraps [openapi-fetch](https://openapi-ts.dev/openapi-fetch/) with the paths from `schema.d.ts`: `createApi(baseUrl)`, `must(call)` and `ApiProblem`.

```bash
npm ci                # once; the apps' postinstall runs it too
npm run generate      # after changing docs/openapi.yaml
npm run check         # fails if schema.d.ts is out of date with the spec
```

This package pins TypeScript 5 only for the generator (openapi-typescript needs it); the apps type-check the generated types with their own TypeScript.
