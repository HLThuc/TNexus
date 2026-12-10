# Docs Spec

- Language: English.
- Source of truth: `src/`. Code wins over this spec. Never invent behavior.
- Every doc starts with: `<!-- source: <glob> | last-verified: <sha|unverified> -->`
- No secrets, no long code blocks. Tables > prose.
- Unclear → add `## Open Questions` with `TODO:`, don't guess.

## Files to write

1. `docs/README.md` — project summary, tech stack, 3-5 commands to run local, link list.
2. `docs/architecture.md` — module diagram (Mermaid/ASCII), main request flow, cross-cutting (auth/cache/events). Max 1 page prose.
3. `docs/backend/<name>.md` — sections: Overview, Public API (routes + exported services), Dependencies, Data Model, Env Vars, Gotchas, File Map, Open Questions.
4. `docs/operations.md` — Deployment steps, Docker, Env vars table (all in one), Versions (Node/pkg manager/Docker base/tools).
5. `docs/testing.md` — commands unit/integration/e2e, mock strategy, coverage threshold, benchmark table (metric | command | threshold | last result).
6. `docs/features.md` — table: feature | status | module | notes.
7. `docs/changelog.md` — Keep a Changelog + SemVer.

## Order

README → operations → architecture → modules (one at a time) → testing → features → changelog.

## Rules

- One prompt = 1-2 files. Don't batch all.
- Read source before writing. Cite paths in File Map.
- If a section can't be filled from code → write `TODO:` and stop.
