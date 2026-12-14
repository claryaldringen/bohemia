import { describe, expect, it } from 'vitest';
import {
  dayIndexOf,
  foundVillage,
  generateLandscape,
  type Dwelling,
  type VillageState,
} from '@bohemia/game';
import { buildVillageView } from '../village-view';
import { selectionDetails } from '../selection-details';

// Ves na sdílené mapě (village-core.md – Dvě vsi na jedné mapě): pohled zná obydlí druhé vsi.

const DAY = dayIndexOf({ year: 600, month: 5, day: 1 });
const HOST_ID = 'ves-host';
const GUEST_ID = 'ves-host-2';

/** Dvojice: host s vlastním obydlím a obydlím druhé vsi (značka `GUEST_ID`), host i druhá ves. */
function pair(): { host: VillageState; guest: VillageState; guestDwellingId: number } {
  const host = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
  const guestDwelling: Dwelling = {
    id: 900,
    type: 'zemnice',
    builtDay: DAY,
    condition: 1,
    position: { x: 40, z: 0, rotation: 0 },
    villageId: GUEST_ID,
  };
  host.dwellings.push(
    {
      id: 901,
      type: 'zemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: -40, z: 0, rotation: 0 },
    },
    guestDwelling,
  );
  host.mapShare = { villageId: HOST_ID, host: true };
  const guest = structuredClone(host);
  guest.mapShare = { villageId: GUEST_ID, host: false };
  return { host, guest, guestDwellingId: guestDwelling.id };
}

const viewOf = (
  state: VillageState,
  id: string,
  partner?: string,
): ReturnType<typeof buildVillageView> =>
  buildVillageView(
    { id, settlementId: 's', name: 'Libice', state, version: 1 },
    generateLandscape(5),
    DAY,
    partner === undefined ? {} : { mapPartnerVillageId: partner },
  );

describe('pohled vsi na sdílené mapě', () => {
  it('pohled vsi dvojice zná obydlí druhé vsi', () => {
    const { guest, host, guestDwellingId } = pair();
    const hostDwellings = host.dwellings.filter((d) => d.villageId === undefined).map((d) => d.id);
    expect(viewOf(guest, GUEST_ID, HOST_ID).mapShare).toEqual({
      host: false,
      otherVillageId: HOST_ID,
      otherDwellingIds: hostDwellings,
    });
    expect(viewOf(host, HOST_ID, GUEST_ID).mapShare).toEqual({
      host: true,
      otherVillageId: GUEST_ID,
      otherDwellingIds: [guestDwellingId],
    });
  });

  it('pohled jediné vsi mapShare nemá', () => {
    const single = foundVillage({
      seed: 5,
      day: DAY,
      dwellingPosition: { x: 0, z: 0, rotation: 0 },
    });
    expect('mapShare' in viewOf(single, 'v')).toBe(false);
  });

  it('obydlí druhé vsi otevře panel cizí budovy bez akcí', () => {
    const { host, guestDwellingId } = pair();
    const view = viewOf(host, HOST_ID, GUEST_ID);
    const scene = view.scene;
    const own = view.scene.dwellings.find((d) => d.id === 901)!;
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: guestDwellingId })).toEqual({
      kind: 'neighbour-dwelling',
      id: guestDwellingId,
    });
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: own.id })?.kind).not.toBe(
      'neighbour-dwelling',
    );
  });
});
