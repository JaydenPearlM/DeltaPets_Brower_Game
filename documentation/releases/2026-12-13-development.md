# December 13 development release handoff

Scope: reviewed source and forward migrations only. No environment credentials, authentication accounts, player records, inventory/currency/progression, private QA evidence or database backups belong in this release. HECTOR and production retain their own data. No remote database or deployment action was performed during preparation.

## Included

Wildwood exploration, two-second colored discoveries, battle/reward replay protection, XP and 70% matching Elemental Delta rewards; standard seven-IV Hatchlings, +2/-2 growth traits and calculated Speed >=1; player allocation; Solen-to-Solite evolution for ten Light Deltas, ceil(1.5 * base), and progression retention. Registry recovery-to-storage, approved egg prices, identity-preserving adoption and five-listing cap are integrated. Public pages retain legal review-draft labels.

Registry prices: common 100, uncommon 250, rare 500, epic 1000 Dots, using existing species rarity. Unpriced/special/protected eggs are unavailable. Adoption price is clamp(10 * sum of six calculated raw stats, 100, 1000). One queued egg per 24 hours while listing space is available. Existing normal hatch/corruption rules apply.

## Migration order and compatibility

On the established compatible DeltaPets schema, review the target's own history and apply ONLY missing approved versions in this order:

1. `20261206211642_registry_recovery_egg_buyer_adoptions.sql`
2. `20261212170000_wildwood_two_second_discoveries.sql`
3. `20261212200000_kith_progression_and_delta_rewards.sql`
4. `20261212210000_kith_calculated_speed_minimum.sql`
5. `20261213010710_registry_recovery_to_storage.sql`
6. `20261213010918_registry_approved_exchange_prices.sql`

The Registry foundation timestamp predates the already-shipped Wildwood versions. An existing target with those later versions may report an out-of-order pending migration. Do not rename applied files, reset history, copy ASKA's migration table, or blindly apply every historical migration. Review the exact pending set and target lineage first. Fresh bootstrap and established-database histories differ; do not replay the whole repository over a bootstrap database.

The approved-price migration requires the Registry tables and the progression `calculate_pet_combat_stats` function, with the Speed correction applied. It drops/replaces only zero-price CHECK constraints and defaults, not tables or player rows. It deliberately rejects existing zero-price Registry transaction/listing records rather than silently repricing them. Such records require a separately reviewed forward compatibility decision.

Keep the application/worker stopped until the complete approved Registry batch succeeds, preferably applying the reviewed missing batch atomically. The foundation contains historical zero-price defaults; the final forward migration supersedes them. Never start the current worker against that intermediate schema. Back up the TARGET database using its existing procedure. Do not transfer any ASKA backup or QA data. Confirm RLS/service-only permissions, recorded history and progression readiness 2 before starting the current app. Existing migrations were not edited.

The migration files contain function definitions and the one singleton schedule initialization, not account/QA seeding. DELETE statements inside Registry functions perform validated gameplay sales and restoration of archived mutation assignments; they are not migration-time data wipes. No historical player backfill or refunds are performed.

## Verification

Fresh ASKA checks: backend/frontend builds; Kith completion; 14 battle-engine checks; Wildwood party/integration; visible sparkle colors and 1999/2000 ms boundary; isolated real PostgreSQL progression, allocation, rewards/rollback/concurrency and evolution; Registry route and isolated PostgreSQL ownership/payment/concurrency/rollback tests; whitespace validation. Prior authenticated desktop/mobile gameplay and Registry/public-page checks are recorded in local completion reports; they were not all repeated for this release. Merged staging builds must pass before push.

## Partial work and deployment gates

- Legal pages are readable drafts, not approved published policies. Age/region/parental rules, retention/deletion, provider configuration, refund/cancellation, enforcement and final effective text need Jayden's approval.
- Entrance scenery has six existing images. Interior scene sets still lack final PNGs: forest_path, creek_crossing, flower_glade, shadow_hollow, corrupted_land. Planned phase assets: dawn, day, twilight, night, deep_night for each (25 images). Dedicated dusk images are optional under the existing twilight/day fallback. Existing SVG scenery remains usable; no artwork was generated.
- Preserve existing disabled/unavailable features and the current discovery feature-flag setting. Explicitly choose the target flag before QA; do not silently enable it.
- Existing audit finding outside these changes: the historical profiles SELECT policy/table grant can expose profile email to other authenticated users. Target ACL/exposure was not inspected here. Verify and resolve it before public exposure; the current changes do not introduce or repair it.
- HECTOR deployment requires target identity/history verification, backup, approved pending migrations and desktop/mobile smoke checks with HECTOR-owned test data. No HECTOR or production changes are authorized by this Git release. No main merge or production deployment is included.
