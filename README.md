# Sanad — سند

An Arabic-first portal where people submit requests (claims, permits, purchases) and follow them through a real approval path, with roles, audit, reports and a bilingual right-to-left interface. The client is Angular 22, the API is ASP.NET Core 8, and both are deployed and live, not a local demo.

- **App:** https://sanad-portal-phi.vercel.app
- **Verify a letter:** https://sanad-portal-phi.vercel.app/verify
- **API:** https://sanad-api-v8l5.onrender.com (health: `/health`, OpenAPI in Development: `/openapi/v1.json`)

> **Cold start:** the API runs on Render's free tier, which sleeps after 15 idle minutes. The first request after a sleep can take 30 to 60 seconds, and the login screen says so instead of spinning silently. No paid plan, no card, nothing to upgrade.

![Dashboard](docs/screenshots/dashboard.png)

## Demo accounts

All three use the password `Sanad!2026`. The sign-in page has a button for each one that fills the form.

| Email | Role | What they can do |
| --- | --- | --- |
| `ahmed@sanad.demo` | Requester | Create requests and follow their own |
| `sara@sanad.demo` | Officer | Work the queue, approve or reject, use the assistant |
| `admin@sanad.demo` | Organisation admin | Everything, including other people's requests and the audit log |

The data is seeded demo data, rebuilt when the API container restarts. Request `SND-2026-0028` carries a small synthetic invoice so the assistant's document check can be tried from the UI: open it as Sara or the admin, then press "Check this document" on the attachment.

## What it does

- **Requests:** a multi-step wizard with line items, cross-field validation, draft autosave and a guard that asks before dropping a half-filled form. File upload with type and size checks.
- **Approvals:** an officer queue with server-side paging, filters, sorting and saved views, all reflected in the URL so a filtered list is a shareable link. Bulk approve and reject, and a second decision on the same request returns `409` instead of overwriting the first.
- **Roles:** Requester, Officer and Admin, enforced by claims on the server, not only hidden in the UI.
- **Reports and charts:** totals, approval rate, average and median decision time, amount, breakdowns by status, type and priority, plus CSV export.
- **Audit log:** every state change with actor, type and date filters and its own CSV export.
- **Notifications:** a queue of events per user with read state.
- **Bilingual AR/EN with real RTL:** `dir` flips on `<html>`, styles are logical (`margin-inline-start`, `padding-block`), and dates, numbers and currency go through `Intl`.
- **AI assistant for officers:** a draft reply with a suggested type and priority, a reason line, missing documents, and a Checks row that compares the claimed amount with the line items. The draft streams into the panel and can be stopped. There is also a "ask about the numbers" box on Reports that answers only from the figures the API sends.

- **Document check:** an officer can send one attachment to the model and get findings back, with the document total compared against the claimed amount. The file is read once and never stored or changed.
- **Queue triage:** one call orders the open requests by due date and urgency, with a short reason per row, so the list can explain why those requests come first.
- **Decision letter:** on an approved or rejected request the officer downloads an official Arabic PDF with the organisation letterhead, a QR code and the written reason. The letter is refused (`409`) until a reason is written. Its reference can be checked by anyone at `/verify`, which shows the reference, the decision and the date and nothing else.

| Request detail with the assistant | Reports |
| --- | --- |
| ![Request detail](docs/screenshots/request-detail-assistant.png) | ![Reports](docs/screenshots/reports.png) |

<img src="docs/screenshots/mobile-arabic.png" alt="Requests list in Arabic on a phone" width="320">

## Stack

**Client:** Angular 22.3 (standalone components, signals, zoneless), NgRx 22 for server state, `@ngx-translate/core` 18, Chart.js 4, Lucide icons, Tailwind via PostCSS, Vitest for unit tests, Cypress for end to end, Lighthouse CI for budgets.

**API:** ASP.NET Core 8 on `net8.0`, EF Core 8.0.11 with SQLite, JWT bearer authentication with rotating refresh tokens, Swashbuckle for OpenAPI, xUnit for tests. The Gemini call is plain `HttpClient` against the REST API, so there is no vendor SDK to keep current.

**Hosting:** Vercel for the client (static build), Render for the API (Docker, free plan), GitHub Actions for CI.

## Architecture

```
                    ┌──────────────────────────────┐
   browser  ───────▶│  Angular 22 (Vercel)         │
                    │  routes lazy-loaded          │
                    │  NgRx entity store           │
                    │  signals for session + UI    │
                    └──────────────┬───────────────┘
                                   │  HTTPS, JSON, Bearer token
                                   │  (one refresh at a time on 401)
                    ┌──────────────▼───────────────┐
                    │  ASP.NET Core 8 (Render)     │
                    │  minimal API endpoints       │
                    │  role + tenant claims        │
                    │  EF Core 8                   │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  SQLite (file on /tmp)       │
                    │  seeded demo data            │
                    └──────────────────────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  Gemini REST API             │
                    │  draft, reports answers      │
                    └──────────────────────────────┘
```

The assistant is server-side on purpose: the API key never reaches the browser, the prompt is built from the request the caller is allowed to see, and the model's answer is parsed before anything is returned. The Checks row is computed from the request's own numbers, never asked of the model.

### Design decisions

- **NgRx for server state, signals for session and UI.** The request list is a cache with paging, filters and optimistic writes, which is what a store with entities and rollback is for. The session and the language are local and read by guards and interceptors, so they are signals.
- **One refresh at a time.** A coordinator shares a single in-flight refresh across every request that got a `401`, so a burst produces one refresh and one replay per request.
- **Errors normalised at the edge.** One `ApiError` shape with Arabic and English messages, so no component reads a raw HTTP error.
- **Arabic is the source language.** Copy is written in Arabic first, then translated; layout is built for RTL and mirrors for LTR.

## Run it locally

You need .NET 8 SDK and Node 22.

```bash
# 1. API
cd api/Sanad.Api
export JWT_SIGNING_KEY="a-32-character-key-for-local-development"
export DB_PATH="./sanad.db"          # optional; defaults to a local file
export CORS_ORIGINS="http://localhost:4200"
dotnet run --urls http://127.0.0.1:5099
```

The first start creates the SQLite file and seeds it: users, request types, and a set of requests in different states. The seed carries a version number; when it changes the API rebuilds the database instead of serving stale demo data.

```bash
# 2. Client, in a second terminal
cd web
npm install
npm start            # http://localhost:4200, talks to 127.0.0.1:5099
```

`web/src/environments/environment.ts` points at the local API; `environment.production.ts` points at the deployed one, swapped in by the `fileReplacements` entry in `angular.json`.

### Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `JWT_SIGNING_KEY` | API | Signing key for access tokens. Required in production. |
| `DB_PATH` | API | SQLite file path. Render uses `/tmp/sanad.db`. |
| `CORS_ORIGINS` | API | Comma-separated allowed origins. |
| `PORT` | API | Port to listen on when the host sets one. |
| `GEMINI_API_KEY` | API | Enables the assistant. Without it the assistant endpoints report not configured and the UI hides the controls. |
| `GEMINI_MODEL` | API | Preferred model, for example `gemini-3-flash-preview`. It is a preference, not a lock: the API falls through to the next known model on `429`, `404` or `503`. |
| `AI_DIAGNOSTICS` | API | Set to `1` to expose the admin diagnostics endpoints (`/api/ai/models`, `/api/ai/diag`). Off by default. |

## Tests and CI

```bash
cd web
npm test             # 60 unit and component tests in 15 files (Vitest)
npm run test:ci      # same, plus coverage and a floor that fails the build
npm run e2e          # Cypress against a running API
npm run lighthouse   # Lighthouse CI budgets
```

Current coverage: statements 48.1%, branches 47.0%, functions 38.0%, lines 49.7%. `web/scripts/check-coverage.mjs` holds the build to a floor just below those numbers so coverage cannot quietly drop.

The API test project covers the assistant's prompt building, JSON parsing and the fallback behaviour when a model is refused.

`.github/workflows/ci.yml` runs four jobs on every push and pull request:

1. **api** restores, builds and tests the .NET solution.
2. **web** runs Prettier, typecheck, the unit tests with the coverage gate, and a production build that fails if the initial bundle passes its budget.
3. **e2e** starts the API on `127.0.0.1:5099`, serves the production bundle on `:4300`, and runs Cypress against both.
4. **lighthouse** asserts performance ≥ 0.85, accessibility ≥ 0.95, best practices ≥ 0.9, plus LCP, TBT and CLS budgets (`web/lighthouserc.json`).

Vercel deploys `main` to production and Render redeploys the API from the same commit, so the two never drift.

## Repo layout

```
api/Sanad.Api          ASP.NET Core 8 API (EF Core, JWT, SQLite)
api/Sanad.Api.Tests    xUnit tests for the assistant
api/Dockerfile         image used by Render
web/                   Angular 22 client
web/cypress/e2e        end to end specs
web/lighthouserc.json  Lighthouse budgets
docs/screenshots       the images in this README
render.yaml            Render blueprint for the API service
.github/workflows      CI
```
