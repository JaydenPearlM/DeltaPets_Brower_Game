# Wildwood progression completion — 12 December 2026

**Final follow-up:** Speed minimum 1 approved, implemented, tested and applied on ASKA. Required desktop/mobile QA completed; Solite reveal override corrected. See [WILDWOOD_FINAL_VERIFICATION.md](WILDWOOD_FINAL_VERIFICATION.md) for current status and unchanged visual observations. All older pending-Speed/QA statements below are historical.

**Current status:** Migration backed up and applied to ASKA only; real authenticated gameplay API verification passed. Earlier pending-approval/account notes below are historical and resolved. Desktop/mobile visual gameplay has not been inspected; all-zero-Speed battle policy remains undecided.

Implemented locally on Core_Systems_version_1. No commit, push, merge, remote migration or deployment performed. Existing unrelated working changes remain intact.

## Completed mechanics and cause

The interrupted implementation had mismatched TypeScript/SQL eligibility and stat calculations, rarity bonuses on standard creation, and no transactional Delta settlement or enabled Solite transaction. These gaps are now implemented:

- Future standard Hatchlings and adoptions roll seven IV points; existing rolls and Voidborne budgets remain unchanged.
- Shared base + IV/allocation + separate growth modifiers, zero raw floor, existing HP/Mana multipliers; SQL and TypeScript agree. Zero Speed earns no artificial turns.
- All 15 registered standard species can allocate earned points using existing ownership, receipts, XP thresholds and level cap. No automatic allocations.
- New Wildwood battles settle XP and one matching Delta per successful 70% enemy roll in one transaction. Both drops and misses persist, including concurrent retries. Legacy battles retain their original XP-only behavior.
- Solen at level 15 with ten Light Deltas evolves once into Solite. Each base stat independently rounds up after multiplying by 1.5. IVs, traits, progression and skills remain intact; HP restores fully. Mana is battle-local, so evolution returns its new full maximum and subsequent battle snapshots start full; no new Mana storage was introduced. Active battle participants cannot evolve.
- Solite names, existing front/back art selection and reveal HP are connected. The standard /pets evolution counters read the existing Delta inventory rather than affinity marks. No new currency storage.

## Migration status and compatibility

Created `supabase/migrations/20261212200000_kith_progression_and_delta_rewards.sql`.

Applied successfully ONLY to fresh disposable PostgreSQL 17 loopback clusters under explicit user approval; the clusters were stopped. NOT applied to ASKA's game database, staging or production. The earlier discovery migration `20261212170000_wildwood_two_second_discoveries.sql` had already been applied to ASKA during the prior task.

The new migration adds no tables and performs no player backfill or IV reroll. It replaces allocation eligibility/calculation, adds service-only stat/reward/Solite/readiness functions and adjusts the existing naming view. Existing generic/Voidborne evolution remains untouched. Existing stored components become authoritative for standard stat reads; already-derived cache values are not multiplied. Allocation validates legacy or current cache consistency before changing it. Existing skill definitions and historical reward rows remain unchanged. Existing-player effective standard stats now reflect the approved growth modifiers without altering their rolled components.

Deploy the application and migration together. Evolution explicitly returns unavailable until readiness version 2 exists. New battle reward settlement needs the new RPC. Do not run new gameplay code against an unprepared database. Confirm actual schema/function ownership and migration history on each target; isolated tests do not prove the complete ASKA schema is compatible.

## Verification

Passed:

- Backend TypeScript build and frontend TypeScript/Vite build.
- `check-kith-completion.cjs`: six trait combinations, invalid traits, raw zero floor, 100 seven-point IV rolls, unchanged inputs, exact rounding, zero Speed and explicit all-zero stall, naming/art references and creation budgets.
- `check-kith-completion-db.cjs`: real isolated PostgreSQL execution, no player rewrite, TypeScript/SQL parity including passive modifiers and zero floor; 25 XP and level 1 to 2; seeded 70% hits/misses and element mapping; eight concurrent replay attempts; no defeat/active/Voidborne drops; injected inventory failure rolls back XP; all 15 species allocation and duplicate protection; evolution level/ownership/cost checks; eight concurrent evolution requests charge once; exact base growth/full HP/MP; IV, identity, progression and equipped/learned skill retention; naming view and post-evolution allocation.
- Existing battle-engine (14 checks), level-2-foundation, Wildwood integration, Wildwood party, Wildwood discoveries, approved-species-skills and skill-progression scripts.
- `git diff --check` (only an existing unrelated auth test line-ending warning).

Existing test fixtures were corrected for authoritative base/component stats, standard species allocation, current skill RPC/error contracts and zero-Speed validation; assertions were retained. Database reward/evolution coverage uses real SQL, while existing route integration uses repository doubles.

Not performed: authenticated ASKA exploration/evolution, refresh/logout/login persistence, or visual inspection of evolution on desktop/mobile. Artwork checks verify existing asset resolution, not rendered gameplay. Sparkle behavior was not modified in this continuation; previous evidence remains in WILDWOOD_LOCAL_COMPLETION.md.

## Remaining decisions and blockers

1. Separate approval is required before applying the new migration to ASKA's game database (user prompt section 6 and AGENTS.md). Isolated-test approval does not authorize that action. Then run authenticated gameplay/persistence QA.
2. All living combatants at zero Speed cannot advance time. The engine reports this explicitly rather than assigning Speed or inventing a winner. Jayden must define the desired gameplay outcome.

Enemy balance and additional evolutions remain protected/out of scope, not prerequisites to this approved patch.

## Exact files modified in this continuation

Some listed files already contained earlier user/task changes; only relevant mechanics were edited. Do not stage whole shared files without reviewing their other hunks.

- `backend/server/src/shared/pets/statCalculation.ts`
- `backend/server/src/routes/routePets/petsStats.ts`
- `backend/server/src/pets/level2/service.ts`
- `backend/server/src/battle/battleTypes.ts`
- `backend/server/src/battle/battleEngine.ts`
- `backend/server/src/routes/cities/kithna/wildwoodBattleService.ts`
- `backend/server/src/routes/routePets/routePets.ts`
- `backend/server/src/routes/cities/kithna/registryAdoptions.ts`
- `backend/server/src/shared/pets/species/starter-species.ts`
- `backend/server/src/routes/routePets/resonanceEvolution.ts`
- `backend/server/src/routes/care/care.ts`
- `frontend/web/src/kith/registry/starterPortraits.ts`
- `frontend/web/src/features/resonanceEvolution/ResonanceEvolutionProvider.tsx`
- `frontend/web/src/features/resonanceEvolution/ResonanceEvolutionOverlay.tsx`
- `frontend/web/src/pages/Cities/Kithna/Wildwood/WildwoodPage.tsx`
- `frontend/web/src/pages/petsPage/PetPage.tsx`
- `backend/server/src/shared/battle/wildwoodTypes.ts`
- `supabase/migrations/20261212200000_kith_progression_and_delta_rewards.sql`
- `tools/check-kith-completion.cjs`
- `tools/check-kith-completion-db.cjs`
- `tools/check-battle-engine.cjs`
- `tools/check-level-2-foundation.cjs`
- `tools/check-wildwood-integration.cjs`

- `output/WILDWOOD_PROGRESSION_COMPLETION.md`
- `output/wildwood-progression-files.txt`
- `output/wildwood-progression-replacements.md`

Replacement details with filename, line number, old/new code and description are in `wildwood-progression-replacements.md`. This records the relevant tracked working-tree diff against HEAD, which can include earlier work; it is not a claim that every hunk originated in this continuation. New files are identified separately.

## Release instructions — not executed



Do not release before the blockers and authenticated QA above are resolved. Review/approve the limited patch separately if desired. Commands below use PowerShell. HECTOR's checkout path, process manager and database identifiers were not supplied or inspected; enter verified values where prompted. Never infer a database target from a saved link. Stop on any failed command, unexpected migration, dirty release checkout or merge conflict.

1. **Review on ASKA.** Existing unrelated changes are not part of this patch.

```powershell
Set-Location 'A:\Deltapets_vault\01_Current_Project'
git branch --show-current
git status --short
$wildwoodFiles = Get-Content 'output/wildwood-progression-files.txt'
git diff -- $wildwoodFiles
git diff --check
# Read new/untracked files too; git diff does not show their contents.
Get-Content 'supabase/migrations/20261212170000_wildwood_two_second_discoveries.sql'
Get-Content 'supabase/migrations/20261212200000_kith_progression_and_delta_rewards.sql'
```

2. **Commit only approved files.** First inspect any pre-existing staged changes and remove unrelated files from the proposed commit without discarding their working copies.

```powershell
git diff --cached --name-only
git add -- $wildwoodFiles
git diff --cached --stat
git diff --cached --check
git commit -m "Complete Wildwood and Kith progression"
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

9. **Staging gameplay QA:** explore/enter rooms; verify green actual drops and two-second expiry; cannot collect twice or after expiry; complete corrupted battles; verify player levels/stats and enemy MP; victory-only XP; reconnect and logout/login persistence; level 1 -> 2; one-point allocation; learned/equipped skills; party replacement; duplicate/retry cases; return to exploration. Verify Solite level 15 eligibility, ten-Delta cost, base-only growth, full HP/MP, retained skills, art, duplicate rejection and login persistence. Verify 70% Delta hit/miss receipts never reroll and allocations across standard species. Verify all five colors using controlled fixtures without changing live loot probabilities.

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


For this progression release, verify `SELECT public.kith_progression_readiness();` returns 2 using the established privileged migration connection. Verify all new functions exist, their service-only grants remain correct, and both new migration versions appear in migration history when applied through the CLI. Review every migration included in dry-run, including unrelated pending files: do not apply them implicitly. Back up ASKA before its separately approved application as well.

The earlier discovery rollback instructions above address discovery timing only. For progression rollback, preserve Delta receipts, inventory balances, evolved bases and allocation histories. Never reverse evolution by dividing stats or remove receipts. Pause affected gameplay and prefer a reviewed forward correction. Rolling application code back does not undo awarded rewards or evolved data; verify the prior version can read those rows before reopening. Restore a database backup only under separate recovery approval because it would lose subsequent progress.

**Wildwood Blocked — ASKA migration approval and authenticated gameplay verification are pending; all-zero-Speed battle outcome needs a gameplay decision.**


## ASKA application follow-up — 12 December 2026

User explicitly approved local application with backup. Applied migration 20261212200000 to the verified ASKA local Docker container `supabase_db_deltapets` only. No staging or production operations occurred.

Backup: `C:\Users\maxwe\AppData\Local\DeltaPets\backups\wildwood-1797095407138\aska-before-progression.dump` (1,073,967 bytes). PostgreSQL custom archive listing verified; full restore rehearsal not performed. SHA-256: `c11e95fc59cfe7dbca494019b9242424d827680a99eb79592d794c64109b3ca8`. Archive and migration copy are outside the repository. Treat the backup as private player/auth data.

The first transaction rolled back due to JavaScript replacement-string interpolation while recording migration history. Corrected the application helper to use a replacement callback; the tested migration SQL itself was unchanged. The successful application recorded migration history atomically, notified PostgREST to reload, returned readiness 2, preserved fingerprints of player/reward tables, and verified service-only function execution. Evidence: `output/wildwood-progression-local-application.json`.

Authenticated checks used real Supabase password authentication, the current built Express application on a temporary loopback port, and the existing retained local QA account. Passed unauthenticated rejection, authenticated care/current, evolution/pending and Wildwood/session requests, token refresh, logout/login and persisted reads. No API/database fixtures were substituted. Evidence: `output/wildwood-progression-auth-check.json`.

The retained account has no Kith/team; actual battle/allocation/evolution and rendered desktop/mobile gameplay remain unverified. Asked for approval to populate dedicated local QA fixtures or use a different account. All-zero-Speed gameplay decision remains pending. The earlier migration-approval blocker is resolved.

Additional files: `tools/apply-kith-progression-local.cjs`, `tools/check-kith-local-auth.cjs`, both evidence JSON files, and this report. These helpers never print credentials; the application helper refuses remote Docker contexts and already-applied migration versions.


## Approved QA fixture gameplay results

User approved dedicated local QA fixtures. Two Kith were created only for the retained QA account; no existing player Kith were changed. Initial allocation correctly rejected an inconsistent test fixture HP cache. The fixture cache was corrected to its stored base-plus-IV value; no application or migration change was needed.

Passed against real ASKA authentication, current application routes and migrated database:

- Fourteen earned point allocations for level-15 Solen; duplicate request returned the same receipt without extra spending.
- Evolution readiness, authenticated Solen → Solite, exactly ten Light Deltas consumed, all fourteen allocations retained, full HP and Mana returned.
- Natural exploration without changing encounter probability; corrupted battle played through authenticated basic-attack requests to victory.
- Younger Kith received 25 XP, reached level 2 at 100 XP, and successfully allocated its newly earned point.
- Repeated session reads preserved the stored Delta result and did not repeat XP.
- Real sign-out and password sign-in preserved evolved stats, allocations and XP.

Evidence: `output/wildwood-progression-gameplay.json`. Fixtures retained with IDs `aa121212-1212-4121-8121-121212121201` and `aa121212-1212-4121-8121-121212121202`. The script is a one-time staged scenario; do not rerun it against completed fixtures expecting a fresh scenario. No credentials are recorded in evidence. Additional helpers: `tools/check-kith-local-gameplay.cjs` and `tools/inspect-kith-local.cjs`.

No staging/production access, commits, pushes, merges or deployments occurred. The temporary API server closed. Backup is retained. Desktop/mobile rendering of evolution remains untested. All-zero-Speed combat remains an explicit error pending a gameplay policy; no artificial Speed was introduced.

**Wildwood Blocked — all-zero-Speed combat outcome still needs a gameplay decision; rendered desktop/mobile gameplay remains unverified.**
