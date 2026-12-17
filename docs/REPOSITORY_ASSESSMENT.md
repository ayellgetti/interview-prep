# Repository Assessment (Phase 0)

Date: 2026-12-17. Scope: spec §31 checklist.

## 1. Current project structure
```
interview-prep/
  docs/   30 numbered docs (01–30) + this file
```
No code, no `package.json`, no git repository, no Docker/CI config, no `.env.example`. Greenfield.

## 2. Existing technology stack
Nothing installed in the project. Decided stack is in `09.TECH_STACK.md`.

Local toolchain:
| Tool | Status |
|---|---|
| Node | v22.23.1 (meets >= 20) |
| pnpm | 11.9.0 (matches "pnpm 11") |
| git | 2.54.0 (project not yet a repo) |
| Docker | 29.6.2 + Compose v5.3.1 installed; **daemon not running** |
| turbo | not installed globally; add as a devDependency (no global needed) |
| psql / redis-server | not installed locally; use Docker containers |
| Ports 5432, 6379, 4000, 5173, 5174 | free |

## 3. Existing features
None.

## 4. Missing features
All of them. Scope per `08.FEATURE_CHECKLIST.md`.

## 5. Database assessment
No schema, no migrations. Design is drafted in `04`. Needs: Prisma setup, identity tables first, UUID PKs, indexes. No data to preserve.

## 6. Architecture assessment
Design in `03`: modular monolith in a pnpm + Turborepo monorepo; apps `web`, `crm`, `api`, `worker`; shared packages. Nothing to reconcile with existing code.
Note: `/Volumes/Local Drive/workspace/Project/` also holds unrelated projects (`dsa`, `api.web`, `ng.web`, ...). Not inspected; reuse nothing without asking.

## 7. Security assessment
No code, so no vulnerabilities yet. Pre-code risks to design in from day one: session handling and CSRF (12), bcrypt 72-byte limit, secret handling (`.env` ignored by git before first commit), code-execution isolation (24), entitlement checks server-side (19), AI key exposure (13).

## 8. Recommended implementation sequence
1. `git init`, `.gitignore` (incl. `.env`), `.editorconfig`, commit docs.
2. Monorepo skeleton: `pnpm-workspace.yaml`, root `package.json`, `turbo.json`, base `tsconfig`, ESLint config.
3. Packages: `config`, `types`, `validation`, `shared`, `ui` (empty, buildable).
4. `apps/api` (Express, health route, env validation, error middleware, logger, request id, test runner).
5. `docker-compose.yml` (Postgres, Redis, Mailpit), `.env.example`, Prisma init, first migration (identity).
6. Auth: register/login/logout/verify/reset, Redis sessions, CSRF, RBAC, rate limiting, tests.
7. `apps/web` and `apps/crm` shells (Vite, Tailwind, shadcn, router, query client, theme), login/register pages, dashboard and admin layouts.
8. `apps/worker` shell (BullMQ, one email job).
9. GitHub Actions CI: install, lint, type-check, test, build.
10. Update `08`, `02` commands, `30`.

## 9. Technical risks
| Risk | Mitigation |
|---|---|
| Docker daemon off | Start Docker Desktop before step 5; until then API tests that need DB wait |
| Redis session store is a single point for login | AOF persistence in prod, fail closed, health check |
| Two front ends (web, crm) duplicate setup | Shared `packages/ui`, `config`, `validation`; same tooling |
| Scope sprawl across 8 categories | Strict phase gating (07), small verified seed content |
| Sandbox tech undecided | Decide before Phase 4; keep `EXEC_MODE=mock` until then |
| Payment/STT providers undecided | Adapters + mocks; decide before Phases 7/6 |
| API test runner differs from spec's Vitest note | Keep `tsx --test`; revisit if friction |
| pnpm 11 + Turborepo version compatibility | Pin versions, verify on first install |

## 10. Phase 1 implementation checklist
- [ ] Start Docker Desktop
- [ ] `git init`, `.gitignore`, first commit
- [ ] Root workspace files and tooling configs
- [ ] `packages/{config,types,validation,shared,ui}`
- [ ] `apps/api` boots, `/health/live` + `/health/ready` tested
- [ ] `docker-compose.yml` + `.env.example`; Postgres, Redis, Mailpit up
- [ ] Prisma identity schema + migration + seed (roles, permissions)
- [ ] Auth endpoints + Redis sessions + CSRF + RBAC + tests
- [ ] `apps/web` + `apps/crm` shells with login flow
- [ ] `apps/worker` shell
- [ ] CI workflow green
- [ ] `08` and `30` updated

## Phase 0 deliverables
| Spec deliverable | File |
|---|---|
| REPOSITORY_ASSESSMENT | this file |
| IMPLEMENTATION_ROADMAP | `07.DEVELOPMENT_ROADMAP.md` |
| ARCHITECTURE | `03` |
| DATABASE | `04` |
| API | `05` |
| FEATURE_CHECKLIST | `08` |
| SECURITY | `11` |
