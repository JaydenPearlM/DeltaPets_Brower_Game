const test = require('node:test'), a = require('node:assert/strict'), { load } = require('./n08-fixture.cjs');
test('Concurrent research initialization and skill equipment guards', async (ctx) => {
    let row, mode, reads = 0, writes = 0, rpcs = [], guards = [], id = '12345678-1234-4234-8234-123456789012';
    const db = {
        from(t) {
            let owner, insert;
            return {
                select() {
                    return this;
                }, eq(k, v) {
                    owner = v;
                    return this;
                }, insert(v) {
                    insert = v;
                    return this;
                }, single() {
                    guards.push([t, insert?.user_id ?? owner]);
                    if (insert) {
                        writes++;
                        if (mode === 'err')
                            return { error: { code: 'XX' } };
                        if (row || mode === 'retryFail')
                            return { error: { code: '23505' } };
                        return { data: row = insert };
                    }
                    reads++;
                    return row ? { data: row } : { error: { code: 'PGRST116' } };
                }
            };
        }, rpc(n, b) {
            rpcs.push([n, b]);
            return {
                data: {
                    skill_id: id, milestone_key: 'level-2', equipment_decision: 'declined', equipment_decision_slot: null
                }
            };
        }
    };
    const guard = () => {
    }, m = { logger: { error() {
            } }, supabaseAdmin: db, requireUser: guard }, route = load('routes/battle/pveInstabilities', m).pveInstabilitiesRouter.stack.find(l => l.route.path === '/research').route;
    async function get() {
        let code = 200, out;
        await route.stack[1].handle({ user: { id: 'u' } }, { status(c) {
                code = c;
                return this;
            }, json(v) {
                out = v;
            } });
        return [code, out];
    }
    a.equal(route.stack[0].handle, guard);
    let ok = [200, { stats: { user_id: 'u' } }];
    a.deepEqual(await Promise.all([get(), get()]), [ok, ok]);
    a.equal(writes, 2);
    a.equal(reads, 3);
    a.deepEqual(await get(), ok);
    a.equal(writes, 2);
    row = null;
    for (mode of ['err', 'retryFail'])
        a.equal((await get())[0], 500);
    for (const g of guards)
        a.deepEqual(g, ['pve_research_stats', 'u']);
    const contracts = load('pets/level2/contracts', {}), s = load('pets/level2/skillProgression', {
        ...m, ...contracts, ...require('../dist/lib/AppError'), catalog: null, __esModule: true, default: require('../src/shared/pets/characterProfiles/skillCatalog.json'), ...require('../dist/shared/pets/characterProfiles/characterRegistry'), ...require('../dist/battle/speciesSkills')
    });
    for (let role of ['tank', 'healer', 'dps', 'sorcerer'])
        a.ok(contracts.combatRoleSchema.safeParse(role).success);
    a.equal(s.learningPath('light_starter', 'light').length, 10);
    let input = { milestoneKey: 'level-2', slot: null };
    for (let pet of [{ stage: 'egg' }, { stage: 'pre_hatchling' }, { stage: 'hatchling', ran_away: true }])
        await a.rejects(s.decideEquipment('u', pet, input), e => e.code === 'SKILL_INELIGIBLE');
    await a.rejects(s.decideEquipment('u', { stage: 'hatchling' }, { ...input, slot: 5 }));
    a.equal(rpcs.length, 0);
    await s.decideEquipment('u', { id, stage: 'hatchling' }, input);
    a.deepEqual(rpcs, [['resolve_species_skill_equipment', { p_user_id: 'u', p_pet_id: id, p_milestone_key: 'level-2', p_slot: null }]]);
});
test('Skill joins, wallet contention and evolution RPC eligibility', async (ctx) => {
    const id = '12345678-1234-4234-8234-123456789012', q = [], rpc = [], pet = {
        id, species: 'light_starter', line: 'light', stage: 'hatchling', level: 15, hp_cur: 1, ran_away: false
    };
    let rows = [], owned = pet, wallet, err, retry = false, result = { success: false, error: 'denied' };
    const db = {
        from(t) {
            let ins;
            return {
                select(v) {
                    q.push([t, v]);
                    return this;
                }, eq(k, v) {
                    q.push([k, v]);
                    return t === 'pet_skills' ? { data: rows } : t === 'pet_skill_milestone_claims' ? { data: [] } : this;
                }, insert(v) {
                    a.deepEqual(v, { user_id: 'u', dots: 5000, crystals: 0 });
                    ins = v;
                    return this;
                }, maybeSingle() {
                    if (t === 'pets')
                        return { data: owned };
                    if (!ins)
                        return { data: wallet };
                    if (err || wallet)
                        return { error: { code: err || '23505' } };
                    return { data: wallet = ins };
                }, single() {
                    return retry ? { error: { code: 'failed' } } : { data: wallet };
                }
            };
        }, rpc(n, v) {
            if (n === 'kith_progression_readiness')
                return { data: 2 };
            rpc.push([n, v]);
            return { data: result };
        }
    };
    const m = {
        supabaseAdmin: db, requireUser() {
        }, logger: { info() {
            }, error() {
            } }, findPetSpeciesById: () => ({ evolution: { lowform: 'Name' } })
    };
    const contracts = load('pets/level2/contracts', {}), s = load('pets/level2/skillProgression', {
        ...m, ...contracts, ...require('../dist/lib/AppError'), catalog: null, __esModule: true, default: require('../src/shared/pets/characterProfiles/skillCatalog.json'), ...require('../dist/shared/pets/characterProfiles/characterRegistry'), ...require('../dist/battle/speciesSkills')
    });
    const def = { id, slug: 's', name: 'name', description: null, required_level: 2, requirements: {} }, r = { skill_id: id, equipped: true, equipped_slot: 1, unlocked_at: 'now' };
    for (let d of [null, def, undefined]) {
        rows = d === undefined ? [] : [{ ...r, definition: d }];
        q.length = 0;
        a.deepEqual(await s.readSkillState(pet), s.skillState(pet, rows.length ? [r] : [], [], d ? [d] : []));
        a.deepEqual(q.map(x => x[0]), ['pet_skills', 'pet_id', 'pet_skill_milestone_claims', 'pet_id']);
        a.match(q[0][1], /definition:skill_defs/);
        a.equal(q[1][1], id);
        a.equal(q[3][1], id);
    }
    rows = [{ ...r, definition: {} }];
    await a.rejects(s.readSkillState(pet), e => e.code === 'SKILL_INVALID_RESPONSE');
    const w = load('routes/me', m, 'export {getOrCreateWallet}').getOrCreateWallet;
    q.length = 0;
    a.deepEqual(await Promise.all([w('u'), w('u')]), [{ dots: 5000 }, { dots: 5000 }]);
    a.equal(q.filter(x => x[0] === 'user_id' && x[1] === 'u').length, 3);
    wallet = { dots: 41 };
    a.deepEqual(await w('u'), wallet);
    wallet = null;
    err = 'XX';
    await a.rejects(w('u'), e => e.code === 'XX');
    retry = true;
    err = '23505';
    await a.rejects(w('u'), e => e.code === 'failed');
    const h = load('routes/routePets/resonanceEvolution', m).resonanceEvolutionRouter.stack.find(l => l.route.path.endsWith('/resonance-evolution')).route.stack.at(-1).handle;
    async function go(p = id) {
        q.length = 0;
        let status = 200;
        return h({ params: { petId: p }, user: { id: 'u' }, body: { fromStage: 'hatchling', toStage: 'lowform' } }, { status(n) {
                status = n;
                return this;
            }, json(v) {
                return [status, v];
            } });
    }
    a.equal((await go('bad'))[0], 400);
    a.equal(q.length, 0);
    owned = null;
    a.equal((await go())[0], 404);
    a.deepEqual(q.slice(1), [['id', id], ['user_id', 'u']]);
    for (let x of [{ ran_away: true }, { level: 14 }, { hp_cur: 0 }]) {
        owned = { ...pet, ...x };
        a.equal((await go())[0], 409);
    }
    a.equal(rpc.length, 0);
    owned = pet;
    a.deepEqual(await go(), [409, { error: 'denied' }]);
    a.deepEqual(rpc, [['commit_solen_lowform', { p_user_id: 'u', p_pet_id: id, p_species: pet.species, p_next_name: 'Name' }]]);
    const receipt = {
        pet: {
            id, name: 'Name', species: pet.species, line: 'light', stage: 'lowform', hp_cur: 1, hp_max: 20, xp: 0, mp_cur: 1, mp_max: 10
        }, previous_hp: 1, previous_hp_max: 10, consumed_deltas: 10, delta_slug: 'light-delta'
    };
    result = { success: true, ...receipt };
    a.deepEqual(await go(), [200, receipt]);
});
test('Egg rollback, Wildwood retries, PvE actions and reserve uniqueness', async (ctx) => {
    const express = require('express');
    let mode, filters, count, holds = [], pending, egg = { species: { rules: {}, evolution: { egg: 'Egg' }, findXpReward: 20 }, eggQuality: {} };
    const m = {
        requireUser() {
        }, registryExchangeRouter: express.Router(), logger: { info() {
            }, error() {
            } }, rollIV() {
        }, speciesSkillIds: [], calculateMend: () => 4, calculateDamage: () => 3,
        insertBaseStats() {
            if (mode === 'new')
                pending.set('u', {});
            if (mode.startsWith('rollback') || mode === 'new')
                throw Error();
        },
        awardXpToActivePet() {
            if (mode === 'fail')
                throw Error();
            return mode === 'none' ? null : { amount: 17 };
        },
        supabaseAdmin: {
            rpc(n, v) {
                holds.push([n, v.p_encounter_id]);
                return mode === 'lost' ? { error: {} } : { data: { success: true, held: true, xp_awarded: 20 } };
            }, from(t) {
                a.equal(t, 'pets');
                return {
                    insert(x) {
                        a.equal(x.user_id, 'u');
                        count++;
                        return this;
                    }, select() {
                        return this;
                    }, single() {
                        return mode === 'timeout' || mode === 'reject' ? { error: { code: mode === 'timeout' ? '' : '23514' } } : { data: { id: 'egg1' } };
                    }, delete() {
                        filters = {};
                        return this;
                    }, eq(k, v) {
                        filters[k] = v;
                        return this;
                    }, maybeSingle() {
                        if (mode === 'rollbackThrow')
                            throw Error();
                        return mode === 'rollbackZero' ? { data: null } : mode === 'rollbackError' ? { error: {} } : { data: { id: 'egg1' } };
                    }
                };
            }
        }
    };
    const k = load('routes/cities/kithna/kithnaEncounter', m, 'export {pendingRoamEncounterByUser}');
    pending = k.pendingRoamEncounterByUser;
    function call(r, path, body, user = 'u') {
        let status = 200;
        return r.stack.find(l => l.route?.path === path).route.stack.at(-1).handle({ user: { id: user }, body, params: { battleId: 'b' } }, { status(n) {
                status = n;
                return this;
            }, json(v) {
                return [status, v];
            } });
    }
    const take = () => call(k.kithnaRouter, '/roam/take');
    for (mode of ['rollback', 'rollbackThrow', 'rollbackZero', 'rollbackError', 'new', 'timeout', 'reject', 'fail', 'none', 'ok']) {
        pending.set('u', egg);
        count = 0;
        let [s, r] = await take();
        if (['fail', 'none', 'ok'].includes(mode)) {
            a.equal(s, 200);
            a.equal(r.xp_awarded, mode === 'ok' ? 17 : 0);
        }
        else
            a.equal(s, 500);
        if (mode.startsWith('rollback'))
            a.deepEqual(filters, { id: 'egg1', user_id: 'u', stage: 'egg', location: 'storage' });
        if (mode === 'new')
            a.notEqual(pending.get('u'), egg);
        else if (['reject', 'rollback'].includes(mode))
            a.equal(pending.get('u'), egg);
        else
            a.equal((await take())[0], 409);
        a.equal(count, 1);
    }
    pending.set('u', egg);
    count = 0;
    a.deepEqual((await Promise.all([take(), take()])).map(x => x[0]), [200, 409]);
    a.equal(count, 1);
    pending.set('u', { ...egg, wildwoodRoomId: 'r', encounterId: 'enc' });
    mode = 'lost';
    a.match((await take())[1].error, /retry/);
    mode = 'ok';
    a.equal((await take())[1].held, true);
    a.deepEqual(holds, Array(2).fill(['hold_wildwood_egg', 'enc']));
    const b = load('routes/battle/battlePve', m, 'export {advanceBattle,battleStore}'), r = b.battlePveRouter, id = 'adccffff-1111-4444-8888-abcdef123456';
    for (let petIds of [['bad'], [id, id.toUpperCase()]])
        a.equal((await call(r, '/start', { petIds }))[0], 400);
    const unit = (id, side = 'player') => ({
        id, name: id, side, hpCur: 50, hpMax: 100, status: {}, turnMeter: 0, spd: 5, element: 'water', level: 1, magi: 1, atk: 1, def: 1
    });
    let p, e, y, state;
    function reset() {
        p = unit('p');
        p.spd = 100;
        e = unit('e', 'enemy');
        y = unit('y');
        state = {
            userId: 'u', status: 'active', activeUnitId: 'p', playerTeam: [p, y], enemyTeam: [e], log: [], autoMode: false
        };
        b.battleStore.set('b', state);
    }
    reset();
    const act = (body, u) => call(r, '/:battleId/action', { actorId: 'p', action: 'skill', ...body }, u);
    a.equal((await act({}, 'other'))[0], 404);
    a.equal((await call(r, '/:battleId/auto', { autoMode: 'false' }))[0], 400);
    a.equal((await call(r, '/:battleId/auto', { autoMode: false }))[0], 200);
    for (let body of [{ skillId: 'bad' }, { targetId: 'y' }, { skillId: 'weaken', targetId: 'p' }, { actorId: 'y' }, { action: 'bogus' }])
        a.equal((await act(body))[0], 400);
    y.hpCur = 0;
    a.equal((await act({ skillId: 'mend', targetId: 'y' }))[0], 400);
    a.equal(state.log.length, 1);
    reset();
    a.equal((await act({ skillId: 'mend' }))[0], 200);
    a.equal(p.hpCur, 54);
    reset();
    a.equal((await act({}))[0], 200);
    a.equal(e.hpCur, 47);
    reset();
    a.equal((await act({ action: 'guard' }))[0], 200);
    a.ok(state.log.some(x => /guard/i.test(x)));
    reset();
    p.hpCur = 1;
    p.status.burn = 1;
    p.turnMeter = 100;
    y.spd = 90;
    b.advanceBattle(state);
    a.equal(state.activeUnitId, 'y');
    const { createBattle } = load('battle/battleEngine', m);
    const part = (id, side = 'player') => ({
        id, side, name: id, speciesId: id, element: 'water', level: 1, row: 'front', hpMax: 10, hpCur: 10, atk: 1, def: 1, magi: 1, spd: 1, sourcePetId: id
    });
    let x = part('x'), z = part('z', 'enemy');
    for (let reserves of [undefined, [], [part('y')]]) {
        let make = t => createBattle('b', [x, t], 1, 10, reserves);
        make(z);
        a.throws(() => make({ ...z, id: 'x' }), /Duplicate/);
        a.throws(() => make({ ...z, sourcePetId: 'x' }), /Duplicate/);
    }
    a.throws(() => createBattle('b', [x, z], 1, 10, [x]), /Duplicate reserve/);
});
