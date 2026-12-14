import { describe, expect, it, vi } from 'vitest';
import { generateLandscape } from '../../domain/landscape';
import { mapPart, type VillageState } from '../../domain/village';
import { carveCoVillage } from '../../domain/village/people/co-village';
import {
  carvablePerson,
  pairSource,
} from '../../domain/village/core/__tests__/co-village-fixtures';
import { saveVillage } from '../save-village';
import { updateVillage, type VillageChange } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

// Dopočet a zápis dvojice vsí na jedné mapě (village-core.md – Dopočet ve dvojici – aplikace).

const landscape = generateLandscape(1);
const HOST = 'village-1';
const GUEST = 'village-2';
const keep = (state: VillageState): VillageChange => ({ ok: true, state });

/** Nové staveniště (jako akce hráče ve vsi): id z čítače mapy, značku dostane až od aplikace. */
function startSite(state: VillageState): VillageChange {
  const next = structuredClone(state);
  next.constructions.push({
    id: next.nextId++,
    kind: 'dwelling',
    startedDay: next.lastDay,
    cost: 1,
    done: 0,
    dwellingType: 'zemnice',
    position: null,
    dwellingId: null,
    fieldId: null,
  });
  return { ok: true, state: next };
}

async function setup(): Promise<{ villages: InMemoryVillages; today: number }> {
  const source = pairSource();
  const pair = carveCoVillage(source, {
    hostVillageId: HOST,
    guestVillageId: GUEST,
    personId: carvablePerson(source),
    seed: 777,
  });
  const villages = new InMemoryVillages();
  const host = await villages.add('settlement-1', 'Host', pair.host);
  const guest = await villages.add('settlement-2', 'Host – druhá', pair.guest);
  expect([host.id, guest.id]).toEqual([HOST, GUEST]);
  villages.pairOnMap(HOST, GUEST);
  return { villages, today: pair.host.lastDay + 3 };
}

describe('updateVillage – dvojice na mapě', () => {
  it('dopočet jedné vsi dvojice dopočte a uloží obě', async () => {
    const { villages, today } = await setup();
    const result = await updateVillage(villages, GUEST, today, landscape, keep);
    expect(result.ok).toBe(true);
    const map = (await villages.findMap(GUEST))!;
    expect(map.host.state.lastDay).toBe(today);
    expect(map.guest.state.lastDay).toBe(today);
    // pořadí klíčů se může lišit (withMapPart dosazuje klíče v pořadí druhé vsi) – srovnává se obsah
    expect(mapPart(map.guest.state)).toEqual(mapPart(map.host.state));
  }, 60_000);

  it('akce hráče ve druhé vsi se zapíše do obou', async () => {
    const { villages, today } = await setup();
    const result = await updateVillage(villages, GUEST, today, landscape, startSite);
    expect(result.ok).toBe(true);
    const map = (await villages.findMap(GUEST))!;
    const site = map.host.state.constructions.at(-1)!;
    expect(site.villageId).toBe(GUEST);
    expect(map.guest.state.constructions.at(-1)).toEqual(site);
  }, 60_000);

  it('akce hráče v hostu se zapíše do obou a zůstane bez značky', async () => {
    const { villages, today } = await setup();
    await updateVillage(villages, HOST, today, landscape, startSite);
    const map = (await villages.findMap(HOST))!;
    const site = map.guest.state.constructions.at(-1)!;
    expect(site.villageId).toBeUndefined();
    expect(map.host.state.constructions.at(-1)).toEqual(site);
  }, 60_000);

  it('den dvojice je dřívější z dnů obou pánů', async () => {
    const { villages, today } = await setup();
    const start = (await villages.findMap(HOST))!.host.state.lastDay;
    villages.ownerTodayOf = async () => start + 1;
    await updateVillage(villages, HOST, today, landscape, keep);
    const map = (await villages.findMap(HOST))!;
    expect(map.host.state.lastDay).toBe(start + 1);
    expect(map.guest.state.lastDay).toBe(start + 1);
  }, 60_000);

  it('saveVillage ves bez druhé vsi uloží přes save, ves dvojice přes saveMap', async () => {
    const { villages } = await setup();
    const save = vi.spyOn(villages, 'save');
    const saveMap = vi.spyOn(villages, 'saveMap');
    const alone = await villages.add('settlement-3', 'Sama', {
      ...pairSource(),
    });
    expect(await saveVillage(villages, alone, alone.state)).not.toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
    expect(saveMap).not.toHaveBeenCalled();
    const guest = (await villages.find(GUEST))!;
    const saved = await saveVillage(villages, guest, guest.state);
    expect(saved?.id).toBe(GUEST);
    expect(saveMap).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
  }, 60_000);

  it('konflikt verze druhé vsi vede k novému pokusu', async () => {
    const { villages, today } = await setup();
    let bumped = false;
    villages.beforeSave = (): void => {
      if (bumped) return;
      bumped = true;
      const guest = villages.records.get(GUEST)!;
      villages.records.set(GUEST, { ...guest, version: guest.version + 1 });
    };
    const result = await updateVillage(villages, HOST, today, landscape, keep);
    expect(result.ok).toBe(true);
    const map = (await villages.findMap(HOST))!;
    expect(map.host.state.lastDay).toBe(today);
    expect(map.guest.state.lastDay).toBe(today);
  }, 60_000);
});
