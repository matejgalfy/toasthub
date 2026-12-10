# Toasthub — Agent & Contributor Guide

How to work in this repo. `docs/SPEC.md` says **what** to build, `docs/PLAN.md` says **in which order**
(milestones, status, handoff notes). This file says **how**.

## Workflow

Pick the path by size:

- **Small change** (a fix, a copy or style tweak, a refactor; no new rule, endpoint or table): just do it. Run
  the [checks](#checks) and update the docs it makes wrong.
- **Feature** (a new rule, endpoint, table, page or job): spec first, then code.
  1. Agree on the scope with the owner. If anything in the request is unclear (scope, behaviour, edge cases,
     who may do what, UI, limits), ask before writing SPEC or code, and keep asking until nothing is left open.
     Never fill a gap with a guess; a reasonable default counts only once the owner has confirmed it.
  2. Write it into SPEC: rules in §4, entities in §7, endpoints in §8, pages in §9. If it comes from §13 Future,
     move it out of there. Record the choices in §12.
  3. If it is bigger than one chat (about 25 files or more than one feature area), add a milestone under
     **Post-v1** in PLAN (next free `M<n>`, a Status row, Read and Scope like the others) and follow the
     milestone path.
  4. Build it along the [feature checklist](#feature-checklist).
- **Milestone** (from PLAN): read the milestone and **Handoff notes**, then only the SPEC sections it lists.
  Look at existing code only where it touches it. Stay inside Scope; write gaps into Handoff notes. Before the
  final commit (or PR): tick it in PLAN **Status** and add 2–5 lines to **Handoff notes**.

Every path ends with the SPEC §11 Definition of Done, scoped to the change.

Work directly on an up-to-date `main`. A branch `m<nn>-<slug>` or `feat/<slug>` with a PR into `main` is
optional: use one for parallel work or when you want a review first.

## Checks

Before the final commit (or PR), all of these pass:

```sh
bun run format:check && bun run lint && bun run typecheck && bun run test && bun run build
bun run e2e       # when web or an api route changed
bun run openapi   # when a route or a shared schema changed; commit openapi.json + schema.gen.ts
```

CI runs the same and fails if `openapi.json` is stale.

## Keeping docs current

Any change updates the docs it makes wrong, in the same commit. Where things go:

| What changed                                     | Update                                                   |
| ------------------------------------------------ | -------------------------------------------------------- |
| A business rule or behaviour                     | SPEC §4, and its row in PLAN → BR test checklist         |
| A table or column                                | SPEC §7                                                  |
| An endpoint (new, changed, removed)              | SPEC §8 (and `bun run openapi`)                          |
| A page or route                                  | SPEC §9                                                  |
| A choice someone might later question            | SPEC §12, next free `D<n>`                               |
| An open question answered / a new idea for later | SPEC §14 (tick it, link the `D<n>`) / SPEC §13           |
| A command, convention, helper, path or workflow  | `docs/AGENTS.md` (and `README.md` if it is a setup step) |
| Infra, env vars, secrets, deploy, backups        | `docs/DEPLOY.md`                                         |
| A milestone's scope, order or status             | `docs/PLAN.md`                                           |

Bump SPEC's `Last updated` date when you edit it. A rule that should hold from now on goes into this file;
Handoff notes are only for what the next person needs to pick up unfinished work.

## Owner's deployment notes

`DEPLOY-NOTES.md` in the repo root is the owner's personal notebook for learning deployment. It is gitignored. When the owner asks a question about deployment (infra, Docker, k8s, CI/CD,
hosting, env/secrets, backups, domains), add it under **Questions**: `### <date> — <question, as asked>`,
then a short answer (a few lines, with file links). Don't put anything else in it, and never commit it.

## Toolchain

- **Node 24 LTS** is the runtime (version in `.node-version`). **Bun** is only the package manager and script
  runner (version in `package.json` → `packageManager`). Never run app code with `bun` directly (SPEC §12 D5).
- Versions are pinned exactly. Don't add a dependency that SPEC §5 doesn't list without recording it in SPEC §12.

## Commands

Run from the repo root:

| Command                                                | What it does                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| `bun install`                                          | Install all workspaces; also installs the lefthook git hook           |
| `bun run dev`                                          | Build `shared`, then watch `shared`, run `api`, the worker and `web`  |
| `bun run build`                                        | Build every workspace in dependency order                             |
| `bun run lint`                                         | ESLint, zero warnings allowed                                         |
| `bun run format` / `bun run format:check`              | Prettier write / check                                                |
| `bun run typecheck`                                    | `tsc --noEmit` in every workspace                                     |
| `bun run test`                                         | Vitest in every workspace (api integration tests need Docker)         |
| `bun run e2e`                                          | Playwright against the dev stack (needs Postgres + Mailpit)           |
| `bun run --filter @toasthub/e2e perf`                  | p95 + LCP checks against a running prod stack (`docs/DEPLOY.md`)      |
| `bun run db:migrate`                                   | Apply Drizzle migrations to `DATABASE_URL` (from `apps/api/.env`)     |
| `bun run db:seed`                                      | Idempotent dev sample data (users, a clan, toasts); not in prod       |
| `bun run --filter @toasthub/api job <name>`            | Queue a job (`totw-draw`, `cleanup-photos`, …) for the running worker |
| `bun run --filter @toasthub/api admin:promote <email>` | Make a signed-up user an admin (bootstraps the first one, SPEC D52)   |
| `bun run openapi`                                      | Regenerate `apps/api/openapi.json` + the web client (commit both)     |
| `bun run gen:client`                                   | Only the web client: `openapi.json` → `web/src/api/schema.gen.ts`     |
| `bun run --filter @toasthub/<pkg> <script>`            | Run one workspace's script (`api`, `web`, `shared`, `e2e`)            |
| `bun run --filter @toasthub/api test:unit`             | api unit tests only (no Docker); `test:int` for integration           |
| `bun run --filter @toasthub/api db:generate`           | Generate a migration from the Drizzle schema (drizzle-kit)            |
| `bun run --filter @toasthub/api auth:schema`           | Print Better Auth's tables to `.generated/` to diff (SPEC D25)        |

Local services: `docker compose -f infra/docker/docker-compose.yml up -d` (Postgres, MinIO + bucket, Mailpit),
then `cp apps/api/.env.example apps/api/.env` once and `bun run db:migrate`.

Dev URLs: web http://localhost:5173, api http://localhost:3000 (`/healthz`, `/readyz`, docs at `/api/v1/docs`),
Mailpit http://localhost:8025, MinIO console http://localhost:9001.

Production images (SPEC §12 D59): `infra/docker/api.Dockerfile` (api, worker and one-off commands) and
`web.Dockerfile` (nginx; config in `infra/docker/nginx/`), both built from the repo root.
`docker compose -f infra/docker/docker-compose.yml --profile prod up --build` runs them on top of the local
services: migrations, then api + worker, and the app at http://localhost:8080 (dev database and credentials,
`NODE_ENV=production`). The E2E suite runs against it with `E2E_WEB_URL=http://localhost:8080
E2E_API_URL=http://localhost:8080`. The api image installs with `--omit peer`, so a **required** peer dependency
must be listed in `apps/api/package.json` (like `@opentelemetry/api` for pg-boss), or the image fails at runtime.

Kubernetes (SPEC §12 D60, runbook `docs/DEPLOY.md`): Kustomize `infra/k8s/base` + overlays `dev` (local k3d
cluster, MinIO and Mailpit inside) and `prod` (`toasthub.live` on the k3s VM shared with FitBond, Traefik,
TLS, MinIO at `s3.toasthub.live`, Sealed Secrets, D63); MinIO itself is `infra/k8s/minio/`. Always deploy
with `infra/k8s/deploy.sh <dev|prod> [image tag]`: it runs the `migrate` Job before the rollout. Cluster-wide
pieces (operators, issuer, CoreDNS rewrite) live in `infra/k8s/cluster/` and are applied once per cluster.

CI (`.github/workflows/ci.yml`) has four jobs: `check` (format → lint → typecheck → build → both k8s overlays
build → `openapi.json` is up to date, uploaded as an artifact), `test` (all tests, Testcontainers on the runner's
Docker), `e2e`, and `images` (after the other three: builds both images, and on `main` pushes them to GHCR as
`:<commit sha>` and `:latest`). `deploy.yml` deploys a SHA to prod and is only started by hand.
The pre-commit hook runs Prettier (auto-fix + re-stage) and ESLint on staged files. Don't bypass it with
`--no-verify`.

## Repo layout

```
apps/web          React SPA (Vite)            → src/components, src/features/<area>, src/pages, src/api, src/i18n
apps/api          NestJS on Fastify           → src/modules/<area>, src/config, src/db, src/common, src/jobs, test/
packages/shared   Zod schemas, DTO types, enums, achievement definitions — imported by web and api
e2e               Playwright tests (tests/, perf/, support/, fixtures/)
infra             docker/ and k8s/
docs              SPEC.md, PLAN.md, AGENTS.md, DEPLOY.md
```

### How `@toasthub/shared` is consumed

- `shared` is ESM and builds to `dist/` with `tsc`. Its `exports` has a custom condition `@toasthub/source` that
  points at `src/index.ts`.
- Typecheck, ESLint, Vite and Vitest use that condition (`customConditions` in `tsconfig.base.json`,
  `resolve.conditions` in Vite), so they read `shared` source directly with no build step.
- The api **build** (`apps/api/tsconfig.build.json`) turns the condition off and compiles against `shared/dist`.
  The api is CommonJS and loads the ESM `shared` through Node's `require(esm)`. So build `shared` before running
  the api. `bun run dev` and `bun run build` already do this.
- Inside `shared`, relative imports use the `.js` extension (`./health.js`), as NodeNext requires. Only
  erasable TypeScript syntax is allowed there (no `enum`, no `namespace`). Use `as const` objects with Zod enums.

## Code conventions

**General**

- TypeScript strict everywhere, plus `noUncheckedIndexedAccess`. No `any`, no non-null `!` (lint enforces most of
  this). Prefer `unknown` + Zod parsing at boundaries.
- File names are `kebab-case` (`health.controller.ts`, `toast-card.tsx`). React components are `PascalCase` named
  exports. No default exports, except where a tool requires one (config files).
- Import order: external packages, then `@toasthub/*`, then relative imports, with a blank line between groups.
- Comments explain _why_, not _what_. No TODO without a linked issue.
- All user-facing text goes through i18n with both `sk` and `en` keys. Day boundaries are always
  Europe/Bratislava (SPEC §12 D2). Use the shared time utils, never raw `Date` math.

**API (`apps/api`)**

- One NestJS module per feature area in `src/modules/<area>/`: `<area>.module.ts`, `<area>.controller.ts`,
  `<area>.service.ts`, plus `<area>.policy.ts` for pure permission logic where needed.
- Controllers stay thin: parse input, call a service, return a DTO. Business rules live in services or in pure
  functions, which are easy to unit test.
- Request and response shapes are Zod schemas in `packages/shared`. The api never defines its own copy of a DTO.
- Errors: throw `AppError(code, message)` (`src/common/errors/app-error.ts`) or Nest HTTP exceptions. The global
  filter maps them to the SPEC §8 format (rules in SPEC §12 D24). Never leak internal messages, stack traces or
  emails to clients.
- Config: read env only through `ConfigService.get('NAME')`. A new variable goes into `src/config/env.ts` (Zod) and
  `apps/api/.env.example`; one that prod needs also into the k8s `toasthub-config` ConfigMap (`infra/k8s/base` and
  overlays) or, if secret, into the `toasthub-app` Secret (dev overlay + `seal-secrets.sh`, `docs/DEPLOY.md`).
- Database: inject with `@Inject(DB) db: Database` (`src/db/db.module.ts`). Tables are exported from
  `src/db/schema/index.ts`; generate migrations with `db:generate`, never edit an applied one.
- Migrations must be **backwards compatible with the release before**: they run before the rollout, old pods
  keep serving on the new schema during it, a rollback deploys the old code without undoing them, and a deploy
  may follow a merge without anyone checking. So expand, then contract: add tables, nullable columns or columns
  with a default; drop, rename or tighten (`NOT NULL`, new constraint, type change) only in a later release, once
  no deployed version reads or writes the old shape. A rename is add new → write both and backfill → read new →
  drop old, over several releases. Note a pending contract step in SPEC §12 (like D67's `profile_visibility`).
- Lists: parse `pageQuerySchema` from `shared`, fetch `limit + 1` rows ordered by a unique keyset, and return
  `toPage(rows, limit, keysetOf)`. Read the cursor with `decodeCursor(cursor, keysetSchema)` (`src/common/pagination.ts`).
- A check-then-insert can lose a race to a unique index: catch it with `uniqueViolation(error)` (`src/db/pg-error.ts`,
  returns the index name) and answer with the 409 the check gives. Rules that depend on a clan lock its row first.
- Counts, streaks, stats, leaderboards and achievements filter `toast` with `countableToasts()`
  (`src/modules/toasts/countable-toasts.ts`: not deleted, not rejected, owner not banned). Never re-spell it.
- Likes live on a session's lead toast. Lists that show them get `likeCount`/`likedByMe` from `likeStats()`
  (`src/modules/toasts/like-stats.ts`); `canSeeToast()` (`users.policy.ts`: not removed) decides what may be liked.
  Every profile is public (SPEC §12 D67): no route hides anything per viewer, only moderation does.
- Feeds: the global feed and a clan's feed both come from `FeedService.list(viewerId, page, { clanId? })`
  (`src/modules/feed`); check access before calling it. Don't write another session-list query for a feed.
- Photos: store and sign through `StorageService` (`src/modules/storage`). Check `canSeePhoto()` (pure, in
  `src/modules/users/users.policy.ts`: present, not hidden, not removed) before you call `presignGet()`. New uploads go through `processPhoto()` (`toasts/photo-pipeline.ts`),
  never stored raw.
- Any new app instance (scripts, tests) uses `createFastifyAdapter()` + `await configureApp()` from `src/app.setup.ts`.
- Scheduled work runs only in the worker (`APP_ROLE=worker`, `src/jobs`): add a `JobName`, its cron in `JOB_SCHEDULES`
  and a handler in `JobsService` that is safe to run twice (pg-boss retries). Business logic stays in a module service.
- Don't log emails, tokens or auth headers (the pino redaction and the email masking on every line are a safety
  net, not a licence).
- Rate limits: `consumeRateLimit(db, '<prefix>:<key>', { window, max }, { cost })` from `src/common/rate-limit.ts`.
  It counts in Postgres, so every api replica shares the limit (SPEC §12 D61). Never keep a counter in memory.
- Don't use `import type` for classes that Nest injects. DI needs the runtime reference for decorator metadata.
- Every route needs an active session unless marked `@Public()` or `@OptionalAuth()` (global `SessionGuard`).
  Admin routes add `@UseGuards(AdminGuard)`. Get the caller with `@CurrentUser()` (or `@OptionalUser()` on
  `@OptionalAuth()` routes). Never return another user's email (only the `/admin/users` items carry one, D52).

**Web (`apps/web`)**

- Pages in `src/pages`, feature-specific components and hooks in `src/features/<area>`, shared UI in
  `src/components`. Server state goes through TanStack Query hooks around the generated client in `src/api`.
- Mobile-first: design at 360 px, then scale up. Accessibility: labels, keyboard navigation, alt text (jsx-a11y
  lint helps, but doesn't replace checking).
- `@/` is `apps/web/src`. It counts as a relative import: external, then `@toasthub/*`, then `@/…` and `./…`.
- **Styling:** every colour, the radius, the font and the layout widths are tokens in `src/styles/theme.css`
  (light + dark side by side; dark follows the system). Use only the semantic classes (`bg-primary`,
  `text-muted-foreground`, `bg-heat-2`, `max-w-content`), never raw Tailwind palette colours or hex values, so
  a redesign stays a one-file change. A new token goes into `theme.css` and the `@theme inline` map in
  `src/styles/index.css`. Preview tokens and components at `/dev/ui` (dev builds only).
- shadcn/ui: add components from `apps/web` with `bunx shadcn@4.23.0 add <name>` (they land in
  `src/components/ui`, which we own and may edit). Replace raw colours they ship with (`text-white`) by tokens.
  The main sections live in `src/components/layout/nav-items.ts` (tab bar and top nav both read it).
- Show a user with `<UserAvatar name avatarId />` (`src/components/user-avatar.tsx`): the preset picture, or
  initials when `avatarId` is `null`. The pictures are `src/assets/avatars/*.webp`, listed by id in `AVATARS`
  (SPEC §12 D55). A clan is `<ClanAvatar name avatarId />` (`src/components/clan-avatar.tsx`, `CLAN_AVATARS`,
  pictures in `src/assets/clan-avatars/`, D58); pass `decorative` where the clan name is already next to it.
- i18n: `t()` keys are typed against `en.json`; add every key to `sk.json` too (a test compares them). Dates
  and numbers go through `useFormat()` (`src/i18n/format.ts`): instants are shown in Europe/Bratislava time,
  `LocalDate` strings never shift a day.
- API calls: `unwrap(api.GET('/api/v1/…'))` inside a TanStack Query hook. It throws `ApiError` (`code`,
  `status`, `fields`); show `t(errorMessageKey(error))`. Never hand-write a request or response type.
- Route guards (`src/features/auth/guards.tsx`) are layout routes: `RequireAuth` > `RequireOnboarded` >
  `RequireAdmin`, plus `AllowGuestOrOnboarded` for `/home` and `RedirectIfAuthenticated` for `/login`. Read the
  user with `useUser()` (or `useSession()` on routes guests can visit).
- The session is the `['me']` query (`features/auth/me-query.ts`): `null` = signed out. Any 401 sets it to
  `null`, so the guards send the user to `/login`. Change the own profile with `useUpdateMe()`
  (`features/account`), which writes the response back into that query. Language changes go through
  `useChangeLocale()` (saves to `/me` when signed in), never `changeLocale()` directly from UI.
- A feed is `<FeedList feed empty />` (`features/feed/feed-list.tsx`) around an infinite query of `FeedPage`.
  Likes go through `useToggleLike()` (`features/feed/feed-api.ts`), which updates every loaded feed at once. A
  mutation that adds, changes or removes sessions, or changes how a user is shown, also invalidates
  `{ predicate: isFeedQuery }` (the global feed and every clan feed).
- Short notices (achievements, errors after an action) are `toast.success()` / `toast.error()` from `sonner`;
  the one `<Toaster>` is mounted in `app.tsx`. Plurals use i18next `_one`/`_other` keys in `en.json` and
  `_one`/`_few`/`_many`/`_other` in `sk.json` (the i18n test checks both).

## Feature checklist

The usual touchpoints of a feature that crosses the stack. Skip what doesn't apply.

**shared**: request and response Zod schemas and enums in `packages/shared` (erasable TS, `.js` imports).

**api**

- [ ] Table or column in `src/db/schema/`, then `db:generate` (never edit an applied migration). Seed data in
      `src/db/seed.ts` if the dev data should show it. The migration works with the previous release's code
      (expand now, contract later; see Conventions).
- [ ] Module in `src/modules/<area>/`, registered in `app.module.ts`; pure rules in `<area>.policy.ts`.
- [ ] Unit tests for the rules, an `*.int.test.ts` for every endpoint (including the 401/403/404/409 paths).
      A new `BR-*` rule gets a row in PLAN → BR test checklist.
- [ ] New env var: `src/config/env.ts`, `.env.example`, and the k8s ConfigMap or Secret.
- [ ] Scheduled work: a `JobName`, its cron in `JOB_SCHEDULES`, a handler in `JobsService` that is safe to run
      twice.
- [ ] `bun run openapi`, then commit `openapi.json` and `schema.gen.ts`.

**web**

- [ ] TanStack Query hook in `src/features/<area>` around the generated client.
- [ ] Page in `src/pages`, route in `src/routes.tsx` under the right guard; a main section also goes into
      `components/layout/nav-items.ts`.
- [ ] Every string in `en.json` and `sk.json` (Slovak plurals `_one`/`_few`/`_many`/`_other`).
- [ ] Only theme tokens, mobile first at 360 px, keyboard and labels checked.
- [ ] Page test with `renderWithApp` + `mockApi`.

**e2e**

- [ ] Happy path in `e2e/tests/`; a new page goes into the list in `accessibility.spec.ts`.

**docs**: see [Keeping docs current](#keeping-docs-current). Then run the [checks](#checks).

## Tests

- Unit tests sit next to the code: `foo.ts` → `foo.test.ts`. Build configs exclude `*.test.ts`.
- API integration tests use `*.int.test.ts` next to the module they cover. One Testcontainers Postgres runs per
  test run with migrations applied, and every `public` table except `toast_fact` is truncated before each test.
  Build the app with `createTestApp()` from `apps/api/test/create-app.ts` and call it with `app.inject()`. Get a
  session with `signIn(app, email)` from `test/auth.ts` (real magic link via Mailpit); cookie mutations need
  `origin: WEB_ORIGIN`. A MinIO container with the photo bucket runs alongside (objects are not cleared between
  tests); presigned URLs from responses can be fetched directly. Every toast belongs to a `toast_session`: insert
  past or special toasts with `insertToasts(db, rows)` from `test/toasts.ts` (one session per toast).
- Web tests are `*.test.ts(x)` with Vitest + Testing Library in jsdom (config in `apps/web/vite.config.ts`).
  `src/test/setup.ts` starts i18n in English, so assert on English text. Render pages with
  `renderWithApp(ui, { session: testSession('user'), path })` (`src/test/render.tsx`, `src/test/sessions.ts`)
  and fake the API with `mockApi(request => jsonResponse(…))` (`src/test/api.ts`), which records requests.
- E2E tests live in `e2e/tests/*.spec.ts` (Playwright, one `mobile` project = Pixel 7 Chromium). Playwright
  starts the built api and the Vite dev server, or reuses ones already running. `signUp(page)`
  (`e2e/support/auth.ts`) creates an onboarded user and ends on `/home`. It resets only the shared
  magic-link request IP counter before sending, so suites with more than 20 sign-ins don't exhaust the
  production quota; per-email and other limits are untouched. Log toasts from home with
  `logToasts(page, count)` (`e2e/support/toasts.ts`, picks the fixture photo every session needs), or
  `pickPhoto(page, dialog)` in your own dialog steps. For your own flows use
  `uniqueEmail()` + `magicLinkFor(email)` (`e2e/support/mailpit.ts`) and open the link with
  `openMagicLink(page, link)`, never `page.goto(link)`: it clears Better Auth's 5-per-minute verify limit,
  which a parallel suite on one IP would hit. The database is not reset between tests, so never rely on it
  being empty. Use role and label locators with English text; fixtures go in `e2e/fixtures/`.
- `e2e/tests/accessibility.spec.ts` runs axe (WCAG 2.1 AA) on every page in light and dark mode: add a new page
  to its list. The perf checks (`e2e/perf/`, `playwright.perf.config.ts`) are separate and not in CI.
- Business logic named in SPEC §11 (streaks, ranking, achievements, TOTW draw, visibility) must have unit tests.
  Each endpoint needs an integration test.

## Commits & PRs

- Conventional Commits: `type(scope): summary`, imperative and lowercase, ≤ 72 chars. Types: `feat`, `fix`,
  `refactor`, `test`, `docs`, `build`, `ci`, `chore`. Scope: `web`, `api`, `shared`, `e2e`, `infra`, or
  omit it.
  Example: `feat(api): add GET /healthz`.
- A milestone's main commit ends its summary with `(M<n>)`, e.g. `feat(api): add clan join requests (M11)`.
- PR title (when a branch is used): `M<n>: <milestone name>`. The body lists what changed, how it was verified, and any deviations
  from PLAN (also recorded in Handoff notes).
