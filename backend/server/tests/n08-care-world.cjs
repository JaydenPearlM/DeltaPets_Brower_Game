const test = require('node:test'), a = require('node:assert/strict'), { load } = require('./n08-fixture.cjs');
test('Care clock, caps, favorites, pre-hatchling and stale ownership retry', async (ctx) => {
    const m = {};
    for (let f of ['shared/constants', 'lib/utils', 'lib/deltaTime', 'shared/pets/care/stageCare', 'shared/pets/care/CareDecay', 'lib/petCareHelpers', 'lib/AppError', 'routes/care/ownedCare'])
        Object.assign(m, load(f, m));
    const min = 60000, t = Date.UTC(2026, 0, 1, 3), iso = n => new Date(n).toISOString(), p = {
        id: 'aaaaaaaa-1111-4444-8888-123456789012', rest: 30, energy: 60, hatch_time_alignment: 'day_pigeon', last_care_decay_at: iso(t - 10 * min)
    }, f = m.applyCareDecay;
    a.equal(m.RUNAWAY_THRESHOLD_HOURS, 72);
    a.equal(f(p, t - 1).rest, 30);
    a.equal(f(p, t).rest, 31);
    a.equal(f(p, t).energy, 62);
    a.equal(f({ ...p, rest: 50, energy: 100 }, t).energy, 100);
    a.equal(f({ ...p, hatch_time_alignment: 'night_owl' }, t).rest, 30);
    for (const v of [null, 'bad'])
        a.equal(f({ ...p, last_care_decay_at: v }, t).last_care_decay_at, iso(t));
    let n = { ...p, hunger: 0, neglect_hours: 68, last_care_decay_at: iso(t - 240 * min) };
    a.equal(f(n, t).ran_away, true);
    a.equal(f({ ...n, is_favorite: true }, t).ran_away, false);
    a.equal(f({ ...n, neglect_hours: 67 }, t).ran_away, false);
    a.equal(f({ ...n, hunger: 30, happy: 0, stage: 'pre_hatchling' }, t).ran_away, false);
    let calls = 0, reads = 0;
    ctx.mock.method(Date, 'now', () => t + reads++);
    m.fetchActivePet = async (u) => {
        a.equal(u, 'u');
        return { pet: { ...p, bond: calls } };
    };
    m.cooldownsFromPetRow = () => ({});
    m.supabaseAdmin = {
        rpc(name, v) {
            a.equal(name, 'perform_owned_care');
            a.equal(v.p_user_id, 'u');
            a.equal(v.p_pet_id, p.id);
            a.equal(v.p_expected.bond, calls);
            a.equal(v.p_expected.last_care_decay_at, p.last_care_decay_at);
            a.equal(v.p_patch.last_care_decay_at, iso(t + calls));
            a.equal(v.p_patch.rest, 31);
            return calls++ ? { data: { pet: p, consumed_slug: null } } : { error: { code: 'P0001', message: 'CARE_STALE' } };
        }
    };
    const r = await m.performOwnedCare('u', 'pet');
    a.equal(r.server_now, iso(t + 1));
    a.equal(reads, 2);
    a.equal(calls, 2);
});
test('Wildwood quest combinations, owner scope, duplicates and read failures', async (ctx) => {
    let rows = [], calls = [], fail;
    const db = {
        from(t) {
            const f = {};
            calls.push([t, f]);
            return {
                select(s) {
                    if (t === 'player_quests')
                        a.equal(s, 'quest_key, status, progress, target');
                    return this;
                }, eq(k, v) {
                    f[k] = v;
                    return this;
                }, in(k, v) {
                    a.equal(k, 'quest_key');
                    a.deepEqual(v, ['somethings_afoot', 'assanti_food_trouble']);
                    return {
                        data: rows.filter(r => r.user_id === f.user_id && v.includes(r.quest_key)), error: fail === t ? Error(t) : null
                    };
                }, maybeSingle() {
                    return { data: t === 'trainer_progression' ? { trainer_level: 7 } : { id: 'run' }, error: fail === t ? Error(t) : null };
                }
            };
        }
    };
    const e = load('routes/cities/kithna/wildwoodState', { supabaseAdmin: db });
    const keys = [e.SOMETHINGS_AFOOT_KEY, e.ASSANTI_FOOD_QUEST_KEY], states = [null, 'available', 'active', 'ready_to_turn_in', 'completed'], get = () => e.getWildwoodState('u');
    for (const x of states)
        for (const y of states) {
            calls = [];
            rows = [{ user_id: 'other', quest_key: keys[0], status: 'completed' }, { user_id: 'u', quest_key: 'other' }];
            let expected = [x, y].map((s, i) => {
                if (s)
                    rows.unshift({ user_id: 'u', quest_key: keys[i], status: s, progress: '2', target: '9' });
                return { key: keys[i], status: s ?? 'available', progress: s ? 2 : 0, target: s ? 9 : i ? 3 : 5 };
            });
            const unlocked = expected[0].status !== 'available';
            a.deepEqual(await get(), {
                quest: expected[0], foodQuest: expected[1], wildwoodUnlocked: unlocked, expeditionUnlocked: unlocked, dailyFoodUnlocked: y === 'completed', aliuneSignalUnlocked: x === 'completed', trainerLevel: 7, expedition: { id: 'run' }
            });
            a.deepEqual(calls, [['player_quests', { user_id: 'u' }], ['wildwood_expeditions', { user_id: 'u', status: 'active' }], ['trainer_progression', { user_id: 'u' }]]);
        }
    for (const key of keys) {
        rows = Array(2).fill({ user_id: 'u', quest_key: key });
        await a.rejects(get(), /Duplicate/);
    }
    rows = [];
    for (fail of ['player_quests', 'wildwood_expeditions', 'trainer_progression'])
        await a.rejects(get(), new RegExp(fail));
});
test('Team query budget, stat parity, artwork, eligibility and passive rolls', async (ctx) => {
    let calls = [], pick = 0, short = false;
    const pets = ['a', 'b', 'c', 'd'].map((id, i) => ({
        id, user_id: 'u', name: id, species: 'normal', line: 'fire', stage: 'hatchling', level: 2, ran_away: false, hp_cur: 10, hp_max: 15, atk: 1, def: 1, magi: 1, spd: 1, portrait_url: i ? null : 'art', sprite_url: 'sprite', growth_strong_stats: ['hp'], growth_weak_stat: 'def', passive_trait_id: i < 2 ? 't' : null, passive_trait_key: 'key'
    }));
    const tables = {
        pets, party_slots: pets.map(p => ({ user_id: 'u', pet_id: p.id })), pet_stats: pets.map(p => ({
            pet_id: p.id, base_hp: 5, base_atk: 3, base_def: 3, base_mana: 2, base_magi: 1, base_spd: 1, base_total: 15
        })), pet_stat_allocations: pets.flatMap(p => [0, 1, 2].map(level => ({ pet_id: p.id, level, mana: level || 99, atk: 1 }))), passive_traits: [{ id: 't', key: 'other', effects: { mana: 1 }, is_active: true, rarity: 'rare' }, { id: 'y', key: 'key', effects: { mana: 2 }, is_active: true, rarity: 'common' }, { id: 'z', key: 'key', effects: { mana: 100 }, is_active: false }], trainer_progression: []
    };
    const m = {
        supabaseAdmin: {
            from(t) {
                let data = tables[t];
                calls.push(t);
                return {
                    select() {
                        return this;
                    }, eq(k, v) {
                        data = data.filter(r => r[k] === v);
                        return this;
                    }, in(k, v) {
                        data = data.filter(r => v.includes(r[k]));
                        return this;
                    }, gte(k, v) {
                        data = data.filter(r => r[k] >= v);
                        return this;
                    }, order() {
                        return this;
                    }, maybeSingle() {
                        return { data: data[0] ?? null };
                    }, then(f) {
                        f({ data, count: data.length + Number(short) });
                    }
                };
            }
        }, isVoidborneLine: l => l === 'voidborne'
    };
    Object.assign(m, load('shared/battle/mana'), load('shared/pets/statCalculation', m));
    const cur = load('routes/routePets/petsStats', m), q = load('shared/pets/eggQualityRoll', m, '', { 'node:crypto': { randomInt(lo, hi) {
                a.equal(lo, 0);
                a.equal(hi, 2);
                return pick;
            } } });
    const { loadTeam } = load('routes/cities/kithna/wildwoodBattleService', {
        ...m, ...cur, findPetSpeciesById: () => ({ displayName: 'art' }), VELUNE: { id: 'legend', requiredTrainerLevel: 10 }
    }, 'export {loadTeam}');
    let expected = await Promise.all(pets.map(p => cur.fetchTotalPoints(p.id)));
    calls = [];
    let got = await cur.fetchTeamPoints(pets);
    a.deepEqual([...got.values()], expected);
    a.equal(calls.length, 4);
    a.equal(got.get('a').mpMax, 18);
    a.equal(got.get('c').mpMax, 21);
    a.deepEqual(await cur.fetchTotalPoints('a'), expected[0]);
    a.deepEqual(await cur.fetchPassiveEffects(null, 'key'), { mana: 2 });
    a.deepEqual(await cur.fetchPassiveEffects('missing', 'key'), {});
    short = true;
    await a.rejects(cur.fetchTeamPoints(pets), /Incomplete/);
    short = false;
    tables.passive_traits[0].effects.mana = 2;
    a.equal((await cur.fetchTeamPoints(pets)).get('a').mpMax, 21);
    for (pick of [0, 1]) {
        const t = tables.passive_traits[pick];
        a.equal((await q.rollEggPassiveTrait()).rarity, t.rarity);
    }
    a.deepEqual(await loadTeam('other'), []);
    pets[1].stage = 'pre_hatchling';
    let team = await loadTeam('u');
    a.deepEqual(team.map(p => p.id), ['a', 'c', 'd']);
    a.deepEqual(team.map(p => p.imageUrl), ['art', 'sprite', 'sprite']);
    pets[2].user_id = 'x';
    await a.rejects(loadTeam('u'), /incomplete/);
    pets[2].user_id = 'u';
    pets[2].ran_away = true;
    await a.rejects(loadTeam('u'), /hatched/);
    pets[2].ran_away = false;
    pets[2].species = 'legend';
    await a.rejects(loadTeam('u'), /Trainer Level/);
});
