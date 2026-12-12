# Final Wildwood verification — 12 December 2026

## Completed remaining work

Calculated Speed now has a minimum of 1; other raw stats retain a minimum of 0. Shared TypeScript and SQL calculations use the same rule. Wildwood player calculations, corrupted enemy generation, battle input validation, legacy snapshot initiative and returned battle/reserve displays apply the minimum. Evolution and standard stat displays inherit the shared calculation. Base stats, IVs, growth traits and allocations are not rerolled or rewritten. No draw/stalemate mechanic or additional Speed bonus was introduced.

Visual QA found the evolution cinematic overwrote the provided Solite portrait with the Hatchling portrait. Removed that override; no artwork or layout files were changed. This is directly related to the required Solen → Solite artwork verification.

## Migration and preservation

`20261212210000_kith_calculated_speed_minimum.sql` was created as a new forward migration, tested in a disposable loopback PostgreSQL cluster, then applied to ASKA only after explicit approval and a fresh backup. Previously applied migrations were not edited. The CLI-generated new file was given a version after the already-applied progression migration to preserve dependency order.

The migration replaces only `calculate_pet_combat_stats`; its only calculation change is the Speed floor. It retains function ownership/grants, touches no player rows, and notifies PostgREST. Local application verified unchanged fingerprints for player/progression/reward tables and service-only access. Readiness remains version 2 because the RPC contract is unchanged.

Backup: `C:\Users\maxwe\AppData\Local\DeltaPets\backups\wildwood-1797096458414\aska-before-progression.dump`.
SHA-256: `474420f04e6d81a73871ca3864d882ebab7f2fd37b32ed16ec5be0d91f42d5f5`.
Archive listing verified; full backup restore rehearsal not performed. Evidence: `wildwood-speed-local-application.json`.

Only the previously approved QA fixtures were advanced for visual testing. Their rolled components and existing allocations were preserved; the younger fixture received test level-15 entitlement and a test Light Delta balance, spent one allocation point through the UI, then evolved through the real authenticated provider. Its XP, level, remaining points and growth traits survived evolution. Both QA fixtures are retained. Ordinary player rows were not changed by the migration.

## Tests and builds

Passed:

- `pnpm --dir backend/server build` and `pnpm --dir frontend/web build`, including after the final artwork/snapshot display correction.
- `node tools/check-kith-completion.cjs`: Speed floor, other zero floors, zero-Speed initiative recovery, input immutability, IV budgets, rounding and artwork guard.
- `node tools/check-battle-engine.cjs`: 14 existing combat regressions.
- `node tools/check-wildwood-party.cjs`: party/reserve/replay behavior.
- `node tools/check-wildwood-integration.cjs`: progression, ownership, replay and settlement contracts; rerun after the final snapshot change.
- `node tools/check-kith-completion-db.cjs 'C:\Program Files\PostgreSQL\17\bin'`: real SQL Speed floor, TS/SQL parity, unchanged rows, allocations, level 1 → 2, reward retries/rollback, evolution and progression retention. Only disposable local cluster; stopped afterward.
- `git diff --check`: no whitespace errors; existing unrelated auth-test line-ending warning only.

## Desktop/mobile visual QA

Real current application, real local password authentication and existing approved QA account. Desktop 1440×1000; mobile 390×844. No gameplay API responses were mocked. Public Google Fonts were allowed for CSS/font loading; gameplay connections were loopback only. Browser QA used a temporary local API server and closed it afterward.

| Flow | Result and evidence |
| --- | --- |
| Exploration | Rendered at both sizes; `wildwood-final-qa/*-sparkle.png` and `*-expired.png`. |
| Sparkles / expiration | Live collectible observed after a natural exploration response; expired and disabled afterward. Existing feature flag was enabled only in the temporary QA process. ASKA's saved flag remains off. No probabilities/timers changed. |
| Corrupted battle | Real UI battle commands completed; both layouts captured in `*-battle.png` and `*-victory.png`. |
| XP / Delta rewards | Confirmed reward text and XP log visible, including persisted Delta +1; `*-rewards.png` / `*-victory.png`. |
| Levels / stat borders | Level 15, green strong-HP border and red weak-Attack border visible; `*-stats.png`. |
| Allocation | Modal rendered at both sizes; one point saved through Review/Confirm controls; `*-allocation.png` and `*-allocation-saved.png`. |
| Evolution | Real authenticated commit charged ten Light Deltas once, restored full HP, retained progression; buildup/transformation/celebration captured at both sizes. `evolution.json`. |
| Corrected reveal art | After fixing the override, the same cinematic was rendered with the approved QA Kith's form data and actual assets at both sizes; `*-corrected-solite-reveal.png`. This was a visual-only replay, not a second DB evolution or charge. Lowform asset source and decoded image verified. |

The browser harness initially needed route/loading/feature-flag synchronization fixes; these were test-harness issues, not game changes. Successful live sparkle checks waited for the actual exploration response and timer. Both new builds pass. Screenshot inspection confirmed the corrected Lowform image.

### Unrelated visual observations — left unchanged

- At 390px, the existing Corrupted Clearing heading overlaps the Explore button. Other shorter headings wrap without overlap.
- Mobile allocation labels/skill descriptions are cramped; the existing modal scrolls and allocation save works.
- Existing team cards show fallback `HP 2 / 2` / `0 / 100` despite differing real stats, and some Skills Chamber HP labels are blank. The Stats Chamber and real battle HP/MP remain visible. Progress card shows lifetime XP against a fixed `/100` label. These display issues predate the Speed change and were not redesigned/fixed under the protected scope.
- ASKA's configured item-collection flag is off. Sparkles were verified with that existing flag enabled in the temporary test process only; enabling it in a deployed service remains an operator release decision.

Required scoped verification is complete. These recorded existing UI issues are not claimed fixed. No commits, pushes, merges, staging/production migrations or deployments occurred.

## Exact files changed in this final task

- `backend/server/src/shared/pets/statCalculation.ts`
- `backend/server/src/battle/battleEngine.ts`
- `backend/server/src/routes/cities/kithna/wildwoodBattleService.ts`
- `frontend/web/src/features/resonanceEvolution/ResonanceEvolutionCinematic.tsx`
- `supabase/migrations/20261212210000_kith_calculated_speed_minimum.sql`
- `tools/check-kith-completion.cjs`
- `tools/check-kith-completion-db.cjs`
- `tools/apply-kith-speed-local.cjs`
- `tools/check-wildwood-final-visual.cjs`
- `tools/check-wildwood-evolution-visual.cjs`
- `tools/check-solite-reveal-visual.cjs`

Documentation/evidence: `output/WILDWOOD_FINAL_VERIFICATION.md`, updated `output/WILDWOOD_PROGRESSION_COMPLETION.md`, `output/wildwood-final-files.txt`, `output/wildwood-speed-local-application.json`, and screenshots/results under `output/wildwood-final-qa/`. Earlier shared-file edits remain intact; review hunks before staging.

## Release checklist — instructions only

Follow the existing exact PowerShell release sequence in `WILDWOOD_PROGRESSION_COMPLETION.md`, using **`output/wildwood-final-files.txt`** as the review manifest. Its older pending-Speed/QA statements are superseded by this report. Do not stage unrelated hunks in shared files.

1. ASKA: confirm Core_Systems_version_1, inspect `git status --short`, manifest files and `git diff --check`; read untracked files. Review the final patch and screenshots.
2. With separate release authorization, stage reviewed changes only, inspect `git diff --cached`, commit, then review all outgoing Core commits before pushing GitHub Core.
3. Merge approved Core into a clean staging worktree; rerun affected builds/tests, review merge, then push staging. Preserve ASKA's branch/worktree.
4. HECTOR: fetch and pull staging with `--ff-only` in its verified clean checkout; install locked dependencies.
5. Verify staging database identity and migration history. Back up with the established procedure, verify archive contents and recovery readiness. Run `supabase db push --db-url $env:STAGING_DB_URL --dry-run`; stop for unexpected historical/unrelated migrations. Under separate approval apply only the reviewed forward set. Required Wildwood versions: `20261212170000`, `20261212200000`, `20261212210000` (skip versions already recorded).
6. Verify readiness 2, recorded versions and `calculate_pet_combat_stats` Speed floor, permissions and unchanged stored components. Build/restart using HECTOR's existing service manager. Confirm discovery feature flag intentionally; do not silently enable it.
7. HECTOR QA: authenticate, explore, expire/collect discoveries if enabled, complete battles, inspect exactly-once XP/Deltas, allocate points, evolve an approved test Solen, check Solite art and logout/login persistence at desktop/mobile sizes. Record approval for the exact commit and migration set.
8. Merge approved staging into the existing main worktree, review/test, then push main only under release approval.
9. Verify production target, back up and verify restore readiness, dry-run and apply reviewed forward migrations only under separate production approval. Manually deploy the approved main commit to the verified DeltaPets Render service. Do not deploy unrelated services.
10. Smoke-test authentication, stats/Speed, exploration, battle settlement and evolution. Keep receipts/player progression intact. Prefer a corrective forward migration for rollback; never edit applied history, divide evolved bases or remove reward receipts. A code rollback alone does not reverse schema/rewards. Restore a full DB backup only under separately approved recovery because later player progress would be lost.

**Wildwood Finished**
