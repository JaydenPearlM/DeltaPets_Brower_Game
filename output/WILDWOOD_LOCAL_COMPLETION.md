# Wildwood local completion report — 2026-12-12

ASKA only; branch `Core_Systems_version_1`. Existing uncommitted work preserved. No commits, pushes, merges, HECTOR changes, remote database writes, or Render deployment.

## Completed

- Discovery lifetime changed from five to two seconds in the shared frontend/backend contract and database claim function. The immutable database timestamp remains authoritative; reloads and lock waits cannot extend it. Legacy untimed rooms keep their prior semantics.
- White/Common, Green/Uncommon, Blue/Rare, Purple/Epic, Orange/Legendary sparkle styles reuse the existing component/animation. The existing uniform selector now pins a reward in the room's server-written payload before revealing rarity; collection honors that reward. No catalog entries, probabilities, quantities, or values changed.
- All 24 current discovery items are rarity 2: real current drops remain green. Other colors were verified with offline fixtures, not added loot.
- Corrupted enemies now receive MP from `(base Mana + existing rolled Mana IV) * 3`, using the shared helper. HP/ATK/DEF/MAGI/SPD, species weights, elements, level and AI behavior remain unchanged.

## Existing mechanics verified

Service doubles verified exploration, encounter initialization, actual saved player levels/stats, battle completion/re-entry, party replacement, recovery, ownership, repeated/stale actions, quest settlement and retry-safe XP. Engine tests verified existing damage, elemental advantages, Guard, Mend, MP and eight approved species skills.

Real isolated PostgreSQL tests verified 25 XP per eligible victory, level 1 -> 2 at 100 lifetime XP, one stat point per level, subsequent thresholds, level-30 cap, reconnect persistence, concurrency, rejection of defeat/active/legacy/foreign claims and transactional rollback. The shipped Solen allocation function was executed: one HP point adds two maximum HP without healing, eight simultaneous retries spend once, and overspending/foreign ownership fail.

Discovery database tests verified pinned reward identity, duplicate/concurrent claim prevention, immutable timestamps, two-second expiry including time spent waiting on locks, and preservation of Treasure transfer/departure behavior. Browser fixtures verified all colors, the 1999/2000ms boundary, duplicate clicks, expiration failure, reload behavior, popup and legacy Take.

## Migration

Created and applied `20261212170000_wildwood_two_second_discoveries.sql` to the verified local Docker container `supabase_db_deltapets` on ASKA. No columns, tables, backfills or existing-player updates. Replaces only the existing claim function; retains ownership checks, locks, SECURITY INVOKER and service-only execution. Local migration history recorded. Before/after fingerprints of profiles, pets, base stats, allocations, inventory, rooms, Treasure, battle results and skills matched.

The initial local application as `postgres` failed because the function belongs to `supabase_admin`; the transaction rolled back. Application then succeeded using the existing owner and container credential internally, without changing or printing credentials or permissions. Test clusters were stopped; temporary test directories were retained.

## Checks and results

| Command | Result |
| --- | --- |
| `pnpm --dir backend/server build` | Passed, including after final source edit |
| `pnpm --dir frontend/web build` | Passed |
| `node tools/check-battle-engine.cjs` | Passed, 14 checks |
| `node tools/check-wildwood-integration.cjs` | Passed, including new enemy MP/pinned-reward assertions |
| `node tools/check-wildwood-party.cjs` | Passed |
| `node tools/check-wildwood-discoveries.cjs` | Passed |
| `node tools/check-approved-species-skills.cjs` | Passed, eight approved skills |
| `node tools/check-species-skill-catalog.cjs` | Passed, 560 definitions / 13 resolved profiles |
| `node tools/check-skill-progression.cjs` | Passed, 14 species inspected; 13 configured paths, Velune unavailable |
| `node tools/check-level2-migration.cjs` | Passed static checks only |
| `node tools/check-wildwood-sparkle.cjs` | Passed offline browser and migration-preservation assertions |
| `node tools/check-wildwood-progression.cjs "C:\Program Files\PostgreSQL\17\bin"` | Passed real isolated PostgreSQL XP/allocation tests |
| `node tools/check-wildwood-treasure-db.cjs "C:\Program Files\PostgreSQL\17\bin"` | Passed real isolated PostgreSQL discovery/Treasure tests |
| `node tools/check-wildwood-local.cjs --apply` | Applied locally; data fingerprints and permissions verified; intentionally refuses reapplication |
| `git diff --check` | Passed |
| `node tools/check-level-2-foundation.cjs` | Failed: stale fixture omits required `stage`/`ran_away`; a diagnostic fixture update exposed further outdated skill receipt expectations. File restored unchanged. Current skill tests and shipped allocation SQL tested separately; this old suite is not reported as passing. |

Sandbox blocked initial loopback browser/psql connections; successful runs used approved execution outside that restriction. No full authenticated gameplay login/logout cycle was performed. Browser tests use offline API fixtures; service tests use repository doubles; database tests use fresh loopback fixture schemas. These are not a claim of full end-to-end completion on all species.

## Remaining blockers / decisions for Jayden

1. **Enemy balance:** generator still explicitly uses level 1 and base + seven rolled IV points (HP doubled). No established Wildwood enemy level range or automatic allocation/scaling rule was found in the generator, species registry or shared battle code. Player stat growth is manually allocated, so it does not define an enemy allocation policy. Enemy AI currently uses basic attacks; no approved species-skill selection policy was found. Specify these rules before implementation.
2. **Solen evolution:** profile specifies Solite, while the live species registry/database naming view use Solkit. Solite front/back art exists, but front portrait resolution by `light_starter` does not switch to Solite for Lowform. The supported Lowform set remains empty. No complete Solite runtime stage configuration was found; profile notes explicitly keep its design mapping separate from live gameplay. Confirm the canonical runtime mapping and whether existing unchanged stats/HP-to-1 evolution behavior is the intended Solite rule before enabling it. Existing eligibility is level 15, ten Light Deltas, ownership, conscious/non-runaway Hatchling; the SQL locks and charges atomically. Evolution was inspected, not enabled or executed.
3. **Species progression scope:** XP settlement is shared, but stat allocation's service and SQL currently allow only Solen and Clodion. Other species retain that restriction. Most later skill definitions are proposals and Velune lacks a configured skill path. Confirm which pending species/milestones are approved; no unapproved unlocks or values were invented.
4. **Solen source authority:** `solen.json` says live `starter-species.ts` remains authoritative for base stats. Profile egg stats differ from live registry values. Both were preserved, as were all existing player stats, likes/dislikes, personality, awareness and hatching. Reconciliation would require a separate explicit decision about existing and future Kith.
5. **Verification:** authenticated refresh/logout/login persistence, complete real local exploration and Solen evolution remain unverified. No Pre-Hatchling work was performed.

## Exact files changed by this task

- `backend/server/src/routes/cities/kithna/wildwood.ts`
- `backend/server/src/routes/cities/kithna/wildwoodBattleService.ts`
- `backend/server/src/shared/battle/wildwoodTypes.ts`
- `frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodExploreResult.tsx`
- `frontend/web/src/pages/Cities/Kithna/Wildwood/wildwood.css`
- `supabase/migrations/20261212170000_wildwood_two_second_discoveries.sql`
- `tools/check-wildwood-integration.cjs`
- `tools/check-wildwood-progression.cjs`
- `tools/check-wildwood-sparkle.cjs`
- `tools/check-wildwood-treasure-db.cjs`
- `tools/check-wildwood-local.cjs`
- `output/WILDWOOD_LOCAL_COMPLETION.md`
- `output/wildwood-completion-files.txt`

## Release checklist — instructions only, not executed

Do not release as "Wildwood Finished" while the blockers above remain. Review/approve the limited patch separately if desired. Commands below use PowerShell. HECTOR's checkout path, process manager and database identifiers were not supplied or inspected; enter verified values where prompted. Never infer a database target from a saved link. Stop on any failed command, unexpected migration, dirty release checkout or merge conflict.

1. **Review on ASKA.** Existing unrelated changes are not part of this patch.

```powershell
Set-Location 'A:\Deltapets_vault\01_Current_Project'
git branch --show-current
git status --short
$wildwoodFiles = Get-Content 'output/wildwood-completion-files.txt'
git diff -- $wildwoodFiles
git diff --check
# Read new/untracked files too; git diff does not show their contents.
Get-Content 'supabase/migrations/20261212170000_wildwood_two_second_discoveries.sql'
```

2. **Commit only approved files.** First inspect any pre-existing staged changes and remove unrelated files from the proposed commit without discarding their working copies.

```powershell
git diff --cached --name-only
git add -- $wildwoodFiles
git diff --cached --stat
git diff --cached --check
git commit -m "Fix Wildwood discovery timing and rarity; include enemy Mana"
```

3. **Push Core** only after reviewing all outgoing commits, not just this patch.

```powershell
git fetch origin
git log --oneline origin/Core_Systems_version_1..Core_Systems_version_1
git push origin Core_Systems_version_1
```

4. **Merge Core into existing staging** in a separate clean checkout, preserving the ASKA working branch. The existing `staging` branch is present and was not checked out in the inspected worktrees.

```powershell
$stagingCheckout = 'C:\Users\maxwe\.codex\worktrees\wildwood-staging\01_Current_Project'
git worktree add $stagingCheckout staging
git -C $stagingCheckout status --short
git -C $stagingCheckout pull --ff-only origin staging
git -C $stagingCheckout merge --no-ff origin/Core_Systems_version_1
# Resolve/review conflicts, rerun builds/tests and approve the complete merge.
git -C $stagingCheckout push origin staging
```

Link the checkout to its Codex chat if creating it through Codex. Do not proceed with unreviewed Core changes included in the merge.

5. **Pull staging on HECTOR.** Run on HECTOR, using its verified existing repository path.

```powershell
$hectorRepo = Read-Host 'Verified HECTOR checkout path'
Set-Location $hectorRepo
git status --short
# Continue only if clean.
git fetch origin
git switch staging
git pull --ff-only origin staging
git rev-parse HEAD
pnpm install --frozen-lockfile
```

6. **Verify the staging database.** Set `STAGING_DB_URL` privately from the approved staging secret and independently confirm its hostname/project identity. Do not echo it. Confirm the backend and frontend target that same staging project.

```powershell
psql --dbname $env:STAGING_DB_URL -X -c 'SELECT current_database(), inet_server_addr(), inet_server_port();'
psql --dbname $env:STAGING_DB_URL -X -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 10;'
pnpm exec supabase db push --db-url $env:STAGING_DB_URL --dry-run
```

7. **Apply reviewed staging migrations.** Pause staging exploration/stop the existing application using HECTOR's established service control before replacing the claim function. This application change and migration must be released together: older application code expects five seconds and validates the old claim-time selection. Review function ownership too: ASKA required its existing `supabase_admin` owner. Do not change grants/owners to force a deployment.

```powershell
# Back up staging first using its established backup procedure.
pnpm exec supabase db push --db-url $env:STAGING_DB_URL
```

Do not use `--include-all`, reset, or migration-history repair to bypass unexpected history. This repository contains historical migrations with dependency-order concerns; stop if the dry run includes unreviewed prerequisites.

8. **Build and restart staging.** Use HECTOR's established service manager; its exact restart command is unknown. The verified repository build/start commands are:

```powershell
pnpm --dir backend/server build
pnpm --dir frontend/web build
# If HECTOR is manually run, after stopping its old process:
node backend/server/dist/index.js
```

For managed staging, use the existing manager's approved restart command instead of launching a second server.

9. **Staging gameplay QA:** explore/enter rooms; verify green actual drops and two-second expiry; cannot collect twice or after expiry; complete corrupted battles; verify player levels/stats and enemy MP; victory-only XP; reconnect and logout/login persistence; level 1 -> 2; one-point allocation; learned/equipped skills; party replacement; duplicate/retry cases; return to exploration. Test Solen evolution only after its blockers are approved and implemented. Verify all five colors using controlled fixtures without changing live loot probabilities.

10. **Obtain QA approval** for the exact staging commit and migration set. Record that commit and both backup/recovery references. No automatic promotion.

11. **Merge approved staging into main.** `main` already has a worktree; do not switch the current ASKA checkout to main.

```powershell
$mainCheckout = 'A:\Deltapets_vault\main-release-20261121'
git -C $mainCheckout status --short
# Continue only if clean.
git -C $mainCheckout fetch origin
git -C $mainCheckout pull --ff-only origin main
git -C $mainCheckout merge --no-ff origin/staging
# Review and test the exact merged release before pushing.
git -C $mainCheckout push origin main
```

12. **Back up production and apply compatible migrations** only under separate production approval, after verifying `PRODUCTION_DB_URL` against the approved production project. Keep backup files outside Git. Pause production exploration for the coordinated migration/application transition.

```powershell
$productionBackup = Read-Host 'Absolute secure backup file path'
pg_dump --dbname $env:PRODUCTION_DB_URL --format=custom --file $productionBackup
pg_restore --list $productionBackup
psql --dbname $env:PRODUCTION_DB_URL -X -c 'SELECT current_database(), inet_server_addr(), inet_server_port();'
pnpm exec supabase db push --db-url $env:PRODUCTION_DB_URL --dry-run
# Review the plan, verify restore readiness, then under explicit approval:
pnpm exec supabase db push --db-url $env:PRODUCTION_DB_URL
```

13. **Deploy the approved release on Render.** `render.yaml` names service `deltapets`, sets `autoDeploy: false`, builds with `pnpm install --frozen-lockfile` and `pnpm build`, and starts `node backend/server/dist/index.js`. In Render, verify this service's connected repository/branch and environment targets, then manually deploy the exact approved main commit. Do not deploy the independent Jaybug service for this change. No Render service ID or deploy hook was assumed.

14. **Production smoke tests:** verify startup/health, sign-in, Wildwood session, a normal discovery and expiry, corrupted battle completion, exactly-once XP, current Kith stats/levels and continued exploration. Check errors and duplicate rewards. Avoid advancing real players solely to test level thresholds; use approved QA accounts. Reopen exploration only after the matching application and migration are healthy.

15. **Rollback:** stop exploration; retain all player rows, receipts and Treasure. If needed, roll Render back to the recorded prior successful release. Because old application code uses a five-second window, also deploy a separately reviewed forward rollback migration restoring the prior claim function from `20261115145808_wildwood_sparkle_opportunity.sql` (only its `CREATE OR REPLACE FUNCTION` and grants, not its `ADD COLUMN`/trigger creation). Record it normally; never edit/delete applied migration history. Wait out in-flight discoveries before reopening. Validate expiry, claims and XP again. Prefer a corrective forward patch; restore the full database backup only for actual data corruption under a separately approved recovery plan, since restoration would discard newer player progress.

**Wildwood Blocked — enemy balancing and complete species/evolution rules remain unresolved; full authenticated gameplay verification is outstanding.**
