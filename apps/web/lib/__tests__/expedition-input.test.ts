import { describe, expect, it } from 'vitest';
import { parseExpeditionInput, parseTradeQuoteInput } from '../expedition-input';

// Tvar vstupu příkazu výpravě (expeditions.md – Výběr a skupina).

const ID = '8c1f0a52-5f6e-4a46-8f4b-0b5a6a3c9d11';
const input = (over: Record<string, unknown> = {}): unknown => ({
  villageId: ID,
  people: [1, 2, 3],
  command: { kind: 'go', pos: { x: 10, z: 20 } },
  ...over,
});

describe('parseExpeditionInput', () => {
  it('rozkaz, Domů, Osedlat a Sesednout projdou', () => {
    expect(parseExpeditionInput(input())).toEqual({
      villageId: ID,
      people: [1, 2, 3],
      command: { kind: 'order', order: { kind: 'go', pos: { x: 10, z: 20 } } },
    });
    expect(parseExpeditionInput(input({ command: { kind: 'home' } }))?.command).toEqual({
      kind: 'order',
      order: { kind: 'home' },
    });
    expect(parseExpeditionInput(input({ command: { kind: 'saddle' } }))?.command).toEqual({
      kind: 'saddle',
    });
    expect(parseExpeditionInput(input({ command: { kind: 'dismount' } }))?.command).toEqual({
      kind: 'dismount',
    });
    // Odzbrojit (plán Dobytí vsi, fáze 1) – bez dalších polí
    expect(parseExpeditionInput(input({ command: { kind: 'disarm' } }))?.command).toEqual({
      kind: 'disarm',
    });
    expect(parseExpeditionInput(input({ command: { kind: 'disarm', x: 1 } }))).toBeNull();
    // útok na vyhnané zvíře lovu
    expect(parseExpeditionInput(input({ command: { kind: 'strike' } }))?.command).toEqual({
      kind: 'strike',
    });
    expect(parseExpeditionInput(input({ command: { kind: 'strike', x: 1 } }))).toBeNull();
  });

  it('go smí mít cell s celými čísly', () => {
    const command = { kind: 'go', pos: { x: 1, z: 2 }, cell: { x: -1, y: 3 } };
    expect(parseExpeditionInput(input({ command }))?.command).toEqual({
      kind: 'order',
      order: command,
    });
    expect(
      parseExpeditionInput(input({ command: { ...command, cell: { x: 1.5, y: 3 } } })),
    ).toBeNull();
    expect(parseExpeditionInput(input({ command: { ...command, cell: { x: 1 } } }))).toBeNull();
  });

  it('duplicitní, NaN, 201 lidí, prázdný výběr a neznámý příkaz → null', () => {
    expect(parseExpeditionInput(input({ people: [1, 1] }))).toBeNull();
    expect(parseExpeditionInput(input({ people: [1, Number.NaN] }))).toBeNull();
    expect(parseExpeditionInput(input({ people: [1.5] }))).toBeNull();
    expect(parseExpeditionInput(input({ people: [-1] }))).toBeNull();
    expect(parseExpeditionInput(input({ people: [] }))).toBeNull();
    expect(
      parseExpeditionInput(input({ people: Array.from({ length: 201 }, (_, i) => i + 1) })),
    ).toBeNull();
    expect(
      parseExpeditionInput(input({ people: Array.from({ length: 200 }, (_, i) => i + 1) })),
    ).not.toBeNull();
    expect(parseExpeditionInput(input({ command: { kind: 'attack' } }))).toBeNull();
    expect(parseExpeditionInput(input({ command: { kind: 'saddle', x: 1 } }))).toBeNull();
    expect(parseExpeditionInput(input({ villageId: 5 }))).toBeNull();
    expect(parseExpeditionInput({ ...(input() as object), extra: 1 })).toBeNull();
    expect(parseExpeditionInput(null)).toBeNull();
  });

  it('nastavení hlídky: platné jen s poli tvaru, null smaže, neplatné a pole navíc ne', () => {
    const dir = { blocked: true, feeCoins: 3, ownPass: false };
    const open = { blocked: false, feeCoins: 0, ownPass: true };
    const command = (settings: unknown): unknown =>
      parseExpeditionInput(input({ command: { kind: 'patrol', settings } }))?.command ?? null;
    expect(command({ inward: { ...dir, x: 1 }, outward: open, y: 2 })).toEqual({
      kind: 'patrol',
      settings: { inward: dir, outward: open },
    });
    expect(command(null)).toEqual({ kind: 'patrol', settings: null });
    expect(command({ inward: { ...dir, feeCoins: -1 }, outward: open })).toBeNull();
    expect(command({ inward: { ...dir, feeCoins: 1.5 }, outward: open })).toBeNull();
    expect(command({ inward: dir })).toBeNull();
    expect(parseExpeditionInput(input({ command: { kind: 'patrol' } }))).toBeNull();
    expect(
      parseExpeditionInput(input({ command: { kind: 'patrol', settings: null, x: 1 } })),
    ).toBeNull();
  });

  it('Útok na ves a Pobít / Odvést / Nechat (plán 2026-12-06-groups – Úloha B4b)', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    expect(command({ kind: 'attack', target: { villageId: 'v-2' }, force: false })).toEqual({
      kind: 'attack',
      target: { villageId: 'v-2' },
      force: false,
    });
    // vesničan v boji nájezdu (řízení mužů v nájezdu, groups.md – bod 7)
    expect(
      command({ kind: 'attack', target: { villageId: 'v-2', personId: 7 }, force: false }),
    ).toEqual({
      kind: 'attack',
      target: { villageId: 'v-2', personId: 7 },
      force: false,
    });
    // Pobít / Odvést / Nechat zrušeno (groups.md, řádek 39 – Úloha 6 plánu 2026-12-08-captives-forest-herds)
    expect(command({ kind: 'surrender', order: 'kill' })).toBeUndefined();
    for (const bad of [
      { kind: 'attack', target: { villageId: '' }, force: true },
      { kind: 'attack', target: { villageId: 5 }, force: true },
      { kind: 'attack', target: { villageId: 'v', partyId: 0 }, force: true },
      { kind: 'attack', target: { villageId: 'v', personId: -1 }, force: true },
      { kind: 'attack', target: { villageId: 'v', personId: 1.5 }, force: true },
      { kind: 'attack', target: { villageId: 'v', personId: 1, x: 1 }, force: true },
      { kind: 'attack', target: { captive: { villageId: 'v', personId: -1 } }, force: true },
      { kind: 'attack', target: { captive: { villageId: '', personId: 1 } }, force: true },
      { kind: 'attack', target: { captive: { villageId: 'v', personId: 1 }, x: 1 }, force: true },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('Útok na karavanu kupců: klíč karavany (plán 2026-12-06-groups – Úloha B14); jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    const target = { caravanKey: 'caravan:501:3' };
    expect(command({ kind: 'attack', target, force: true })).toEqual({
      kind: 'attack',
      target,
      force: true,
    });
    for (const bad of [
      { kind: 'attack', target: { caravanKey: '' }, force: true },
      { kind: 'attack', target: { caravanKey: 3 }, force: true },
      { kind: 'attack', target: { caravanKey: 'x'.repeat(65) }, force: true },
      { kind: 'attack', target: { caravanKey: 'k', personId: 1 }, force: true },
      { kind: 'attack', target: { caravanKey: 'k', villageId: 'v' }, force: true },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('Útok na stavbu: ves a id obydlí (groups.md – 31–35); jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    const target = { villageId: 'v7', dwellingId: 4 };
    expect(command({ kind: 'attack', target, force: true })).toEqual({
      kind: 'attack',
      target,
      force: true,
    });
    for (const bad of [
      { kind: 'attack', target: { villageId: 'v7', dwellingId: -1 }, force: true },
      { kind: 'attack', target: { villageId: '', dwellingId: 4 }, force: true },
      { kind: 'attack', target: { villageId: 'v7', dwellingId: 4, bridgeId: 1 }, force: true },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('Útok na dřevěnou stavbu: úsek, brána, ohrada, modla a svatyně (plán 2026-12-10-wooden-fire); jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    for (const structure of [
      { structure: 'section', fortificationId: 4, segment: 3 },
      { structure: 'gate', fortificationId: 4, segment: 0 },
      { structure: 'pen', id: 2 },
      { structure: 'idol', id: 2 },
      { structure: 'shrine', id: 5 },
    ]) {
      const target = { villageId: 'v7', structure };
      expect(command({ kind: 'attack', target, force: false })).toEqual({
        kind: 'attack',
        target,
        force: false,
      });
    }
    for (const bad of [
      { villageId: 'v7', structure: { structure: 'section', fortificationId: 4 } },
      { villageId: 'v7', structure: { structure: 'section', fortificationId: -1, segment: 0 } },
      { villageId: 'v7', structure: { structure: 'gate', fortificationId: 4, segment: 1.5 } },
      { villageId: 'v7', structure: { structure: 'pen', id: 2, segment: 0 } },
      { villageId: 'v7', structure: { structure: 'idol', id: 2, segment: 0 } },
      { villageId: 'v7', structure: { structure: 'shrine', id: -1 } },
      { villageId: 'v7', structure: { structure: 'church', id: 2 } },
      { villageId: 'v7', structure: 'pen' },
      { villageId: '', structure: { structure: 'pen', id: 2 } },
      { villageId: 'v7', structure: { structure: 'pen', id: 2 }, dwellingId: 1 },
    ]) {
      expect(command({ kind: 'attack', target: bad, force: true })).toBeUndefined();
    }
  });

  it('Útok na most: ves a id mostu (bridges.md – Zničení ve válce); jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    const target = { villageId: 'v7', bridgeId: 12 };
    expect(command({ kind: 'attack', target, force: true })).toEqual({
      kind: 'attack',
      target,
      force: true,
    });
    for (const bad of [
      { kind: 'attack', target: { villageId: 'v7', bridgeId: -1 }, force: true },
      { kind: 'attack', target: { villageId: 'v7', bridgeId: 1.5 }, force: true },
      { kind: 'attack', target: { villageId: 'v7', bridgeId: '3' }, force: true },
      { kind: 'attack', target: { villageId: '', bridgeId: 3 }, force: true },
      { kind: 'attack', target: { villageId: 'x'.repeat(65), bridgeId: 3 }, force: true },
      { kind: 'attack', target: { villageId: 'v7', bridgeId: 3, personId: 1 }, force: true },
      { kind: 'attack', target: { bridgeId: 3 }, force: true },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('Útok na skupinu: cíl s id výpravy a skupiny (i člověk), force boolean; jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    const target = { journeyId: 'j2', partyId: 0 };
    expect(command({ kind: 'attack', target, force: true })).toEqual({
      kind: 'attack',
      target,
      force: true,
    });
    expect(command({ kind: 'attack', target: { ...target, personId: 7 }, force: false })).toEqual({
      kind: 'attack',
      target: { ...target, personId: 7 },
      force: false,
    });
    for (const bad of [
      { kind: 'attack', target },
      { kind: 'attack', target, force: 'yes' },
      { kind: 'attack', target: { ...target, partyId: -1 }, force: true },
      { kind: 'attack', target: { ...target, personId: 1.5 }, force: true },
      { kind: 'attack', target: { ...target, journeyId: '' }, force: true },
      { kind: 'attack', target: { ...target, x: 1 }, force: true },
      { kind: 'attack', target, force: true, x: 1 },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('vozy s jídlem (Úloha B2): carts – 1–50 celých nezáporných čísel bez duplicit; chybí – žádné', () => {
    expect(parseExpeditionInput(input({ carts: [4, 7] }))).toEqual({
      villageId: ID,
      people: [1, 2, 3],
      carts: [4, 7],
      command: { kind: 'order', order: { kind: 'go', pos: { x: 10, z: 20 } } },
    });
    expect(parseExpeditionInput(input())).not.toHaveProperty('carts');
    for (const carts of [
      [],
      [1, 1],
      [-1],
      [1.5],
      ['1'],
      null,
      Array.from({ length: 51 }, (_, i) => i),
    ]) {
      expect(parseExpeditionInput(input({ carts }))).toBeNull();
    }
  });

  it('kusy dobytka (Úloha 15 plánu 2026-12-08): animals a villageAnimals; jen kusy s prázdnými lidmi', () => {
    const order = { kind: 'order', order: { kind: 'go', pos: { x: 10, z: 20 } } };
    expect(
      parseExpeditionInput(input({ animals: [4, 7], villageAnimals: { sheep: 3, cow: 1 } })),
    ).toEqual({
      villageId: ID,
      people: [1, 2, 3],
      animals: [4, 7],
      villageAnimals: { sheep: 3, cow: 1 },
      command: order,
    });
    // bez lidí jen s kusy výpravy (pasáka najde server); prázdné kusy smí – lidé jdou bez nich
    expect(parseExpeditionInput(input({ people: [], animals: [4] }))).toEqual({
      villageId: ID,
      people: [],
      animals: [4],
      command: order,
    });
    expect(parseExpeditionInput(input({ animals: [] }))).toMatchObject({ animals: [] });
    expect(parseExpeditionInput(input({ people: [], animals: [] }))).toBeNull();
    for (const animals of [
      [1, 1],
      [-1],
      [1.5],
      ['1'],
      null,
      Array.from({ length: 2001 }, (_, i) => i),
    ]) {
      expect(parseExpeditionInput(input({ animals }))).toBeNull();
    }
    for (const villageAnimals of [
      { horse: 1 },
      { sheep: -1 },
      { sheep: 1.5 },
      { sheep: 2001 },
      [],
      null,
    ]) {
      expect(parseExpeditionInput(input({ villageAnimals }))).toBeNull();
    }
    expect(parseExpeditionInput(input({ people: [], villageAnimals: { sheep: 1 } }))).toBeNull();
  });

  it('zajatci (Úloha 6 plánu 2026-12-08-captives-forest-herds): rozkaz s prázdnými lidmi, Útok na zajatce', () => {
    const ref = { villageId: 'v-2', personId: 3 };
    expect(parseExpeditionInput(input({ people: [], captives: [ref] }))).toEqual({
      villageId: ID,
      people: [],
      captives: [ref],
      command: { kind: 'order', order: { kind: 'go', pos: { x: 10, z: 20 } } },
    });
    for (const captives of [
      [],
      [ref, ref],
      [{ ...ref, x: 1 }],
      [{ villageId: 'v', personId: -2 }],
      'v',
    ]) {
      expect(parseExpeditionInput(input({ people: [], captives }))).toBeNull();
    }
    // bez zajatců prázdný výběr neprojde
    expect(parseExpeditionInput(input({ people: [] }))).toBeNull();
    const attack = { kind: 'attack', target: { captive: ref }, force: true };
    expect(parseExpeditionInput(input({ command: attack }))?.command).toEqual(attack);
  });

  it('Vejít do domu a Vyjít (groups.md, řádky 41–45): ves a id obydlí; jinak null', () => {
    const ref = { villageId: 'v-2', personId: 3 };
    const enter = { kind: 'enter', target: { villageId: 'v-1', dwellingId: 4 } };
    expect(parseExpeditionInput(input({ people: [], captives: [ref], command: enter }))).toEqual({
      villageId: ID,
      people: [],
      captives: [ref],
      command: enter,
    });
    const exit = { kind: 'exit' };
    expect(parseExpeditionInput(input({ people: [], captives: [ref], command: exit }))).toEqual({
      villageId: ID,
      people: [],
      captives: [ref],
      command: exit,
    });
    for (const command of [
      { kind: 'enter', target: { villageId: 'v-1' } },
      { kind: 'enter', target: { villageId: '', dwellingId: 4 } },
      { kind: 'enter', target: { villageId: 'v-1', dwellingId: -1 } },
      { kind: 'enter', target: { villageId: 'v-1', dwellingId: 4, x: 1 } },
      { kind: 'enter', target: { villageId: 'v-1', dwellingId: 4 }, x: 1 },
      { kind: 'exit', x: 1 },
    ]) {
      expect(parseExpeditionInput(input({ command }))).toBeNull();
    }
  });
  it('Vejít do hustého lesa (Úloha 11 plánu 2026-12-08-captives-forest-herds): mapa a místo; jinak null', () => {
    const enter = {
      kind: 'enter',
      target: { kind: 'forest', cell: { x: 2, y: -1 }, pos: { x: -40.5, z: 12 } },
    };
    expect(parseExpeditionInput(input({ command: enter }))?.command).toEqual(enter);
    for (const target of [
      { kind: 'forest', cell: { x: 2, y: -1 } },
      { kind: 'forest', cell: { x: 2.5, y: -1 }, pos: { x: 0, z: 0 } },
      { kind: 'forest', cell: { x: 2, y: -1 }, pos: { x: Number.NaN, z: 0 } },
      { kind: 'forest', cell: { x: 2, y: -1 }, pos: { x: 0, z: 0, y: 1 } },
      { kind: 'forest', cell: { x: 2, y: -1, z: 0 }, pos: { x: 0, z: 0 } },
      { kind: 'forest', cell: { x: 2, y: -1 }, pos: { x: 0, z: 0 }, villageId: 'v-1' },
      { kind: 'lake', cell: { x: 2, y: -1 }, pos: { x: 0, z: 0 } },
    ]) {
      expect(parseExpeditionInput(input({ command: { kind: 'enter', target } }))).toBeNull();
    }
  });

  it('Útok na kostel (plán Dobývání budov – Úloha 3): ves, kostel a burn; jinak null', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    for (const target of [
      { villageId: 'v7', churchId: 2 },
      { villageId: 'v7', churchId: 2, burn: true },
    ]) {
      expect(command({ kind: 'attack', target, force: false })).toEqual({
        kind: 'attack',
        target,
        force: false,
      });
    }
    for (const target of [
      { villageId: 'v7', churchId: 2, way: 'roof' },
      { villageId: 'v7', churchId: 2, burn: false },
      { villageId: 'v7', churchId: 2, burn: 'yes' },
      { villageId: 'v7', churchId: -1 },
      { villageId: 'v7', churchId: 1.5, burn: true },
      { villageId: '', churchId: 2 },
      { villageId: 'v7', churchId: 2, burn: true, dwellingId: 1 },
    ]) {
      expect(command({ kind: 'attack', target, force: true })).toBeUndefined();
    }
  });

  it('set-fire jen s vsí a budovou (obydlí nebo kostel), nic navíc', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    for (const building of [
      { kind: 'church', churchId: 1 },
      { kind: 'dwelling', dwellingId: 5 },
    ]) {
      const c = { kind: 'set-fire', villageId: 'v', building };
      expect(command(c)).toEqual(c);
    }
    for (const bad of [
      { kind: 'set-fire', villageId: 'v' },
      { kind: 'set-fire', building: { kind: 'church', churchId: 1 } },
      { kind: 'set-fire', villageId: 'v', building: { kind: 'church', churchId: -1 } },
      { kind: 'set-fire', villageId: 'v', building: { kind: 'dwelling', dwellingId: 1, x: 1 } },
      { kind: 'set-fire', villageId: 'v', building: { kind: 'field', id: 1 } },
      { kind: 'set-fire', villageId: 'v', building: { kind: 'church', churchId: 1 }, burn: 1 },
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  // Zapálit z panelu cizí budovy – vybraná je budova, muže vybere krok výpravy (people prázdné)
  it('set-fire projde i bez lidí; jiný příkaz bez lidí ne', () => {
    const fire = {
      kind: 'set-fire',
      villageId: 'v',
      building: { kind: 'dwelling', dwellingId: 5 },
    };
    expect(parseExpeditionInput(input({ people: [], command: fire }))).toEqual({
      villageId: ID,
      people: [],
      command: fire,
    });
    expect(parseExpeditionInput(input({ people: [] }))).toBeNull();
  });

  it('Útok na dům s burn projde, s way či jiným burn než true ne', () => {
    const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;
    const target = { villageId: 'v7', dwellingId: 4, burn: true };
    expect(command({ kind: 'attack', target, force: true })).toEqual({
      kind: 'attack',
      target,
      force: true,
    });
    for (const bad of [
      { ...target, burn: 1 },
      { ...target, way: 'roof' },
    ]) {
      expect(command({ kind: 'attack', target: bad, force: true })).toBeUndefined();
    }
  });

  it('Vejít do kostela (Úloha 11 plánu 2026-12-10-church-attack): ves a kostel; jinak null', () => {
    const enter = { kind: 'enter', target: { kind: 'church', villageId: 'v-1', churchId: 3 } };
    expect(parseExpeditionInput(input({ command: enter }))?.command).toEqual(enter);
    for (const target of [
      { kind: 'church', villageId: 'v-1' },
      { kind: 'church', villageId: '', churchId: 3 },
      { kind: 'church', villageId: 'v-1', churchId: -3 },
      { kind: 'church', villageId: 'v-1', churchId: 3, pos: { x: 0, z: 0 } },
      { kind: 'church', villageId: 'x'.repeat(65), churchId: 3 },
    ]) {
      expect(parseExpeditionInput(input({ command: { kind: 'enter', target } }))).toBeNull();
    }
  });
});

describe('Obchod skupiny (plán 2026-12-11-group-trade – Úloha 7)', () => {
  const trade = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    kind: 'trade',
    hostId: 'v-2',
    give: { meat: 10 },
    wants: { grain: 120 },
    maxCoins: 5,
    ...over,
  });
  const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;

  it('platný příkaz projde beze změny', () => {
    expect(command(trade())).toEqual(trade());
    expect(command(trade({ give: {}, maxCoins: 0 }))).toEqual(trade({ give: {}, maxCoins: 0 }));
  });

  it('cizí zboží, necelé kusy, záporná a nekonečná čísla, nic navíc, chybějící hostId – null', () => {
    for (const bad of [
      trade({ give: { sword: 1 } }),
      trade({ wants: { grain: -1 } }),
      trade({ wants: { grain: Infinity } }),
      trade({ wants: { grain: 'x' } }),
      trade({ give: {}, wants: {} }),
      trade({ give: { grain: 5 }, wants: { grain: 5 } }),
      trade({ maxCoins: -1 }),
      trade({ maxCoins: null }),
      trade({ extra: 1 }),
      trade({ hostId: undefined }),
      trade({ hostId: '' }),
      trade({ hostId: 'x'.repeat(65) }),
      trade({ give: [] }),
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });

  it('náhled ceny: ves, lidé a hostitel, nic navíc', () => {
    const quote = { villageId: ID, people: [1, 2], hostId: 'v-2' };
    expect(parseTradeQuoteInput(quote)).toEqual(quote);
    for (const bad of [
      { ...quote, people: [] },
      { ...quote, people: [1, 1] },
      { ...quote, hostId: '' },
      { ...quote, extra: 1 },
      { villageId: ID, people: [1] },
      null,
    ]) {
      expect(parseTradeQuoteInput(bad)).toBeNull();
    }
  });
});

describe('Odvézt (plán Dobývání budov – Úloha 11)', () => {
  const take = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    kind: 'take-goods',
    villageId: 'v-2',
    wants: { coins: 3 },
    raw: { clayKg: 4 },
    ...over,
  });
  const command = (c: unknown): unknown => parseExpeditionInput(input({ command: c }))?.command;

  it('platný příkaz projde beze změny, raw smí chybět', () => {
    expect(command(take())).toEqual(take());
    const noRaw = take();
    delete noRaw.raw;
    expect(command(noRaw)).toEqual(noRaw);
    expect(command(take({ wants: {}, raw: { timber: 2 } }))).toEqual(
      take({ wants: {}, raw: { timber: 2 } }),
    );
  });

  it('cizí klíč, záporné a necelé číslo, nic k odvozu, nic navíc, špatná ves – null', () => {
    for (const bad of [
      take({ wants: { coins: -1 } }),
      take({ wants: { sword: 1 } }),
      take({ wants: {}, raw: { mud: 1 } }),
      take({ wants: {}, raw: { timber: 1.5 } }),
      take({ wants: { coins: Infinity } }),
      take({ wants: {}, raw: {} }),
      take({ extra: 1 }),
      take({ villageId: '' }),
      take({ villageId: undefined }),
      take({ raw: [] }),
    ]) {
      expect(parseExpeditionInput(input({ command: bad }))).toBeNull();
    }
  });
});
