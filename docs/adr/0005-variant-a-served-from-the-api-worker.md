# 5. Variant A is served from the API's Worker

- Status: **Accepted** (Thomas, 2026-12-21)
- Date: 2026-12-21

## Context

Prod served the API only until a UI variant was picked. Variant A (Editorial) was picked on 2026-12-21, and it needs a home on the web next to the API.

## Decision

The API's Worker serves Variant A's built files as Workers static assets: the app at `/`, the API at `/api/v1`, on one origin. CI builds Variant A in API mode and ships it in the same `wrangler deploy` as the API, so main deploys both to dev and a `v*` tag deploys both to prod.

## Considered options

- **A separate Cloudflare Pages site** (rejected). It was proposed to save request quota, but it saves none: requests for static assets don't run the Worker and are free and unlimited, while API calls count either way. And `pages.dev` and `workers.dev` are both public suffixes, so the API's sign-in cookie would be third-party there, which Safari blocks. Working around that needs a Pages Function proxying `/api`, and every proxied call does count against the Workers request limit.

## Consequences

- The sign-in cookie is first-party and needs no CORS or proxy in prod. The Vite dev proxy stays for local work only.
- The UI and API can't drift apart: one deploy carries both.
- The Worker's own `/` page is retired. Variant A's sign-in screen becomes the home page Google's consent screen links to, and `/privacy` stays a Worker page.
