import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { advanceVillage } from '../simulate';
import { GUEST_ID, pairOf, pairSource } from './co-village-fixtures';
import { cattlePlagueDay, keptCattlePens } from '../../disasters/cattle-plague';
import { fireDay } from '../../disasters/fire';
import { tornadoDay } from '../../disasters/tornado';
import { hailDay } from '../../disasters/hail';
import { emptyRoads } from '../../paths/roads-form';
import { settleVillageRoads } from '../../paths/village';
import { mapPart, withMapPart } from '../map-share';
import type { Landscape } from '../../../landscape';
import type { Dwelling, Pen, VillageState } from '../../types';

/** Obydlí druhé vsi hned vedle prvního obydlí hostu (v dosahu smrště i ohně). */
function guestHouseNextToHost(host: VillageState): Dwelling {
  const home = host.dwellings.find((d) => d.villageId === undefined)!;
  const house: Dwelling = {
    ...structuredClone(home),
    id: host.nextId++,
    villageId: GUEST_ID,
    position: { x: home.position.x + 4, z: home.position.z, rotation: 0 },
  };
  host.dwellings.push(house);
  return house;
}

describe('kroky mapy jen u hosta – advanceVillage(…, { mapRole })', () => {
  it('druhá ves kroky mapy přeskočí – zvěř 1. 5. se nezmění', () => {
    const { guest } = pairOf();
    const may = dayIndexOf({ year: dateOfDayIndex(guest.lastDay).year + 1, month: 5, day: 2 });
    // zbytek jámy, který by krok mapy (`updateRuins`) po čase zarostl a smazal
    guest.ruins = [
      { id: guest.nextId++, x: 0, z: 0, day: guest.lastDay - 1 },
    ] as unknown as typeof guest.ruins;
    const ruinsBefore = structuredClone(guest.ruins);
    const next = advanceVillage(guest, may, null, null, [], { mapRole: 'guest' });
    expect(next.wildlife?.deer).toEqual(guest.wildlife?.deer);
    expect(next.ruins).toEqual(ruinsBefore);
  });

  it('host s mapRole host je táž ves jako bez volby', () => {
    const { host } = pairOf();
    const a = advanceVillage(host, host.lastDay + 40, null);
    const b = advanceVillage(host, host.lastDay + 40, null, null, [], { mapRole: 'host' });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('mapRole guest u vsi bez druhé vsi vyhodí', () => {
    const s = pairSource();
    expect(() => advanceVillage(s, s.lastDay + 1, null, null, [], { mapRole: 'guest' })).toThrow(
      RangeError,
    );
  });

  it('mapRole guest u hostu (mapShare.host) vyhodí', () => {
    const { host } = pairOf();
    expect(() =>
      advanceVillage(host, host.lastDay + 1, null, null, [], { mapRole: 'guest' }),
    ).toThrow(RangeError);
  });
});

describe('pohromy kraje u hosta zasáhnou jen věci a stáda hostu', () => {
  it('požár vynucený na obydlí druhé vsi hostu nic nezapálí', () => {
    const { host } = pairOf();
    const house = guestHouseNextToHost(host);
    const day = host.lastDay + 1;
    ((host.disasters ??= {}).override ??= {}).fire = { [day]: house.id };
    const before = structuredClone(host.dwellings);
    expect(fireDay(host, day, null, null)).toEqual([]);
    expect(host.dwellings).toEqual(before);
  });

  it('požár u hostu nepřeskočí na obydlí druhé vsi', () => {
    const { host } = pairOf();
    const house = guestHouseNextToHost(host);
    const day = host.lastDay + 1;
    const own = host.dwellings.find((d) => d.villageId === undefined)!;
    ((host.disasters ??= {}).override ??= {}).fire = { [day]: own.id };
    const events = fireDay(host, day, null, null);
    expect(events).toHaveLength(1);
    expect(host.dwellings.find((d) => d.id === house.id)?.condition).toBe(house.condition);
  });

  it('smršť přes střed vsi hostu poškodí jen obydlí hostu', () => {
    const { host } = pairOf();
    const house = guestHouseNextToHost(host);
    const day = host.lastDay + 1;
    ((host.disasters ??= {}).override ??= {}).tornado = {
      [day]: { strength: 'F4', angle: 0, offsetM: 0 },
    };
    const events = tornadoDay(host, day, null, null);
    const hit = events.find((e) => e.kind === 'tornado');
    expect(hit?.kind === 'tornado' && hit.dwellingIds.includes(house.id)).toBe(false);
    expect(host.dwellings.find((d) => d.id === house.id)).toEqual(house);
  });

  it('dobytčí mor u hostu nenakazí ani nedrží na seně ohradu druhé vsi', () => {
    const { host } = pairOf();
    const day = host.lastDay + 1;
    const pen = (id: number, villageId?: string): Pen => ({
      id,
      species: 'cattle',
      cell: { x: id, y: 20 },
      x: id * 15,
      z: 300,
      builtDay: day - 1000,
      ...(villageId ? { villageId } : {}),
    });
    host.pens = [pen(host.nextId++), pen(host.nextId++, GUEST_ID)];
    const [own, foreign] = host.pens;
    host.livestock = { ...host.livestock!, herds: { ...host.livestock!.herds, cow: 6 } };
    (((host.disasters ??= {}).override ??= {}).cattlePlague ??= {})[day] = true;
    cattlePlagueDay(host, day);
    expect(Object.keys(host.cattlePlague!.infectDay)).toContain(String(own!.id));
    expect(Object.keys(host.cattlePlague!.infectDay)).not.toContain(String(foreign!.id));
    expect(keptCattlePens(host, day)).not.toContain(foreign!.id);
  });
});

describe('kroupy a požár u hosta', () => {
  it('kroupy přes střed vsi hostu potlučou jen jeho střechy', () => {
    const { host } = pairOf();
    const house = guestHouseNextToHost(host);
    const day = host.lastDay + 1;
    ((host.disasters ??= {}).override ??= {}).hail = { [day]: { angle: 0, offsetM: 0 } };
    const event = hailDay(host, day, null);
    expect(event?.kind === 'hail' && event.dwellingIds.length > 0).toBe(true);
    expect(event?.kind === 'hail' && event.dwellingIds.includes(house.id)).toBe(false);
    expect(host.dwellings.find((d) => d.id === house.id)).toEqual(house);
  });

  it('zapálení obydlí druhé vsi (arson) host nezapálí ani jako druhé v řadě', () => {
    const { host } = pairOf();
    const house = guestHouseNextToHost(host);
    const day = host.lastDay + 1;
    const own = host.dwellings.find((d) => d.villageId === undefined)!;
    (host.disasters ??= {}).arson = { day, dwellingIds: [own.id, house.id] };
    fireDay(host, day, null, null);
    expect(host.dwellings.find((d) => d.id === house.id)).toEqual(house);
  });
});

describe('sčet provozu cest u dvou vsí na jedné mapě', () => {
  it('každá ves sčítá svůj provoz za celý interval, i když mapu sčítá druhá ves první', () => {
    const pair = pairOf();
    let host = pair.host;
    let guest = pair.guest;
    const start = host.lastDay + 1;
    host.roads = emptyRoads(start);
    guest.roads = emptyRoads(start);
    // společná mapa: sdílený `settledDay` a síť cest; provoz je vlastní (`roads.visits`)
    guest = withMapPart(guest, mapPart(host));
    const landscape = null as unknown as Landscape;
    const visits = (v: VillageState): number =>
      Object.fromEntries(v.roads!.visits!.byKey)['dwelling:1'] ?? 0;
    // každá ves má své trasy (`routes` je vlastní) – provoz 2 a 3 cesty za den
    host.routes = { visits: [['dwelling:1', 2]] } as unknown as typeof host.routes;
    guest.routes = { visits: [['dwelling:1', 3]] } as unknown as typeof guest.routes;
    const settle = (v: VillageState, day: number): void => settleVillageRoads(v, day, landscape);
    // 1. v měsíci: host sčítá první a předá mapu, pak sčítá druhá ves
    settle(host, start + 30);
    guest = withMapPart(guest, mapPart(host));
    settle(guest, start + 30);
    host = withMapPart(host, mapPart(guest));
    expect(visits(host)).toBe(60);
    expect(visits(guest)).toBe(90);
    // druhá ves sčítá o 15 dní později sama (přepočet tras), host až za měsíc
    settle(guest, start + 45);
    host = withMapPart(host, mapPart(guest));
    settle(host, start + 60);
    expect(visits(guest)).toBe(135);
    expect(visits(host)).toBe(120);
  });

  it('jediná ves visitsDay nemá', () => {
    const state = pairSource();
    state.roads = emptyRoads(state.lastDay + 1);
    settleVillageRoads(state, state.lastDay + 31, null as unknown as Landscape);
    expect(state.roads.visitsDay).toBeUndefined();
  });
});
