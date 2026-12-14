import {
  OPEN_DIRECTION,
  sameCell,
  type GridCell,
  type MemberHorse,
  type PartyRaidView,
  type PartyTakeView,
  type PartyTradeView,
  type PatrolSettings,
} from '@bohemia/game';
import type { PartyView } from './journey-view';
import { tradeRefusalText } from './group-trade-text';
import type { ScenePerson } from './person-view';

// Tlačítka Osedlat / Sesednout / Domů v panelu vybraných lidí (expeditions.md – Co hráč vidí)
// a panel hlídky (patrols.md – Co hráč vidí). Jen to, co se ukáže a zašedne; pravidla (kdo smí,
// kolik to trvá, kdo projde) má server – jádro výprav.

/** Co o vybraném člověku ví panel: složí se z `ScenePerson.expedition` a `PartyView`. */
export interface ExpeditionPersonState {
  personId: number;
  /** Má jezdeckého koně (umí jezdit). */
  rider: boolean;
  /** Sedí na koni. */
  mounted: boolean;
  /** Kůň u něj (`ridden` pod ním, `led` vedle); null – kůň je v ohradě. */
  horse: MemberHorse | null;
  /** Je ve skupině výpravy. */
  inParty: boolean;
  /** Stojí na domovské mapě (doma ve vsi nebo se skupinou na mapě vsi). */
  atHomeMap: boolean;
  /** Jeho skupina právě sedlá nebo odsedlává. */
  horseWork: boolean;
  /** Je útočník v souboji se zvěří lovu (server Osedlat a Sesednout během lovu ignoruje). */
  striking: boolean;
  /**
   * Je v napadené skupině (`PartyView.engaged` – bojuje jako obránce; hráč ho řídí jako útočníka,
   * Úloha B6); chybí – není.
   */
  engaged?: boolean;
  /**
   * Útok jeho skupiny na ves a její kořist (`PartyView.raid` s id skupiny – plán 2026-12-06-groups,
   * Úloha B4b); chybí – skupina na ves neútočí a nic nenese.
   */
  raid?: PartyRaidView & { party: number };
  /**
   * Zajatec (groups.md, řádky 39–40; Úloha 6 plánu 2026-12-08-captives-forest-herds): poslouchá
   * jen Jdi a Domů – Osedlat, Stráž ani Útok nemá; chybí – vlastní člověk.
   */
  captive?: true;
  /**
   * Je ukrytý v hustém lese (`PartyView.groups[].forest` – groups.md, řádky 44–46; Úloha 11 plánu
   * 2026-12-08-captives-forest-herds) či v kostele (`groups[].church` – řádek 55; Úloha 11 plánu
   * 2026-12-10-church-attack): uvnitř rozkazy neplatí, jen Vyjít; chybí – venku.
   */
  inForest?: true;
  /**
   * Je uvnitř obydlí (`PartyView.groups[].house` – Vejít, plán Dobývání budov): Odzbrojit jen venku;
   * chybí – venku.
   */
  inHouse?: true;
  /**
   * Ves, kde jeho skupina stojí a smí obchodovat (`PartyView.trade` – groups.md, Obchod skupiny ve
   * vsi; plán 2026-12-11-group-trade, Úloha 7), s číslem skupiny; chybí – neobchoduje.
   */
  trade?: PartyTradeView & { party: number };
  /** Proč Obchod nejde, když skupina u vsi stojí (`PartyView.tradeWhy`): rod vsi je ve válce. */
  tradeWhy?: 'at-war';
  /**
   * Vybavení budov vsi ve válce, u které jeho skupina stojí (`PartyView.take` – plán Dobývání budov,
   * Úloha 11), s číslem skupiny; Obchod pak jde režimem odvozu. Chybí – neodváží.
   */
  take?: PartyTakeView & { party: number };
  /**
   * Má zbraň a dá se odzbrojit (`PartyView.people[].disarmable` – plán Dobytí vsi, fáze 1);
   * chybí – nikoho k odzbrojení.
   */
  disarmable?: true;
}

/** Důvod zašedlého Osedlat a Sesednout u útočníka v souboji se zvěří. */
const STRIKING_REASON = 'Je v souboji se zvěří.';

/** Stav tlačítka: skryté, povolené, nebo zašedlé s důvodem do popisku. */
export type ButtonState = 'hidden' | 'enabled' | { disabled: string };

export interface ExpeditionButtonStates {
  saddle: ButtonState;
  dismount: ButtonState;
  /** Odzbrojit – je-li ve výběru ozbrojený (kdekoli); jinak skryté (plán Dobytí vsi, fáze 1). */
  disarm: ButtonState;
  home: ButtonState;
  /** Útok (plán 2026-12-06-groups – Úloha A4); jen zajatci – skrytý. */
  attack: ButtonState;
  /** Vyjít z hustého lesa – je-li někdo z vybraných v lese (`inForest`); jinak skryté. */
  exit: ButtonState;
  /** Obchod skupiny ve vsi (tlačítko s vahami); skryté, když žádná vybraná skupina nestojí u vsi. */
  trade: ButtonState;
  /** Kde a s kým obchoduje první vybraná skupina u vsi; null – nikde. */
  tradeTarget: TradeTarget | null;
  /** Kořist skupin vybraných – součet za skupiny (`PartyRaidView`); null – nic nenesou. */
  loot: RaidLoot | null;
}

/** Cíl Obchodu: domovská ves výpravy, ves hostitele a lidé skupiny, kteří obchodují. */
export interface TradeTarget {
  home: string;
  hostId: string;
  name: string;
  people: number[];
  /** Vybavení k odvozu (ves ve válce): dialog Obchodu je odvoz – Dáš prázdná, Dostaneš vybavení. */
  take?: PartyTakeView;
}

/**
 * Obchod vybraných lidí: první skupina u vsi, se kterou smí obchodovat (`trade`), určí cíl a lidi
 * (jen její); bez ní zašedlé s důvodem, je-li rod vsi ve válce, jinak skryté.
 */
function tradeStates(
  people: readonly ExpeditionPersonState[],
): Pick<ExpeditionButtonStates, 'trade' | 'tradeTarget'> {
  const taking = people.find((p) => p.take !== undefined)?.take;
  if (taking !== undefined) {
    const { party, ...view } = taking;
    return {
      trade: 'enabled',
      tradeTarget: {
        home: view.home,
        hostId: view.villageId,
        name: view.name,
        people: people.filter((p) => p.take?.party === party).map((p) => p.personId),
        take: view,
      },
    };
  }
  const first = people.find((p) => p.trade !== undefined)?.trade;
  if (first !== undefined) {
    return {
      trade: 'enabled',
      tradeTarget: {
        home: first.home,
        hostId: first.villageId,
        name: first.name,
        people: people.filter((p) => p.trade?.party === first.party).map((p) => p.personId),
      },
    };
  }
  const war = people.some((p) => p.tradeWhy === 'at-war');
  return {
    trade: war ? { disabled: tradeRefusalText('at-war') } : 'hidden',
    tradeTarget: null,
  };
}

/** Kořist skupin v panelu: jídlo (kg), dobytek (kusů) a odvedení se zajatci. */
export type RaidLoot = Pick<PartyRaidView, 'foodKg' | 'livestock' | 'led'>;

/**
 * Kořist skupin vybraných (každá skupina jednou). Pobít / Odvést / Nechat zrušeno – vzdaný je
 * zajatec, jednotka věznitele (groups.md, řádek 39; Úloha 6 plánu 2026-12-08-captives-forest-herds).
 */
function raidStates(
  people: readonly ExpeditionPersonState[],
): Pick<ExpeditionButtonStates, 'loot'> {
  const seen = new Set<number>();
  const loot: RaidLoot = { foodKg: 0, livestock: 0, led: 0 };
  for (const { raid } of people) {
    if (!raid || seen.has(raid.party)) continue;
    seen.add(raid.party);
    loot.foodKg += raid.foodKg;
    loot.livestock += raid.livestock;
    loot.led += raid.led;
  }
  const any = loot.foodKg > 0 || loot.livestock > 0 || loot.led > 0;
  return { loot: any ? loot : null };
}

/**
 * Zaměřování tlačítkem Útok (groups.md – Rozhodnutí Martina, bod 2): běží-li (`active` – kurzor
 * Útoku, levý klik vybere cíl) a přepnutí tlačítkem.
 */
export interface AttackAim {
  active: boolean;
  toggle: () => void;
}

/**
 * Stavy tlačítek pro vybrané lidi. Osedlat – je-li vybraný jezdec, který nesedí na koni (zašedlé,
 * když všichni takoví jsou mimo domovskou mapu a kůň je v ohradě, nebo jejich skupina právě sedlá);
 * Sesednout – sedí-li někdo na koni; Odzbrojit – je-li mezi vybranými venku (ne v domě) a mimo boj
 * někdo s `disarmable` (zbraň, ne muž rodu; jde všude, dům řeší až Vejít); Domů – je-li někdo ve skupině; Útok u každého
 * člověka (doma, ve skupině i v cizím boji – obránce řídí své lidi jako útočník, Úloha B6). Lidé
 * v hustém lese mají jen Vyjít (`exit`).
 */
export function expeditionButtons(
  chosen: readonly ExpeditionPersonState[],
): ExpeditionButtonStates {
  // lidé v hustém lese mají jen Vyjít – ostatní tlačítka podle lidí venku
  const people = chosen.filter((p) => p.inForest !== true);
  const exit: ButtonState = people.length < chosen.length ? 'enabled' : 'hidden';
  const unmounted = people.filter((p) => p.rider && !p.mounted);
  let saddle: ButtonState = 'hidden';
  if (unmounted.length > 0) {
    if (unmounted.some((p) => p.striking)) saddle = { disabled: STRIKING_REASON };
    else if (unmounted.some((p) => p.horseWork)) saddle = { disabled: 'Skupina právě sedlá.' };
    else if (unmounted.every((p) => !p.atHomeMap && p.horse === null))
      saddle = { disabled: 'Kůň je doma.' };
    else saddle = 'enabled';
  }
  const mounted = people.filter((p) => p.mounted);
  let dismount: ButtonState = 'hidden';
  if (mounted.length > 0)
    dismount = mounted.some((p) => p.striking) ? { disabled: STRIKING_REASON } : 'enabled';
  // zbraň se odloží všude, ale jen venku a mimo boj (jako `verifyDisarm` serveru); dům a místo
  // v něm řeší až Vejít (server)
  const disarm: ButtonState = people.some(
    (p) => p.disarmable === true && p.inHouse !== true && p.engaged !== true,
  )
    ? 'enabled'
    : 'hidden';
  let attack: ButtonState = 'hidden';
  // zajatec nemůže útočit (groups.md, řádek 39)
  if (people.some((p) => p.captive !== true)) attack = 'enabled';
  return {
    saddle,
    dismount,
    disarm,
    home: people.some((p) => p.inParty) ? 'enabled' : 'hidden',
    attack,
    exit,
    ...tradeStates(people),
    ...raidStates(people),
  };
}

/**
 * Výprava člověka pro tlačítka (`ExpeditionPersonState`): člen skupiny podle `PartyView` (kůň,
 * sedí, práce s koňmi; doma je, stojí-li jeho hlouček na mapě `homeCell` – bez ní se bere, že ano),
 * ostatní podle `ScenePerson.expedition` (doma bez koně u sebe). Bez údajů o výpravě null – i člověk,
 * kterého ves má ještě pryč, ale ve skupině (pohledu) není: hlouček už došel domů a ves to potvrdí
 * až další den, nebo pohled ještě nepřišel – Domů ani Osedlat by server odmítl („Je pryč.“).
 */
export function expeditionPersonState(
  person: ScenePerson | undefined,
  id: number,
  parties: readonly PartyView[],
  homeCell: GridCell | null,
  strikers: readonly number[] = [],
): ExpeditionPersonState | null {
  for (const party of parties) {
    const member = party.people.find((m) => m.personId === id);
    if (!member) continue;
    const group = party.groups.find((g) => g.id === member.group);
    return {
      personId: id,
      rider: member.rider,
      mounted: member.mounted,
      horse: member.horse,
      inParty: true,
      atHomeMap: homeCell === null || group === undefined || sameCell(group.cell, homeCell),
      horseWork: party.horseWork !== null,
      striking: strikers.includes(id),
      ...(party.engaged ? { engaged: true } : {}),
      ...(party.raid ? { raid: { ...party.raid, party: party.id } } : {}),
      ...(group?.forest === undefined && group?.church === undefined
        ? {}
        : { inForest: true as const }),
      ...(group?.house === undefined ? {} : { inHouse: true as const }),
      ...(party.trade ? { trade: { ...party.trade, party: party.id } } : {}),
      ...(party.tradeWhy ? { tradeWhy: party.tradeWhy } : {}),
      ...(party.take ? { take: { ...party.take, party: party.id } } : {}),
      ...(member.disarmable ? { disarmable: true as const } : {}),
    };
  }
  if (!person?.expedition || person.expedition.inParty) return null;
  return {
    personId: id,
    rider: person.expedition.rider === true,
    mounted: false,
    horse: null,
    inParty: false,
    atHomeMap: true,
    horseWork: false,
    striking: false,
  };
}

/** Hlídka bez hlídání – oba směry volné (`OPEN_DIRECTION`). */
export const OPEN_PATROL: PatrolSettings = Object.freeze({
  inward: OPEN_DIRECTION,
  outward: OPEN_DIRECTION,
});

/**
 * Co ukáže nastavení hlídky vybraných lidí (`patrolPanelState`). Počet lidí hlídky ani mýto ne –
 * hlídka není pevný objekt a mýto patří k cestě (Martin 6. 12. 2026; patrols.md – Rozhraní hlídky).
 */
export interface PatrolPanelState {
  /** Nastavení hlídání první z vybraných skupin; nehlídá – `OPEN_PATROL`. */
  settings: PatrolSettings;
}

/** Nastavení hlídky v rozhraní (rozcestník Stráž u tlačítka Domů): stav a odeslání změny. */
export interface PatrolPanel extends PatrolPanelState {
  /** Změna se právě posílá (přepínače čekají). */
  busy: boolean;
  /** Pošle nové nastavení (příkaz výpravy `patrol`); důvod odmítnutí ukáže u `screen`. */
  set: (settings: PatrolSettings, screen: { x: number; y: number }) => void;
}

/** Skupina stojí a hráč jí rozkazuje (plán 2026-12-05-patrols – Rozhodnutí plánu 1). */
const standingParty = (p: PartyView): boolean =>
  p.phase === 'out' && p.controllable && p.groups.length > 0 && p.groups.every((g) => g.arrived);

/**
 * Panel hlídky pro vybrané lidi `ids` (patrols.md – Co hráč vidí; plán 2026-12-05-patrols –
 * Rozhodnutí plánu 1): jen jsou-li všichni ve skupinách výpravy (`parties` – výprava jejich vsi)
 * a všechny ty skupiny stojí, jdou ven a hráč jim rozkazuje; jinak null. Nastavení ukáže první
 * z vybraných skupin (příkaz platí celým skupinám).
 */
export function patrolPanelState(
  parties: readonly PartyView[],
  ids: readonly number[],
): PatrolPanelState | null {
  const chosen: PartyView[] = [];
  for (const id of ids) {
    const party = parties.find((p) => p.people.some((m) => m.personId === id));
    if (!party) return null;
    if (!chosen.includes(party)) chosen.push(party);
  }
  const [first] = chosen;
  if (first === undefined || !chosen.every(standingParty)) return null;
  return {
    settings: first.patrol ?? OPEN_PATROL,
  };
}
