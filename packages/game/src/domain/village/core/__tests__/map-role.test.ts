import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { advanceVillage } from '../simulate';
import { GUEST_ID, pairOf, pairSource } from './co-village-fixtures';
import { cattlePlagueDay, keptCattlePens } from '../../disasters/cattle-plague';
import { fireDay } from '../../disasters/fire';
import { tornadoDay } from '../../disasters/tornado';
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
    const next = advanceVillage(guest, may, null, null, [], { mapRole: 'guest' });
    expect(next.wildlife?.deer).toEqual(guest.wildlife?.deer);
    expect(next.ruins).toEqual(guest.ruins);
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
