# سند — Sanad

Arabic-first, multi-tenant portal for submitting requests and following them through an approval path.
Built as a portfolio project: a real Angular 22 client against a real ASP.NET Core 8 API, both deployed.

- **App:** https://sanad-portal-phi.vercel.app
- **API:** https://sanad-api-v8l5.onrender.com (health: `/health`)
- **API repo path:** `api/Sanad.Api` — the same code that is deployed, built by `api/Dockerfile`

> **Cold start:** the API runs on Render's free tier, which sleeps after 15 idle minutes.
> The first request after a sleep can take 30–60 seconds. The login screen shows a note
> when a sign-in is taking longer than usual instead of spinning silently. No paid plan,
> no card, and no upgrade is attached to either deployment.

## Demo accounts

All three use the password `Sanad!2026`.

| Email | Role | What they can do |
| --- | --- | --- |
| `ahmed@sanad.demo` | Requester | Create and follow their own requests |
| `sara@sanad.demo` | Officer | See the queue and approve or reject |
| `admin@sanad.demo` | Admin | Everything, including other people's requests |

The data is seeded demo data and resets when the API container restarts.

## What is actually implemented

**Client (Angular 22, standalone, zoneless)**

- Lazy-loaded routes for every feature area; the login and shell bundles stay small.
- `@defer` on the dashboard chart so the first paint does not wait for it.
- NgRx entity store for server state: list, detail, optimistic approve/reject with rollback on failure.
- Server-side paging, filtering and sorting, all reflected in the URL, so a filtered list is a shareable link.
- Multi-step request wizard: `FormArray` line items, a cross-field validator (`claimConsistency`),
  draft autosave to `localStorage`, and a `canDeactivate` guard that asks before dropping a half-filled form.
- File upload with progress events and type/size validation.
- Arabic first with a real English switch: `dir` flips on `<html>`, styles are logical
  (`margin-inline-start`, `padding-block`), and all dates, numbers and currency go through `Intl`
  with the active locale.
- Accessibility: keyboard-navigable table and dialogs, focus restoration, ARIA labels,
  skip link, and axe assertions in the test suite.

**API (ASP.NET Core 8, EF Core, SQLite)**

- JWT access tokens (15 min) plus rotating refresh tokens; reuse of a rotated token is rejected.
- Role and tenant claims enforced server-side, not just hidden in the UI.
- Paging, filtering, sorting, status facets and a summary endpoint computed in SQL.
- Conflict handling: a second decision on the same request returns `409` instead of overwriting.
- Attachment upload with content-type and size validation, plus download by id.
- OpenAPI document at `/openapi/v1.json` (Development environment).

## Architecture decisions

**ADR-001 — NgRx for server state, signals for session and UI.** The request list is a cache of
server data with paging, filters and optimistic writes; that is exactly the shape a store with
entities, effects and rollback handles well. The session, the language and dialog visibility are
local, synchronous and read by guards and interceptors, so they are signals.

**ADR-002 — One refresh at a time.** `RefreshCoordinator` shares a single in-flight refresh across
every request that got a 401, so a burst of failures produces one refresh call and one replay per
request rather than a refresh storm.

**ADR-003 — Errors are normalised at the edge.** `normalizeError` turns any `HttpErrorResponse`
into one `ApiError` shape with Arabic and English messages, so no component ever reads a raw
HTTP error or invents its own copy.

**ADR-004 — Arabic is the source language.** Copy is written in Arabic first and translated to
English, not the reverse; layout is built for RTL and mirrors for LTR.

## Tests

```bash
cd web
npm test          # unit and component tests (Vitest)
npm run test:ci   # same, plus the coverage gate
npm run e2e       # Cypress against a running API (see below)
```

37 unit/component tests across 9 spec files cover the refresh queue, optimistic rollback,
the cross-field claim validator, route guards, error normalisation, Intl formatting, and axe
accessibility assertions on the login screen. Measured coverage at the time of writing:
statements 39.1%, branches 42.5%, functions 28.6%, lines 43.5%. `scripts/check-coverage.mjs`
holds the build to a floor just below those numbers so coverage cannot silently drop.

Cypress specs in `web/cypress/e2e` run the real lifecycle against the real API: sign in, list,
open a request, approve it as an officer, and load the wizard. The CI E2E job starts the .NET API
on `127.0.0.1:5099`, serves the production build on `:4300`, and runs the specs against both.

## CI

`.github/workflows/ci.yml` runs four jobs on every push and pull request:

1. **api** — restore and build the .NET solution.
2. **web** — Prettier check, typecheck, unit tests with the coverage gate, production build
   (the build fails if the initial bundle exceeds its budget).
3. **e2e** — Cypress against a freshly built API and the production bundle.
4. **lighthouse** — Lighthouse CI against the static build, asserting performance ≥ 0.85,
   accessibility ≥ 0.95, best practices ≥ 0.9, plus LCP, TBT and CLS budgets
   (`web/lighthouserc.json`).

Vercel's Git integration deploys `main` to production, and Render redeploys the API from the same
commit, so the two deployments never drift.

## Performance

- Every feature route is lazy; the initial bundle is ~518 kB against a 540 kB warning and 580 kB
  error budget, so a regression fails the build rather than being noticed later.
- The dashboard chart is deferred, so it never blocks the first paint.
- Static assets are served with immutable caching headers (`web/vercel.json`).

## Running it locally

```bash
# API
cd api/Sanad.Api
export JWT_SIGNING_KEY="a-32-character-key-for-local-development"
dotnet run --urls http://127.0.0.1:5099

# Client
cd web
npm install
npm start          # http://localhost:4200, proxies nothing: it calls 127.0.0.1:5099 directly
```

`web/src/environments/environment.ts` points at the local API;
`environment.production.ts` points at the deployed one, swapped in by the production
`fileReplacements` entry in `angular.json`.

## Repo layout

```
api/Sanad.Api        ASP.NET Core 8 API (EF Core, JWT, SQLite)
api/Dockerfile       container image used by Render
web/                 Angular 22 client
web/cypress/e2e      end-to-end specs
web/lighthouserc.json
render.yaml          Render blueprint for the API service
.github/workflows    CI
```
