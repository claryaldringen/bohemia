import type { Person, VillageState } from '../village/types';
import {
  outboundLegPlan,
  returnLegPlan,
  type TravelLegPlan,
  type TravelParty,
} from '../world/travel-legs';

// Lidé na robotě, ve službě a na ochraně v registru cest (travel.md – Pravidla 4 Scéna; plán
// 2026-12-05-travel-tempo – Úloha 6): noha tam při odeslání, zpět se známým dnem návratu (robota,
// služba hned, ochrana a stráž až při propuštění – `guardsLegPlan`). Klíč `<refId>:<ves>:there`,
// zpět `<refId>:<ves>:back:<den návratu>` – robota vrací lidi ve dvou dnech (zbytek dní prvním)
// a ochranu téže dohody smí pán poslat znovu.

/** Posádka lidí – kolik jich jde a koní, na kterých jedou (`PersonAway.horseId`). */
export function peopleParty(people: readonly Pick<Person, 'away'>[]): TravelParty {
  return {
    people: people.length,
    carts: 0,
    cattle: 0,
    horses: people.filter((p) => p.away?.horseId !== undefined).length,
  };
}

/**
 * Nohy lidí vsi `homeVillageId` odeslaných s `refId` (ve stavu vsi `state` s `away`): tam od začátku
 * dne `departDay` po úsecích `stages` (`routeStages` – od domova k cíli), zpět po skupinách podle dne
 * návratu (`away.untilDay`; pozpátku) – bez dne návratu (ochrana) jen tam. Nikdo – nic.
 */
export function peopleLegPlans(
  state: Pick<VillageState, 'people'>,
  input: { refId: string; homeVillageId: string; departDay: number; stages: readonly number[] },
): TravelLegPlan[] {
  const people = state.people.filter((p) => p.away?.refId === input.refId);
  if (people.length === 0) return [];
  const base = `${input.refId}:${input.homeVillageId}`;
  const plans = [
    outboundLegPlan({
      key: `${base}:there`,
      kind: 'people',
      departDay: input.departDay,
      leg: { stages: [...input.stages] },
      party: peopleParty(people),
    }),
  ];
  const byDay = new Map<number, Person[]>();
  for (const p of people) {
    const day = p.away!.untilDay;
    if (day !== undefined) byDay.set(day, [...(byDay.get(day) ?? []), p]);
  }
  for (const [homeDay, group] of [...byDay].sort((a, b) => a[0] - b[0])) {
    plans.push(returnPlan(base, homeDay, input.stages, peopleParty(group)));
  }
  return plans;
}

/**
 * Noha zpět stráže z ochrany `refId` (`sendGuardsHome`): `people` mužů vsi `homeVillageId` doma na
 * začátku dne `homeDay`, úseky `stages` od domova k chráněné vsi (zpět pozpátku).
 */
export function guardsLegPlan(input: {
  refId: string;
  homeVillageId: string;
  homeDay: number;
  stages: readonly number[];
  people: number;
}): TravelLegPlan {
  return returnPlan(`${input.refId}:${input.homeVillageId}`, input.homeDay, input.stages, {
    people: input.people,
    carts: 0,
    cattle: 0,
    horses: 0,
  });
}

function returnPlan(
  base: string,
  homeDay: number,
  stages: readonly number[],
  party: TravelParty,
): TravelLegPlan {
  return returnLegPlan({
    key: `${base}:back:${homeDay}`,
    kind: 'people',
    homeDay,
    leg: { stages: [...stages].reverse() },
    party,
  });
}
