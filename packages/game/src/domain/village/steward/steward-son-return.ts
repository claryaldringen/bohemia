// Syn, který nemá kam odejít, se vrátí domů (CR 2026-12-15, r2-steward-tasks nález 1). Simulace
// pošle syna s dílem vsi do odchozí schránky (`stewardDeparture`), ves na nové mapě ale založí až
// use-case (`settleStewardDepartures`) – a nemusí: všech 8 směrů má vlastní ves, cizí mapu, nebo jen
// řeku. Po `STEWARD.departureAttempts` nezdařených pokusech se osadníci se vším, co nesli, vrátí do
// mateřské vsi – nikdo ani nic se neztratí (Martin 25. 11. 2026: „ztrátu bez důvodu nenabízet“).

import { addCart } from '../crafts/carts';
import { herdIn } from '../fortification/state/refugees';
import { ensureLivestock } from '../livestock/livestock';
import { addLeavingFood } from '../people/appoint-lord';
import { dwellingStands } from '../people/household-move';
import { hostDwellingId } from '../people/lodge';
import { STEWARD } from '../rules/rules-steward';
import { newcomerHome } from '../trade/people-trade';
import type { HerdSpecies, Person, StewardDeparture, VillageState } from '../types';

/** Záznam schránky, jehož osadníci nikam nedošli – pokusy vyčerpané, ves nevznikla. */
function stranded(d: StewardDeparture): boolean {
  return (
    d.villageId === undefined &&
    d.settlers !== undefined &&
    (d.attempts ?? 0) >= STEWARD.departureAttempts
  );
}

/**
 * Osadníci záznamů, pro které po `STEWARD.departureAttempts` pokusech ves nevznikla, se vrátí domů
 * (vstupní stav nemění; nic k vrácení – týž objekt): lidé s původními id (nikdo jiný je nedostal –
 * `nextId` jen roste) do svého domu, stojí-li, jinak do `newcomerHome`; z odešlých (`emigrants`)
 * a rodokmenu zmizí. Jídlo a osivo do zásob, stáda a mláďata, vůz s voly, kůň syna. Záznam ze
 * schránky zmizí, plán vsi se přepočítá (`replan`); kronika `son-returned` v den `day`.
 */
export function returnStrandedStewardDepartures(state: VillageState, day: number): VillageState {
  const departures = state.steward?.departures;
  if (!state.steward || !departures?.some(stranded)) return state;
  const next: VillageState = {
    ...state,
    people: [...state.people],
    chronicle: [...state.chronicle],
    steward: { ...state.steward, departures: departures.filter((d) => !stranded(d)), replan: true },
  };
  if (state.livestock) next.livestock = structuredClone(state.livestock);
  if (state.carts) next.carts = [...state.carts];
  for (const record of departures.filter(stranded)) returnSettlers(next, day, record);
  return next;
}

/** Osadníci záznamu `record` zpět ve vsi (mutuje `state` – kopii z `returnStrandedStewardDepartures`). */
function returnSettlers(state: VillageState, day: number, record: StewardDeparture): void {
  const settlers = record.settlers!;
  const here = new Set(state.people.map((p) => p.id));
  const people: Person[] = settlers.people
    .filter((p) => !here.has(p.id))
    .map((p) => structuredClone(p));
  const fallback = newcomerHome(state, true) ?? hostDwellingId(state);
  for (const p of people) {
    if (!dwellingStands(state, p.dwellingId) && fallback !== undefined) p.dwellingId = fallback;
  }
  state.people.push(...people);
  const back = new Set(people.map((p) => p.id));
  if (state.emigrants) state.emigrants = state.emigrants.filter((e) => !back.has(e.id));
  if (state.ancestors) state.ancestors = state.ancestors.filter((a) => !back.has(a.id));
  addLeavingFood(state, settlers.food);
  if (settlers.seedKg !== undefined) state.storesKg += settlers.seedKg;
  herdIn(state, settlers.herds);
  const young = ensureLivestock(state).young;
  for (const [species, n] of Object.entries(settlers.young) as [HerdSpecies, number][]) {
    young[species] += Math.max(0, n);
  }
  if (settlers.cart) addCart(state, settlers.cart.kind, settlers.cart.builtDay);
  if (settlers.oxen && settlers.oxen.length > 0) {
    state.looseOxen = [...(state.looseOxen ?? []), ...settlers.oxen.map((ox) => ({ ...ox }))];
  }
  if (settlers.horse) state.looseHorses = [...(state.looseHorses ?? []), { ...settlers.horse }];
  const son = settlers.people.find((p) => p.id === record.sonId);
  state.chronicle.push({
    day,
    kind: 'son-returned',
    ...(son?.name === undefined ? {} : { name: son.name }),
    people: people.length,
  });
}
