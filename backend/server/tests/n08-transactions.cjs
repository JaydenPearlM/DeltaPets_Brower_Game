const test = require('node:test'), a = require('node:assert/strict'), { load, handler, response } = require('./n08-fixture.cjs');
const time = load('lib/deltaTime');

test('owned item care uses one catalog read and one scoped RPC without legacy bonuses', async () => {
    const pet = { id: 'aaaaaaaa-1111-4444-8888-123456789012', clean: 10, happy: 20 };
    const calls = [], owners = [];
    let reads = 0;
    const { ownedItemCareHandler } = load('routes/care/ownedCare', {
        ...load('lib/utils'), ...load('lib/AppError'), ...load('pets/cooldowns'),
        ...load('lib/petCareHelpers'),
        getTutorialCare() {
            reads++;
            return [{ slug: 'soap', effects: { clean: 4 } }];
        },
        async fetchActivePet(owner) {
            owners.push(owner);
            return { pet, used: 'active' };
        },
        supabaseAdmin: {
            async rpc(name, args) {
                calls.push({ name, args });
                return { data: { pet: { ...pet, clean: 14 }, consumed_slug: 'soap' } };
            }
        }
    });
    const res = response();
    await ownedItemCareHandler({ user: { id: 'u' }, body: { slug: 'soap' } }, res);
    a.equal(res.code, 200);
    a.equal(res.body.consumed_slug, 'soap');
    a.equal(reads, 1);
    a.deepEqual(owners, ['u']);
    a.equal(calls.length, 1);
    const [{ name, args }] = calls;
    a.equal(name, 'perform_owned_item_care');
    a.equal(args.p_user_id, 'u');
    a.equal(args.p_pet_id, pet.id);
    a.equal(args.p_slug, 'soap');
    a.equal(args.p_expected.clean, 10);
    a.equal(args.p_patch.clean, 14);
    a.ok(!('happy' in args.p_patch));
    a.ok(Number.isFinite(Date.parse(args.p_patch.cd_clean_ends_at)));
});

test('passive hydration prefers active trait ID, supports key-only pets and preserves missing traits', async () => {
    const queries = [];
    const supabaseAdmin = {
        from(table) {
            const filters = {};
            queries.push({ table, filters });
            return {
                select() { return this; },
                eq(key, value) { filters[key] = value; return this; },
                maybeSingle() {
                    return { data: filters.id === 'missing' ? null : { id: 'a', key: 'swift', effects: { spd: 1 } } };
                }
            };
        }
    };
    const { hydratePassiveTrait } = load('lib/petCareHelpers', { supabaseAdmin });
    const plain = { id: 'pet' };
    a.equal(await hydratePassiveTrait(plain), plain);
    const hydrated = await hydratePassiveTrait({ passive_trait_id: 'a', passive_trait_key: 'old' });
    a.deepEqual(hydrated.passive_trait_effects, { spd: 1 });
    a.equal((await hydratePassiveTrait({ passive_trait_key: 'swift' })).passive_trait_id, 'a');
    const missing = { passive_trait_id: 'missing' };
    a.equal(await hydratePassiveTrait(missing), missing);
    a.deepEqual(queries.map(q => q.filters), [
        { is_active: true, id: 'a' }, { is_active: true, key: 'swift' }, { is_active: true, id: 'missing' }
    ]);
    a.ok(queries.every(q => q.table === 'passive_traits'));
});
test('daily care has one winner at reset, preserves ribbon and forwards rejected reads', async (ctx) => {
    let now = time.DELTA_CYCLE_MS * 10, row = null, fail = false;
    ctx.mock.method(Date, 'now', () => now);
    const supabaseAdmin = {
        from(table) {
            a.equal(table, 'daily_care');
            if (fail)
                throw Error('private');
            const filters = {};
            let insert, patch;
            return {
                select() {
                    return this;
                }, eq(k, v) {
                    filters[k] = v;
                    return this;
                }, insert(v) {
                    insert = v;
                    return this;
                }, update(v) {
                    patch = v;
                    return this;
                },
                maybeSingle() {
                    if (insert) {
                        a.equal(insert.user_id, 'u');
                        if (row)
                            return { error: { code: '23505' } };
                        row = insert;
                    }
                    else
                        a.equal(filters.user_id, 'u');
                    if (patch) {
                        if (filters.streak !== row.streak || filters.last_completed_at !== row.last_completed_at)
                            return { data: null };
                        row = { ...row, ...patch };
                    }
                    return { data: row };
                }
            };
        }
    };
    const router = load('routes/care/dailyCare', { ...time, supabaseAdmin, requireUser() {
        }, logger: { error() {
            } } }).dailyCareRouter;
    async function complete() {
        const res = response();
        await handler(router, '/complete')({ user: { id: 'u' } }, res, a.fail);
        return res;
    }
    for (const streak of [1, 2]) {
        const results = await Promise.all([complete(), complete()]);
        a.deepEqual(results.map(r => r.code).sort(), [200, 409]);
        a.equal(row.streak, streak);
        a.equal(row.alpha_ribbon_awarded, streak === 2);
        a.equal((await complete()).code, 409);
        now += time.DELTA_CYCLE_MS;
        row.alpha_ribbon_awarded = true;
    }
    fail = true;
    for (const path of ['/status', '/complete']) {
        const res = response(), errors = [];
        await handler(router, path)({ user: { id: 'u' } }, res, e => errors.push(e));
        a.equal(errors.length, 1);
        a.ok(!errors[0].message.includes('private'));
        a.equal(res.body, undefined);
    }
});
test('care writes stop before party cleanup on owner mismatch or stale snapshots', async () => {
    let calls = [];
    const supabaseAdmin = {
        from(table) {
            const filters = {};
            calls.push([table, filters]);
            return {
                update() {
                    return this;
                }, select() {
                    return this;
                }, delete() {
                    return this;
                }, eq(k, v) {
                    filters[k] = v;
                    return this;
                }, is(k, v) {
                    filters[k] = v;
                    return this;
                },
                maybeSingle() {
                    return { data: filters.user_id === 'u' && filters.hunger !== 1 ? { id: 'p' } : null };
                }
            };
        }
    };
    const { updatePetCareStats } = load('lib/petCareHelpers', { supabaseAdmin });
    const write = (id, hunger) => updatePetCareStats(id, 'p', { ran_away: true, last_care_decay_at: new Date(0).toISOString() }, { hunger });
    await a.rejects(write('', 0));
    a.equal(calls.length, 0);
    for (const args of [['other', 0], ['u', 1]]) {
        calls = [];
        await a.rejects(write(...args), /changed/);
        a.equal(calls.length, 1);
    }
    calls = [];
    await write('u', 0);
    a.deepEqual(calls.map(c => c[0]), ['pets', 'pets', 'party_slots']);
    for (const [table, f] of calls) {
        a.equal(f.user_id, 'u');
        a.equal(f[table === 'pets' ? 'id' : 'pet_id'], 'p');
    }
    a.equal(calls[0][1].last_care_decay_at, null);
});
test('cooldowns and Kennith rotation keep exact boundaries', () => {
    const c = load('pets/cooldowns');
    for (const [key, ms] of Object.entries({ feed: 0, clean: 90000, play: 120000, bond: 75000 })) {
        const row = { [c.colNameForKey(key)]: c.calcNewCooldownEndsAtIso(0, key) };
        a.equal(c.cooldownsFromPetRow(row, 0)[key].remaining_ms, ms);
        a.equal(c.cooldownsFromPetRow(row, ms)[key].ready, true);
    }
    const { getKennithDay } = load('lib/kennithDay', time);
    const edge = time.DELTA_CYCLE_MS - 75 * 60000;
    a.equal(getKennithDay(edge - 1).deltaDay, 0);
    a.equal(getKennithDay(edge).deltaDay, 1);
    a.equal(Date.parse(getKennithDay(edge - 1).nextRotationAt), edge);
});
test('Kennith reads four catalogs per snapshot, preserves order and rejects bad records', () => {
    let reads = 0, price = 2, mode = '';
    const fs = {
        readFileSync(file) {
            reads++;
            if (mode === 'json')
                return '{';
            return JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ slug: mode === 'duplicate' ? 'same' : require('node:path').basename(file) + i, price })));
        }
    };
    const { getKennithStockSnapshot: snapshot } = load('lib/kennithStock', {}, '', { 'node:fs': fs });
    const first = snapshot(10);
    a.equal(reads, 4);
    a.equal(first.seed.length, 20);
    a.equal(first.catalog.length, 24);
    a.deepEqual(snapshot(10), first);
    a.equal(reads, 8);
    price = 3;
    a.ok(snapshot(10).seed.every(r => r.price === 3));
    price = -1;
    a.throws(() => snapshot(10), /Invalid/);
    price = 2;
    for (mode of ['duplicate', 'json'])
        a.throws(() => snapshot(10), /Invalid/);
});
