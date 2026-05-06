# Contributing to AI Model Comparator

Thank you for contributing. This document covers everything you need to know to get a change from your local machine into `main` cleanly.

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Branch Naming](#branch-naming)
3. [Development Workflow](#development-workflow)
4. [Code Style](#code-style)
5. [Testing Requirements](#testing-requirements)
6. [Adding a Changelog Entry](#adding-a-changelog-entry)
7. [Database Changes](#database-changes)
8. [Pull Request Checklist](#pull-request-checklist)
9. [Commit Message Format](#commit-message-format)

---

## Getting Started

```bash
git clone https://github.com/your-github-username/ai-model-comparator.git
cd ai-model-comparator
pnpm install
cp .env.example .env   # fill in required values
pnpm db:push           # apply schema to your local DB
pnpm dev               # starts at http://localhost:3000
```

---

## Branch Naming

All branches must follow this pattern:

```
<type>/<short-description>
```

| Type | When to use |
|------|-------------|
| `feat/` | New user-facing feature |
| `fix/` | Bug fix |
| `chore/` | Dependency updates, tooling, CI |
| `docs/` | Documentation only |
| `refactor/` | Code restructuring with no behaviour change |
| `test/` | Adding or fixing tests only |

**Examples:**

```
feat/for-you-feed
fix/shared-result-prompt-missing
chore/update-drizzle-0.46
docs/update-readme-api-section
```

Avoid generic names like `my-branch`, `update`, or `fix-stuff`.

---

## Development Workflow

1. **Create a branch** from `main`:
   ```bash
   git checkout main && git pull
   git checkout -b feat/your-feature
   ```

2. **Follow the four-touch-point build loop:**
   - Schema changes → `drizzle/schema.ts` → `pnpm db:push`
   - Query helpers → `server/db.ts`
   - Procedures → `server/routers*.ts`
   - UI → `client/src/pages/` or `client/src/components/`

3. **Write or update tests** before opening a PR (see [Testing Requirements](#testing-requirements)).

4. **Open a Pull Request** against `main` with a clear title and description.

---

## Code Style

- **TypeScript everywhere** — no `any` unless absolutely unavoidable; prefer `unknown` + type narrowing.
- **tRPC for all backend calls** — never introduce raw `fetch`/`axios` wrappers in the frontend.
- **Drizzle for all DB access** — no raw SQL strings in application code; use `server/db.ts` helpers.
- **shadcn/ui for UI components** — check `client/src/components/ui/` before building a new primitive.
- **Tailwind utilities** — avoid custom CSS unless Tailwind cannot express the style.
- **Optimistic updates** for list mutations (add/edit/delete); use `invalidate` only for critical operations (payments, auth).
- **UTC timestamps** in the DB; convert to local time only in React components.

---

## Testing Requirements

**All PRs must pass the full test suite before merging.**

```bash
# Run all tests
pnpm test

# Run a single file
pnpm test server/marketplace.features.test.ts

# Watch mode during development
pnpm test --watch
```

### Rules

- Every new tRPC procedure must have at least one Vitest test covering the happy path.
- Bug fixes must include a regression test that would have caught the original bug.
- Tests must not depend on external network calls — mock `invokeLLM`, `sendEmail`, and S3 helpers.
- The test suite must report **0 failures** and **0 TypeScript errors** (`pnpm tsc --noEmit`) before a PR is approved.

### Test file location

Place test files alongside the code they test:

```
server/routersMarketplace.ts        ← implementation
server/marketplace.features.test.ts ← tests
```

---

## Adding a Changelog Entry

Changelog entries are stored in the database and managed through the Admin → Changelog panel or via a seed script.

### Via the Admin UI (preferred for single entries)

1. Go to `/admin` → **Changelog** tab.
2. Click **New Entry**.
3. Fill in version, title, body (Markdown supported), and category.
4. Toggle **Published** and optionally send an in-app notification.

### Via seed script (preferred for bulk entries or CI seeding)

1. Copy `scripts/seed-changelog-178.mjs` as a template.
2. Add your entries to the `entries` array. The script is **idempotent** — it skips versions that already exist.
3. Run:
   ```bash
   node scripts/seed-changelog-<version>.mjs
   ```

### Version numbering

Follow semantic versioning for the `version` field:

| Change type | Example |
|-------------|---------|
| New feature | `1.9.0` |
| Improvement or UX change | `1.8.4` |
| Bug fix release | `1.8.5` |

### Category values

| Value | When to use |
|-------|-------------|
| `feature` | Brand-new capability |
| `improvement` | Enhancement to existing feature |
| `bugfix` | Bug fix |
| `security` | Security patch |

---

## Database Changes

1. Edit `drizzle/schema.ts`.
2. Run `pnpm db:push` to apply the migration.
3. Update `server/db.ts` with any new query helpers.
4. Document new tables in the **Database Schema** section of `README.md`.

> **Never store file bytes in database columns.** Use `storagePut()` from `server/storage.ts` and save only the S3 key and URL.

> **Never store UTC timestamps as epoch milliseconds in MySQL `timestamp` columns.** Use ISO 8601 strings (`new Date().toISOString().slice(0,19).replace('T',' ')`).

---

## Pull Request Checklist

Before requesting a review, confirm all of the following:

- [ ] Branch name follows the `<type>/<description>` convention
- [ ] `pnpm tsc --noEmit` reports 0 errors
- [ ] `pnpm test` reports 0 failures
- [ ] New procedures have at least one test
- [ ] Bug fixes include a regression test
- [ ] DB schema changes have been pushed with `pnpm db:push`
- [ ] New tables are documented in `README.md`
- [ ] A changelog entry has been added (Admin UI or seed script) for user-facing changes
- [ ] No hardcoded secrets, API keys, or environment-specific URLs in code

---

## Commit Message Format

Use the [Conventional Commits](https://www.conventionalcommits.org/) format:

```
<type>(<scope>): <short summary>

[optional body]

[optional footer]
```

**Examples:**

```
feat(marketplace): add For You personalized feed with like/dislike/dismiss
fix(compare): populate prompt from publicId when loading shared result
chore(deps): update drizzle-orm to 0.46.0
docs(readme): add full DB schema table and API router overview
test(skills): add regression test for security scanner false positives
```

Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `ci`

---

## Questions?

Open a GitHub Discussion or reach out via the [Support page](https://your-domain.com/support).
