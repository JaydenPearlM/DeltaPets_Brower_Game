const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./n08-fixture.cjs');
require('tsx/cjs');
const { calculateKithStats } = require('../src/shared/pets/statCalculation.ts');
const species = require('../src/shared/pets/species/kithna-species.ts');
const { registryHatchDefinition } = load('routes/cities/kithna/registryAdoptions', {
  ...species,
  ...require('../src/shared/pets/species/all-species.ts'),
  ...require('../src/shared/pets/species/voidborne.ts'),
  ...require('../src/shared/pets/species/legendary-species.ts'),
  ...require('../src/routes/routePets/petsType.ts'),
  STARTERS: [],
});

for (const name of ['clodian', 'pebelin', 'magmado', 'shade', 'glimmer']) {
  test(name + ' uses runtime egg stats, independent of profile reference values', () => {
    const profile = require('../src/shared/pets/characterProfiles/kithna/' + name + '.json');
    const id = 'kithna_' + name;
    assert.ok(profile.species_ids.includes(id));
    assert.equal(profile.progression.species_definition_is_authoritative_for_base_stats, false);
    assert.match(profile.progression.base_stats_reference, /reference-only/);
    const runtime = species.KITHNA_NON_STARTER_SPECIES.find(s => s.id === id);
    const hatch = registryHatchDefinition({ species: id, line: runtime.line });
    assert.equal(hatch.id, id);
    assert.deepEqual(hatch.base, runtime.eggBaseStats);
  });
}

test('same-species individuals retain separate saved bases, allocations and modifiers', () => {
  const base = Object.freeze({ ...species.KITHNA_NON_STARTER_SPECIES[0].eggBaseStats, atk: 7 });
  const iv = Object.freeze({ hp: 1, atk: 1, def: 1, spd: 1, magi: 2, mana: 1 });
  const first = calculateKithStats(base, iv);
  const second = calculateKithStats(base, { ...iv, atk: iv.atk + 1 }, ['atk'], 'def', { atk: 1 });
  assert.equal(first.total.atk, 8);
  assert.equal(second.total.atk, 12);
  assert.equal(second.total.def, Math.max(0, first.total.def - 2));
});
