import { sameCell } from '../village/people/world-grid';
import type { CampaignVillage } from './campaign-types';
import type { JourneyGroup, JourneyMember, JourneyState } from './journey-types';
import { sendGroup } from './movement';

// Lidé z víc vsí ve skupině (groups.md – bod 12b; plán 2026-12-06-groups – Úloha B9): ves člověka je
// `ref.villageId`, její místo `home` výpravy, nebo `homes` podle id vsi. Domů jde každý do své vsi,
// události (návrat, ztráty, jídlo) dostane jeho ves.

type Homes = Pick<JourneyState, 'home' | 'homes'>;

/** Místo vsi `villageId` výpravy – `home`, nebo další domovská ves; neznámá ves → `home`. */
export function homeOf(s: Homes, villageId: string): CampaignVillage {
  if (villageId === s.home.villageId) return s.home;
  return s.homes?.[villageId] ?? s.home;
}

/**
 * Domovská ves člověka výpravy (id vsi z `homes`, jinak `home`); zajatce ves věznitele – tam ho vede
 * „Domů“ a s jejími lidmi stojí v hloučku (plán 2026-12-08-captives-forest-herds – Rozhodnutí plánu
 * 2). Události o osobě zajatce patří jeho vsi (`captive.home`), ne sem.
 */
export function memberHomeId(s: Homes, m: Pick<JourneyMember, 'ref' | 'captive'>): string {
  return homeOf(s, m.captive?.captorVillageId ?? m.ref.villageId).villageId;
}

/**
 * Klíč člověka výpravy – ves a číslo: čísla lidí se mezi vsemi opakují a zajatec z cizí vsi může mít
 * číslo vlastního člověka (Úloha 4 plánu 2026-12-08-captives-forest-herds; návrh Clauda).
 */
export function memberKey(m: { ref: { villageId: string; personId: number } }): string {
  return `${m.ref.villageId}:${m.ref.personId}`;
}

/** Je člen výpravy zajatec (`JourneyMember.captive`)? */
export function isCaptive(m: Pick<JourneyMember, 'captive'>): boolean {
  return m.captive !== undefined;
}

/**
 * Ves vlastního člověka `personId` výpravy (čísla vlastních lidí jsou ve výpravě jedinečná –
 * `musterExpedition` odmítne člověka jiné vsi se stejným číslem; zajatci se nepočítají); člověk,
 * který ve výpravě už není, → `home`.
 */
export function villageOfPerson(
  s: Pick<JourneyState, 'home' | 'homes' | 'members'>,
  personId: number,
): string {
  const m = s.members.find((x) => x.ref.personId === personId && !isCaptive(x));
  return m === undefined ? s.home.villageId : memberHomeId(s, m);
}

/** Všechny domovské vsi výpravy – `home` napřed, pak `homes` v pořadí přidání. */
export function homeVillageIds(s: Homes): string[] {
  return [s.home.villageId, ...Object.keys(s.homes ?? {})];
}

/**
 * Přidá domov `home` lidí z jiné vsi (příkaz s nováčky, posel, lov); ves `home` výpravy ani už známá
 * ves se nemění.
 */
export function addHome(s: JourneyState, home: CampaignVillage | undefined): void {
  if (home === undefined || home.villageId === s.home.villageId) return;
  if (s.homes?.[home.villageId] !== undefined) return;
  s.homes = { ...s.homes, [home.villageId]: structuredClone(home) };
}

/**
 * Domov hloučku – ves jeho prvního živého člověka (po `splitByVillage` jsou v hloučku lidé jedné
 * vsi), bez živých prvního člověka vůbec, hlouček jen se stádem ves prvního kusu, prázdný `home`.
 */
export function groupHome(s: JourneyState, g: Pick<JourneyGroup, 'id'>): CampaignVillage {
  const people = s.members.filter((m) => m.group === g.id);
  const first = people.find((m) => m.status === 'active') ?? people[0];
  if (first !== undefined) return homeOf(s, memberHomeId(s, first));
  // hlouček jen se stádem – ves, odkud jsou kusy (Úloha 13 plánu 2026-12-08-captives-forest-herds)
  const herd = s.animals?.find((a) => a.group === g.id);
  return (herd && villagePlaceOf(s, herd.villageId)) ?? s.home;
}

/**
 * Místo vsi `villageId` kusů dobytka (Úloha 13 plánu 2026-12-08-captives-forest-herds): domov výpravy,
 * další domovská ves, nebo ves, odkud je kořist (`animalHomes`); neznámá ves – null.
 */
export function villagePlaceOf(
  s: Pick<JourneyState, 'home' | 'homes' | 'animalHomes'>,
  villageId: string,
): CampaignVillage | null {
  if (villageId === s.home.villageId) return s.home;
  return s.homes?.[villageId] ?? s.animalHomes?.[villageId] ?? null;
}

/** Stojí hlouček na mapě své domovské vsi? */
export function groupAtHome(s: JourneyState, g: JourneyGroup): boolean {
  return sameCell(g.cell, groupHome(s, g).cell);
}

/**
 * Hloučky skupiny `party` s lidmi víc vsí se rozdělí podle vsí: lidé jiné vsi než ves hloučku
 * (`groupHome`) přejdou do nového hloučku na stejném místě (id z `nextId`, pořadí vsí podle prvního
 * člověka); vozy, stádo a paměť cesty zůstanou původnímu hloučku. Výprava jedné vsi – nic.
 */
export function splitByVillage(s: JourneyState, party: number): void {
  if (s.homes === undefined) return;
  for (const g of s.groups.filter((x) => x.party === party)) {
    const own = groupHome(s, g).villageId;
    const others = new Map<string, JourneyMember[]>();
    for (const m of s.members) {
      if (m.group !== g.id) continue;
      const v = memberHomeId(s, m);
      if (v !== own) others.set(v, [...(others.get(v) ?? []), m]);
    }
    for (const people of others.values()) {
      const id = s.nextId++;
      s.groups.push({ ...structuredClone(g), id });
      for (const m of people) m.group = id;
    }
  }
}

/**
 * Hloučky skupiny `party` jdou domů – každý do své vsi (napřed `splitByVillage`). Fázi skupiny ani
 * nic dalšího nemění (`turnHome`, `orderParty`).
 */
export function sendPartyHome(s: JourneyState, party: number): void {
  splitByVillage(s, party);
  for (const g of s.groups) if (g.party === party) sendGroup(g, groupHome(s, g));
}
