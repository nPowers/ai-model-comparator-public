## Summary

<!-- What does this PR do? One paragraph is enough. -->

## Type of change

- [ ] `feat` — New user-facing feature
- [ ] `fix` — Bug fix
- [ ] `chore` — Dependency update, tooling, CI
- [ ] `docs` — Documentation only
- [ ] `refactor` — Code restructuring, no behaviour change
- [ ] `test` — Adding or fixing tests only

## Related issue / ticket

<!-- Closes #123 -->

## How to test

<!-- Step-by-step instructions for a reviewer to verify this works. -->

1. 
2. 
3. 

## PR Checklist

- [ ] Branch name follows `<type>/<short-description>` convention
- [ ] `pnpm exec tsc --noEmit` reports 0 errors
- [ ] `pnpm test` reports 0 failures
- [ ] New tRPC procedures have at least one Vitest test
- [ ] Bug fixes include a regression test
- [ ] DB schema changes pushed with `pnpm db:push` and documented in `README.md`
- [ ] Changelog entry added for user-facing changes (Admin UI or seed script)
- [ ] No hardcoded secrets, API keys, or environment-specific URLs in code
- [ ] UI changes tested on mobile viewport (375px)

## Screenshots / recordings

<!-- If this touches the UI, attach a screenshot or screen recording. -->
