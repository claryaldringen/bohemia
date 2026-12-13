'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SEAT_CELL,
  inManorArea,
  type CaptureRef,
  patrolBlocks,
  type ExpeditionCommand,
  type ExpeditionView,
  type HerdSpecies,
  type GridCell,
  type PatrolSettings,
  type Pos,
} from '@bohemia/game';
import { commandExpedition } from '@/app/game/actions/journey';
import { useExpeditions, type ExpeditionsHandle } from '@/hooks/use-journey';
import {
  foreignBuildingAt,
  foreignJourneySelection,
  watchedJourneyCell,
} from '@/lib/journey-scene-view';
import { churchPeople, housedPeople } from '@/lib/selection-details';
import {
  expeditionPersonState,
  patrolPanelState,
  type AttackAim,
  type ExpeditionPersonState,
  type PatrolPanel,
} from '@/lib/expedition-buttons';
import {
  expeditionReason,
  lordJourneyViewOf,
  partiesOf,
  partyJourneyViewOf,
  partyMembersOf,
  viewOfVillage,
} from '@/lib/journey-view';
import type { JourneyView } from '@/lib/journey-view';
import type { ScenePerson } from '@/lib/person-view';
import {
  attackTarget,
  bridgeAttackTarget,
  buildingAttackTarget,
  caravanAttackTarget,
  churchAttackTarget,
  structureAttackTarget,
  churchClick,
  churchExits,
  villageAttackTarget,
  edgeDirection,
  forestEnter,
  houseClick,
  houseExits,
  orderClick,
  orderFromClick,
} from '@/lib/scene/journey-orders';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { FORBIDDEN_CURSOR, marchCursor } from '@/lib/scene/march-cursor';
import type { CaptiveRef, HerdPick, VillageTarget } from '@/lib/scene/village-picking';
import {
  herdInput,
  peopleTarget,
  selectedCaptives,
  selectedHerd,
  selectedPeopleCarts,
  selectedPeopleIds,
  selectedPeopleVillage,
  type CaptivesOf,
  type PartyOf,
} from '@/lib/scene/village-selection';

// Rozkazy vybraným lidem ve scéně (expeditions.md – Výběr a skupina; jako jednotky v 0 A.D.):
// vybraní lidé (klik, Shift + klik, klik na člena skupiny venku vybere celou skupinu) dostanou
// pravým tlačítkem do krajiny rozkaz – doma se z nich stane skupina, venku se přesměruje. Herní
// pravidla a ověření rozkazu má server (`commandExpedition`) – tady jen výběr, rozkaz z kliknutí
// (`orderFromClick`), texty u kurzoru a která mapa je ve scéně.

/** Tvar kurzoru u okraje mapy – šipka ve směru přechodu. */
const EDGE_CURSORS = {
  N: 'n-resize',
  NE: 'ne-resize',
  E: 'e-resize',
  SE: 'se-resize',
  S: 's-resize',
  SW: 'sw-resize',
  W: 'w-resize',
  NW: 'nw-resize',
} as const;

/**
 * Kurzor nad dvorcem vsi s vybranými lidmi výpravy – ikona Domů (rozkaz „Jdi sem“ do dvorce bere
 * server jako Domů – Martin 18. 11. 2026); jako kurzory akcí v 0 A.D., bez popisku.
 */
export const HOME_CURSOR = "url('/icons/war/alarm-return-cursor.png') 16 16, pointer";

/**
 * Kurzor vejití – nad vlastním stojícím domem s vybranými zajatci (groups.md, řádky 41–45; jako
 * garrison v 0 A.D.): pouta, bez popisku.
 */
export const ENTER_CURSOR = "url('/icons/war/captive-cursor.png') 16 16, pointer";

/**
 * Kurzor Vejít do hustého lesa – nad lesem s vybranými lidmi (groups.md, řádky 44–46; Úloha 11
 * plánu 2026-12-08-captives-forest-herds): smrky s lidmi, bez popisku.
 */
export const FOREST_CURSOR = "url('/icons/war/forest-cursor.png') 16 16, pointer";

/**
 * Kurzor Vejít do kostela – nad vlastním kostelem se střechou s vybranými lidmi (groups.md, řádek
 * 55; plán 2026-12-10-church-attack, Úloha 11): rotunda, bez popisku.
 */
export const CHURCH_CURSOR = "url('/icons/war/church-cursor.png') 16 16, pointer";

/**
 * Kurzor Útoku – nad člověkem skupiny rodu ve válce a při zaměřování tlačítkem Útok (plán
 * 2026-12-06-groups – Úloha A4; bez nového obrázku).
 */
export const ATTACK_CURSOR = 'crosshair';

/**
 * Kurzor Útoku s Ctrl nad cizí budovou – plamen: Útok ji rovnou zapálí (plán Dobývání budov – Úloha
 * 10; `war/assault-fire` zmenšený, bez popisku).
 */
export const BURN_CURSOR = "url('/icons/war/burn-cursor.png') 16 16, pointer";

/** Jak dlouho zůstane důvod odmítnutí u kurzoru (ms). */
const NOTE_MS = 2500;

export interface CursorNote {
  text: string;
  tone: 'info' | 'error';
  screen: { x: number; y: number };
}

/** Scéna cizí mapy (`ForeignJourneyScene`) a strana její mapy v metrech. */
export interface ForeignLordScene {
  scene: LandscapeScene;
  mapSizeM: number;
  /**
   * Ves cizí mapy a válka s jejím rodem (`/api/journey?map=` – `village`; Úloha B4b): klik na její
   * stavbu, člověka nebo dobytek je Útok na ves. Chybí – mapa bez vsi.
   */
  village?: { villageId: string; atWar: boolean } | null;
}

/** Vybraná cizí budova k dispozici výpravě: ves, budova a kolik lidí hráče je uvnitř. */
export interface ForeignBuildingSelection {
  villageId: string;
  building: CaptureRef;
  inside: number;
}

export interface ExpeditionOrders {
  /** Vybraná cizí budova (panel Zapálit); null – žádná. */
  foreignBuilding: ForeignBuildingSelection | null;
  /** Skupina člověka venku (ve výpravě jeho vsi) – klik na člena skupiny vybere celou skupinu. */
  partyOf: PartyOf;
  /** Zajatci skupiny zajatce vlastní výpravy – klik na zajatce vybere zajatce jeho skupiny. */
  captivesOf: CaptivesOf;
  /** Popisek u kurzoru: „Na sousední mapu“ u okraje, nebo důvod odmítnutí rozkazu. */
  note: CursorNote | null;
  /** Cizí mapa, kterou scéna ukazuje; null – scéna vsi. */
  watching: GridCell | null;
  /** Pohled na skupinu, za kterou scéna jde (vybraná skupina, bez výběru skupina vojvody). */
  followed: JourneyView | null;
  /** Zpět na ves (⌂) – výprava běží dál. */
  back: () => void;
  /** Scéna cizí mapy, až je hotová (null – zmizela) – pravé tlačítko dává rozkazy i tam. */
  bindForeign: (foreign: ForeignLordScene | null) => void;
  /** Vojvoda na výpravě pro horní lištu (portrét s podkovou). */
  away: { name: string | null; selected: boolean; onSelect: () => void } | null;
  /** Vybraní lidé pro tlačítka Osedlat, Sesednout a Domů (na cizí mapě v horním rohu). */
  buttons: ExpeditionPersonState[];
  /** Příkaz vybraným lidem (Domů, Osedlat, Sesednout…); důvod odmítnutí u `screen` (místo kliknutí). */
  command: (c: ExpeditionCommand, screen?: { x: number; y: number }) => void;
  /**
   * Vyjít z panelu domu `dwellingId` vsi scény (groups.md, řádky 44–45): zajatci domu vyjdou na
   * dveře; důvod odmítnutí u `screen`.
   */
  exitHouse: (dwellingId: number, screen: { x: number; y: number }) => void;
  /**
   * Vyjít z panelu kostela `churchId` vsi scény (groups.md, řádek 55; plán 2026-12-10-church-attack,
   * Úloha 11): lidé výprav v kostele vyjdou na dveře; důvod odmítnutí u `screen`.
   */
  exitChurch: (churchId: number, screen: { x: number; y: number }) => void;
  /** Nastavení hlídky stojící skupiny (rozcestník Stráž – patrols.md); jinak null. */
  patrol: PatrolPanel | null;
  /**
   * Zaměřování tlačítkem Útok (groups.md – Rozhodnutí Martina, bod 2): klik na tlačítko → kurzor
   * Útoku → levý klik na člověka nebo zvíře lovu; klik do prázdna a pravé tlačítko ho zruší.
   */
  attack: AttackAim;
}

/** Vojvoda vsi pro horní lištu: id, jméno a jestli je pryč. */
export interface LordAway {
  id: number;
  name: string | null;
  away: boolean;
}

/**
 * Rozkaz jako vstup server action (`parseExpeditionInput`): plochý rozkaz, nastavení hlídky, Útok,
 * Obchod skupiny, nebo saddle / dismount / strike.
 */
export function inputOf(c: ExpeditionCommand): unknown {
  if (c.kind === 'order') return c.order;
  if (c.kind === 'patrol') return { kind: 'patrol', settings: c.settings };
  if (c.kind === 'attack') return { kind: 'attack', target: c.target, force: c.force };
  if (c.kind === 'enter') return { kind: 'enter', target: c.target };
  if (c.kind === 'set-fire') {
    return { kind: 'set-fire', villageId: c.villageId, building: c.building };
  }
  if (c.kind === 'take-goods') {
    return {
      kind: 'take-goods',
      villageId: c.villageId,
      wants: c.wants,
      ...(c.raw === undefined ? {} : { raw: c.raw }),
    };
  }
  if (c.kind === 'trade') {
    return { kind: 'trade', hostId: c.hostId, give: c.give, wants: c.wants, maxCoins: c.maxCoins };
  }
  return { kind: c.kind };
}

/** Příkazy, které poslouchají i zajatci: rozkaz, Vejít a Vyjít (groups.md, řádky 39–45). */
const CAPTIVE_COMMANDS: ReadonlySet<ExpeditionCommand['kind']> = new Set([
  'order',
  'enter',
  'exit',
]);

/**
 * Vybraní zajatci (samotní i s vlastními lidmi – `selectedCaptives`) a ves výpravy, která je vězní
 * (`ExpeditionView.villageId` – rozkaz samotným zajatcům jde jí; Úloha 6 plánu
 * 2026-12-08-captives-forest-herds); výběr bez zajatců nebo výprava zmizela – null.
 */
function chosenCaptives(
  selection: VillageTarget | null,
  views: readonly ExpeditionView[],
): { villageId: string; refs: readonly CaptiveRef[] } | null {
  const pick = selectedCaptives(selection);
  const view = pick ? views.find((v) => v.journeyId === pick.journeyId) : undefined;
  return pick && view ? { villageId: view.villageId, refs: pick.refs } : null;
}

/**
 * Vybrané kusy dobytka (samotné i s lidmi – `selectedHerd`; Úloha 15 plánu
 * 2026-12-08-captives-forest-herds) a ves výpravy kusů (`ExpeditionView.villageId` – rozkaz jen kusům
 * jde jí; bez kusů výpravy null). Bez kusů null.
 */
function chosenHerd(
  selection: VillageTarget | null,
  views: readonly ExpeditionView[],
): { pick: HerdPick; villageId: string | null } | null {
  const pick = selectedHerd(selection);
  if (!pick) return null;
  const view = pick.journeyId ? views.find((v) => v.journeyId === pick.journeyId) : undefined;
  return { pick, villageId: view?.villageId ?? null };
}

/**
 * Kusy dobytka rozkazu (Úloha 15): lidem rozkaz a Vejít nesou vybrané kusy výpravy vždy (i žádné –
 * kusy, které lidé opustí, zůstanou stát; groups.md, řádek 49) a kusy vsi scény, jdou-li lidé z ní;
 * samotným kusům jen kusy výpravy (vede je pasák). Jiný příkaz – nic.
 */
function herdOfCommand(
  c: ExpeditionCommand,
  herd: HerdPick | null,
  withPeople: boolean,
  sceneVillage: boolean,
): { animals?: number[]; villageAnimals?: Partial<Record<HerdSpecies, number>> } {
  if (c.kind !== 'order' && c.kind !== 'enter') return {};
  const { animals, villageAnimals } = herdInput(herd);
  if (!withPeople) return animals ? { animals } : {};
  return { animals: animals ?? [], ...(villageAnimals && sceneVillage ? { villageAnimals } : {}) };
}

/** Zajatci skupiny zajatce `ref` výpravy `journeyId` (ves a číslo); není – null. */
function captivesOfParty(
  views: readonly ExpeditionView[],
  journeyId: string,
  ref: CaptiveRef,
): readonly CaptiveRef[] | null {
  const view = views.find((v) => v.journeyId === journeyId);
  for (const party of view?.parties ?? []) {
    const list = party.captives ?? [];
    if (list.some((c) => c.villageId === ref.villageId && c.personId === ref.personId)) {
      return list.map((c) => ({ villageId: c.villageId, personId: c.personId }));
    }
  }
  return null;
}

/**
 * Dotazování na výpravy: běží, dokud ves ví o lidech venku (`expeditionsAway`) nebo právě vyjeli
 * (`markSent` – ves to ještě neví); po návratu všech se dotazy zastaví.
 */
export function useExpeditionPolling(
  expeditionsAway: boolean,
  refreshVillage: () => void,
): { expeditions: ExpeditionsHandle; markSent: () => void } {
  const [sent, setSent] = useState(false);
  const onPartyEnded = useCallback((): void => refreshVillage(), [refreshVillage]);
  const expeditions = useExpeditions(expeditionsAway || sent, onPartyEnded);
  // ves už o lidech venku ví – vyslání netřeba hlídat zvlášť
  useEffect(() => {
    if (expeditionsAway && sent) setSent(false);
  }, [expeditionsAway, sent]);
  // výprava skončila dřív, než to ves stihla potvrdit
  const seen = useRef(false);
  const latest = expeditions.latest;
  useEffect(() => {
    if (latest.length > 0) seen.current = true;
    else if (seen.current) {
      seen.current = false;
      setSent(false);
    }
  }, [latest]);
  const markSent = useCallback((): void => setSent(true), []);
  return { expeditions, markSent };
}

export function useExpeditionOrders({
  villageId,
  selection,
  setSelected,
  selectFromPanel = setSelected,
  views,
  persons,
  scene,
  foreign: foreignProp,
  lord,
  homeCell,
  mapSizeM,
  dwellings,
  churches,
  refresh,
  onCommanded,
  raidFighters,
}: {
  /** Ves scény – domovská ves vybraných lidí doma. */
  villageId: string | null;
  selection: VillageTarget | null;
  setSelected: (target: VillageTarget | null) => void;
  /** Výběr tlačítkem v panelu – vybere a přesune pohled (`usePanelFocus`); chybí – `setSelected`. */
  selectFromPanel?: (target: VillageTarget | null) => void;
  /** Poslední pohledy na výpravy ze serveru (bez interpolace). */
  views: readonly ExpeditionView[];
  /** Lidé vsi scény (`ScenePerson.expedition` – důvod, proč někdo nesmí jít). */
  persons: readonly ScenePerson[];
  scene: LandscapeScene | null;
  /** Scéna cizí mapy, je-li předaná shora; jinak ji nastaví `bindForeign`. */
  foreign?: ForeignLordScene | null;
  lord: LordAway | null;
  homeCell: GridCell | null;
  /** Strana mapy krajiny v metrech (okrajový pás rozkazu). */
  mapSizeM: number;
  /**
   * Obydlí vsi scény (`built` – stojí; staveniště ne) – pravé tlačítko se zajatci na dům je Vejít
   * (groups.md, řádky 41–45). Chybí – žádný dům nestojí.
   */
  dwellings?: readonly { id: number; built: boolean }[];
  /**
   * Kostely vsi scény (`built` – dostavěný, `roofBurned` – vyhořelý) – pravé tlačítko vybraných lidí
   * na kostel je Vejít (groups.md, řádek 55). Chybí – žádný kostel nestojí.
   */
  churches?: readonly { id: number; built: boolean; roofBurned?: true }[] | undefined;
  /** Zeptá se hned na výpravy (po rozkazu). */
  refresh: () => void;
  /** Rozkaz vyšel – ves se obnoví (lidé odešli ze vsi). */
  onCommanded?: () => void;
  /** Lidé vsi scény v boji nájezdu na ni (`useWarWatch`) – Jdi bez důvodu výjezdu, rozhodne server. */
  raidFighters?: ReadonlySet<number>;
}): ExpeditionOrders {
  const [bound, bindForeign] = useState<ForeignLordScene | null>(null);
  const foreign = foreignProp ?? bound;
  const ids = useMemo(() => selectedPeopleIds(selection), [selection]);
  // vozy vsi vybrané s lidmi jedou s rozkazem (vozy s jídlem – groups.md, Rozhodnutí plánu 16)
  const carts = useMemo(() => selectedPeopleCarts(selection), [selection]);
  // Id osoby je jedinečné jen ve vsi (D2): vybraní lidé jsou z jiné vsi hráče (`villageId` výběru –
  // člen její výpravy), nebo ze vsi scény. Skupiny, rozkaz i tlačítka jen z výpravy jejich vsi.
  const chosenVillage = selectedPeopleVillage(selection);
  const home = chosenVillage ?? villageId;
  // výprava hráče nese lidi z víc jeho vsí (Úloha B9) – patří ke každé z nich
  const homeViews = useMemo(
    () => views.filter((v) => home !== null && viewOfVillage(v, home)),
    [views, home],
  );
  const sceneViews = useMemo(
    () => views.filter((v) => villageId !== null && viewOfVillage(v, villageId)),
    [views, villageId],
  );

  // kdo je ve které skupině
  const viewsRef = useRef(views);
  const villageIdRef = useRef(villageId);
  const homeRef = useRef(home);
  useEffect(() => {
    viewsRef.current = views;
    villageIdRef.current = villageId;
    homeRef.current = home;
  }, [views, villageId, home]);
  const partyOf = useCallback(
    (personId: number, village: string | undefined): readonly number[] | null =>
      partyMembersOf(viewsRef.current, village ?? villageIdRef.current, personId),
    [],
  );
  const captivesOf = useCallback(
    (journeyId: string, ref: CaptiveRef): readonly CaptiveRef[] | null =>
      captivesOfParty(viewsRef.current, journeyId, ref),
    [],
  );
  // vybraní zajatci (Úloha 6 plánu 2026-12-08-captives-forest-herds) – samotní, nebo s vlastními lidmi
  const captives = useMemo(() => chosenCaptives(selection, views), [selection, views]);
  // vybrané kusy dobytka (Úloha 15) – samotné, nebo s lidmi
  const herd = useMemo(() => chosenHerd(selection, views), [selection, views]);

  // Scéna za skupinou (expeditions.md – Scéna): klik na portrét vojvody v liště přepne scénu na
  // cizí mapu, kde je jeho skupina; scéna jde za hloučkem vůdce vybrané skupiny z mapy na mapu.
  const [following, setFollowing] = useState(false);
  const followed = useMemo(
    () =>
      (ids.length > 0 ? partyJourneyViewOf(homeViews, ids) : null) ?? lordJourneyViewOf(sceneViews),
    [homeViews, sceneViews, ids],
  );
  const watching = watchedJourneyCell(following, followed);
  useEffect(() => {
    if (following && watching === null) setFollowing(false);
  }, [following, watching]);
  const back = useCallback((): void => setFollowing(false), []);

  // Vybraná cizí budova k dispozici (klik na obydlí či kostel vsi ve válce na cizí mapě)
  const [foreignPick, setForeignPick] = useState<{
    target: VillageTarget;
    villageId: string;
    building: CaptureRef;
  } | null>(null);
  // Výběr klikem ve scéně cizí mapy jako ve vsi (celá skupina, Shift přidá)
  const foreignScene = foreign?.scene ?? null;
  const selectedRef = useRef(selection);
  useEffect(() => {
    selectedRef.current = selection;
  }, [selection]);
  useEffect(() => {
    if (!foreignScene) return;
    return foreignScene.onSelect((target, additive, double) => {
      // cizí budova k dispozici výpravě se vybere (panel Zapálit – plán Dobývání budov, Úloha 11)
      const hand = foreignBuildingAt(
        target,
        foreignVillageRef.current?.villageId ?? null,
        viewsRef.current.flatMap((v) => v.atHand ?? []),
      );
      setForeignPick(hand === null || target === null ? null : { target, ...hand });
      setSelected(
        foreignJourneySelection(
          selectedRef.current,
          target,
          additive,
          double,
          partyOf,
          captivesOf,
          hand !== null,
        ),
      );
    });
  }, [foreignScene, setSelected, partyOf, captivesOf]);
  // vybraní lidé mají i na cizí mapě kroužek, který jede s nimi (journey.md – Výběr)
  useEffect(() => {
    foreignScene?.setSelection(
      selection?.kind === 'person' || selection?.kind === 'people' || selection?.kind === 'herd'
        ? selection
        : null,
    );
  }, [foreignScene, selection]);

  const foreignBuilding = useMemo((): ForeignBuildingSelection | null => {
    if (foreignPick === null || watching === null || selection === null) return null;
    const same =
      (selection.kind === 'dwelling' || selection.kind === 'church') &&
      selection.kind === foreignPick.target.kind &&
      selection.id === (foreignPick.target as { id: number }).id;
    if (!same) return null;
    const { villageId, building } = foreignPick;
    const parties = views.flatMap((v) => v.parties);
    const inside =
      building.kind === 'dwelling'
        ? housedPeople(parties, villageId, building.dwellingId)
        : churchPeople(parties, villageId, building.churchId);
    return { villageId, building, inside };
  }, [foreignPick, watching, selection, views]);
  // po návratu na ves se výběr cizí budovy zruší (id patří cizí vsi)
  useEffect(() => {
    if (foreignPick !== null && watching === null) {
      setForeignPick(null);
      setSelected(null);
    }
  }, [foreignPick, watching, setSelected]);

  // Popisek u kurzoru
  const [note, setNote] = useState<CursorNote | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showError = useCallback((text: string, screen: { x: number; y: number }): void => {
    if (noteTimer.current !== null) clearTimeout(noteTimer.current);
    setNote({ text, tone: 'error', screen });
    noteTimer.current = setTimeout(() => setNote(null), NOTE_MS);
  }, []);
  useEffect(
    () => () => {
      if (noteTimer.current !== null) clearTimeout(noteTimer.current);
    },
    [],
  );

  // Proč nikdo z vybraných nemůže (bez dotazu na server): důvod prvního z nich – lidé vsi scény;
  // lidé v boji nájezdu na ves ne – v boji smí každý, co jde, rozhodne server (groups.md – bod 7)
  const refusal = useMemo((): string | null => {
    if (chosenVillage !== undefined || ids.some((id) => raidFighters?.has(id))) return null;
    const chosen = ids.map((id) => persons.find((p) => p.id === id));
    if (chosen.length === 0 || chosen.some((p) => p?.expedition?.refusal === undefined))
      return null;
    const first = chosen[0];
    return first?.expedition?.refusal
      ? expeditionReason(first.expedition.refusal, first.sex === 'female')
      : null;
  }, [ids, persons, chosenVillage, raidFighters]);

  // Rozkaz běží (dvojité pravé kliknutí nevyšle dvakrát)
  const sending = useRef(false);
  const idsRef = useRef(ids);
  const cartsRef = useRef(carts);
  const captivesRef = useRef(captives);
  const herdRef = useRef(herd);
  useEffect(() => {
    idsRef.current = ids;
    cartsRef.current = carts;
    captivesRef.current = captives;
    herdRef.current = herd;
  }, [ids, carts, captives, herd]);
  // `done` – rozkaz doběhl (true – server ho přijal); vrací, jestli se rozkaz poslal
  const send = useCallback(
    (
      c: ExpeditionCommand,
      screen: { x: number; y: number },
      done?: (ok: boolean) => void,
      // jiný výběr než vybraní ve scéně (Vyjít z panelu domu – zajatci v domě, z panelu kostela –
      // lidé v kostele)
      chosen?: { villageId: string; refs?: readonly CaptiveRef[]; people?: readonly number[] },
    ): boolean => {
      // Zapálit z panelu cizí budovy jde bez výběru lidí (vybraná je budova) – muže vybere krok
      // výpravy (`commandSetFire`); ves výpravy, za kterou scéna jde
      const fire = c.kind === 'set-fire';
      const people = fire ? [] : chosen ? [...(chosen.people ?? [])] : idsRef.current;
      const captured = chosen
        ? chosen.refs
          ? { villageId: chosen.villageId, refs: chosen.refs }
          : null
        : captivesRef.current;
      // zajatcům jde jen rozkaz (Jdi sem, Domů), Vejít a Vyjít s jejich vsí a číslem (Úloha 6);
      // s vlastními lidmi v témž záměru (skupina se nedělí), jiný rozkaz (Útok, Stráž, Osedlat) jen
      // lidem – zajatci stojí
      const refs = captured && CAPTIVE_COMMANDS.has(c.kind) ? [...captured.refs] : null;
      // kusy dobytka (Úloha 15): s lidmi v jejich rozkazu, samotné – vede je pasák (ves výpravy kusů)
      const herd = chosen ? null : herdRef.current;
      const herdOnly = !fire && people.length === 0 && !refs && herd !== null;
      // samotní zajatci – ves výpravy, která je vězní; samotné kusy – ves jejich výpravy; s vlastními
      // lidmi ves lidí
      const village = fire
        ? homeRef.current
        : chosen
          ? chosen.villageId
          : herdOnly
            ? herd.villageId
            : people.length === 0
              ? (captured?.villageId ?? null)
              : homeRef.current;
      const animals = herdOfCommand(
        c,
        herd?.pick ?? null,
        people.length > 0,
        village === villageIdRef.current,
      );
      if (herdOnly && !animals.animals) {
        // samotné kusy vsi – bez lidí ze vsi je nikdo nevyvede (groups.md, řádek 48)
        showError('Bez pasáka.', screen);
        return false;
      }
      if (
        (people.length === 0 && !refs && !herdOnly && !fire) ||
        village === null ||
        sending.current
      ) {
        return false;
      }
      sending.current = true;
      let ok = false;
      const withCarts = cartsRef.current.length > 0 ? { carts: [...cartsRef.current] } : {};
      const withCaptives = refs ? { captives: refs } : {};
      const input = {
        villageId: village,
        people,
        ...withCarts,
        ...withCaptives,
        ...animals,
        command: inputOf(c),
      };
      void commandExpedition(input)
        .then((result) => {
          if ('error' in result) {
            showError(result.error, screen);
            return;
          }
          ok = true;
          onCommanded?.();
          refresh();
        })
        .catch(() => showError('Rozkaz se nepodařilo odeslat.', screen))
        .finally(() => {
          sending.current = false;
          done?.(ok);
        });
      return true;
    },
    [showError, onCommanded, refresh],
  );
  const command = useCallback(
    (c: ExpeditionCommand, screen?: { x: number; y: number }): void => {
      send(c, screen ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    },
    [send],
  );
  // Vyjít z panelu domu (groups.md, řádky 44–45): zajatci domu vsi scény po výpravách
  const exitHouse = useCallback(
    (dwellingId: number, screen: { x: number; y: number }): void => {
      const village = villageIdRef.current;
      if (village === null) return;
      for (const exit of houseExits(viewsRef.current, village, dwellingId)) {
        // zajatci i lidé výprav v domě vyjdou jedním záměrem (lidé jsou ozbrojení, plán Dobývání budov)
        send({ kind: 'exit' }, screen, undefined, {
          villageId: exit.villageId,
          ...(exit.captives.length > 0 ? { refs: exit.captives } : {}),
          ...(exit.people ? { people: exit.people } : {}),
        });
      }
    },
    [send],
  );
  // Vyjít z panelu kostela (groups.md, řádek 55): lidé v kostele vsi scény po výpravách
  const exitChurch = useCallback(
    (churchId: number, screen: { x: number; y: number }): void => {
      const village = villageIdRef.current;
      if (village === null) return;
      for (const exit of churchExits(viewsRef.current, village, churchId)) {
        send({ kind: 'exit' }, screen, undefined, exit);
      }
    },
    [send],
  );

  // Pravé tlačítko do krajiny mapy, kterou scéna ukazuje (cizí mapa za skupinou, nebo domovská)
  const orderCell: GridCell = watching ?? homeCell ?? SEAT_CELL;
  const orderScene = watching ? (foreign?.scene ?? null) : scene;
  const orderMapSizeM = watching ? (foreign?.mapSizeM ?? mapSizeM) : mapSizeM;
  const refusalRef = useRef(refusal);
  useEffect(() => {
    refusalRef.current = refusal;
  }, [refusal]);
  // Důvod, proč nikdo z vybraných nemůže na lov: jako `refusal`, jen s věkem a ženou pro lov
  const strikeRefusal = useMemo((): string | null => {
    if (chosenVillage !== undefined) return null;
    const chosen = ids.map((id) => persons.find((p) => p.id === id));
    if (chosen.length === 0 || chosen.some((p) => p?.expedition?.refusal === undefined))
      return null;
    const first = chosen[0];
    return first?.expedition?.refusal
      ? expeditionReason(first.expedition.refusal, first.sex === 'female', true)
      : null;
  }, [ids, persons, chosenVillage]);
  const strikeRefusalRef = useRef(strikeRefusal);
  useEffect(() => {
    strikeRefusalRef.current = strikeRefusal;
  }, [strikeRefusal]);
  // Odkud vybraní vyrazí (kurzor „sem se nedá dojít“): skupina na mapě scény, nově z domu
  // obydlí prvního z vybraných; jinde (skupina na jiné mapě, lidé jiné vsi) nápověda nebývá
  const originRef = useRef<() => Pos | null>(() => null);
  useEffect(() => {
    originRef.current = (): Pos | null => {
      const party = ids.length > 0 ? partyJourneyViewOf(homeViews, ids) : null;
      if (party) {
        const same = party.cell.x === orderCell.x && party.cell.y === orderCell.y;
        return same ? party.group.pos : null;
      }
      const first = chosenVillage === undefined ? persons.find((p) => p.id === ids[0]) : undefined;
      return first && orderScene ? orderScene.dwellingPoint(first.home) : null;
    };
  }, [ids, homeViews, orderCell, chosenVillage, persons, orderScene]);
  // Dvorec vsi scény, nad kterým je kurzor „Domů“: jen ve scéně vsi a s někým z vybraných ve výpravě
  // jejich vsi (lidé doma jdou do dvorce jako dřív – server)
  const manorRef = useRef<() => ReturnType<LandscapeScene['manorArea']>>(() => null);
  useEffect(() => {
    manorRef.current = (): ReturnType<LandscapeScene['manorArea']> => {
      if (watching !== null || chosenVillage !== undefined || !scene) return null;
      const out = ids.some((id) => partyMembersOf(views, villageId, id) !== null);
      return out ? scene.manorArea() : null;
    };
  }, [watching, chosenVillage, scene, ids, views, villageId]);
  // Režim rozkazu čte proměnlivé hodnoty přes ref a zapíná se jen při změně scény nebo výběru:
  // scéna při každém zapnutí vrátí kurzor na výchozí, a popisek „Na sousední mapu“ (nový stav při
  // každém snímku nad okrajovým pásem) by ho tak zapínal snímek co snímek – kurzor blikal
  // a vykreslovalo se pořád dokola (Martin 6. 12. 2026)
  const modeRef = useRef({ watching, orderCell, orderMapSizeM, send, showError });
  useEffect(() => {
    modeRef.current = { watching, orderCell, orderMapSizeM, send, showError };
  }, [watching, orderCell, orderMapSizeM, send, showError]);
  const active = ids.length > 0 || captives !== null || herd !== null;
  // jen zajatci – poslouchají rozkaz, na zvíře ani na nepřítele nejdou (groups.md, řádek 39)
  const onlyCaptivesRef = useRef(false);
  // dům pro Vejít (groups.md, řádky 41–45): ves scény, patří-li výpravě vybraných zajatců, s vlastními
  // lidmi bez zajatců vždy (building-capture.md – Rozhodnutí plánu 8: kdo vejde – lidé ze vsi jen
  // ozbrojení –, rozhodne server); na cizí mapě nic (cizí dům); jen kusy dobytka null – Jdi sem
  const houseRef = useRef<{
    villageId: string;
    dwellings: readonly { id: number; built: boolean }[];
  } | null>(null);
  const withCaptivesRef = useRef(false);
  // kostely pro Vejít (groups.md, řádek 55): jen kostely vsi scény (na cizí mapě je pravé tlačítko
  // na kostel jako dosud) – zda kostel patří vsi výpravy vybraných, rozhodne server
  const churchRef = useRef<{
    villageId: string;
    churches: readonly { id: number; built: boolean; roofBurned?: true }[];
  } | null>(null);
  useEffect(() => {
    churchRef.current =
      !watching && villageId !== null ? { villageId, churches: churches ?? [] } : null;
  }, [watching, villageId, churches]);
  useEffect(() => {
    // jen zajatci či jen kusy dobytka – rozkaz Jdi, na zvíře lovu ani na nepřítele nejdou
    onlyCaptivesRef.current = ids.length === 0 && (captives !== null || herd !== null);
    withCaptivesRef.current = captives !== null;
    const view = captives ? views.find((v) => v.villageId === captives.villageId) : undefined;
    const ownHouse = captives
      ? view !== undefined && viewOfVillage(view, villageId ?? '')
      : ids.length > 0;
    houseRef.current =
      !watching && villageId !== null && ownHouse
        ? { villageId, dwellings: dwellings ?? [] }
        : null;
  }, [ids, captives, herd, views, watching, villageId, dwellings]);
  // Zaměřování Útoku (tlačítko Útok) – režim rozkazu ho čte přes ref, ať se kvůli němu nezapíná
  // znovu; výprava vybraných není cíl (`attackTarget`)
  const [aiming, setAiming] = useState(false);
  const aimingRef = useRef(aiming);
  const ownJourneysRef = useRef<readonly string[]>([]);
  // ves cizí mapy jako cíl Útoku (Úloha B4b) – jen na cizí mapě, kterou scéna ukazuje
  const foreignVillage = watching ? (foreign?.village ?? null) : null;
  const foreignVillageRef = useRef(foreignVillage);
  // ves, jejíž most je cíl Útoku (bridges.md – Zničení ve válce): ves cizí mapy, na mapě vsi scény
  // ves scény – i domovská: obránce smí přesekat vlastní most kdykoli jako útočník (Martin
  // 11. 12. 2026, bridges.md – Rozhodnutí 16)
  const bridgeVillageId = watching ? (foreignVillage?.villageId ?? null) : villageId;
  const bridgeVillageRef = useRef(bridgeVillageId);
  useEffect(() => {
    aimingRef.current = aiming;
    ownJourneysRef.current = homeViews.map((v) => v.journeyId);
    foreignVillageRef.current = foreignVillage;
    bridgeVillageRef.current = bridgeVillageId;
  }, [aiming, homeViews, foreignVillage, bridgeVillageId]);
  useEffect(() => {
    if (!active) setAiming(false);
  }, [active]);
  const toggleAim = useCallback((): void => setAiming((a) => !a), []);
  const attack = useMemo(
    (): AttackAim => ({ active: aiming, toggle: toggleAim }),
    [aiming, toggleAim],
  );
  useEffect(() => {
    if (!orderScene || !active) return;
    // útok na vyhnané zvíře lovu (hunting.md – Soubor); rozhodne server
    const strike = (screen: { x: number; y: number }): void => {
      const { send, showError } = modeRef.current;
      if (strikeRefusalRef.current !== null) showError(strikeRefusalRef.current, screen);
      else send({ kind: 'strike' }, screen);
    };
    // člověk skupiny pod kurzorem jako cíl Útoku (`force` – tlačítkem Útok na kohokoli živého),
    // jinak karavana kupců (jen tlačítkem Útok – Úloha B14), jinak most vsi (jen tlačítkem Útok –
    // přeseknout pilíře, bridges.md – Zničení ve válce), jinak obydlí vsi (Útok na dům – nájezd, pak
    // zapálit; groups.md – řádek 58), jinak stavba, člověk nebo dobytek vsi cizí mapy – Útok na ves
    const targetAt = (
      screen: { x: number; y: number },
      force: boolean,
      burn = false,
    ): ReturnType<typeof attackTarget> => {
      const party = attackTarget(
        orderScene.journeyAt(screen.x, screen.y),
        ownJourneysRef.current,
        force,
      );
      if (party) return party;
      const caravan = force
        ? caravanAttackTarget(orderScene.caravanAt(screen.x, screen.y), force)
        : null;
      if (caravan) return caravan;
      const village = foreignVillageRef.current;
      const bridgeVillageId = force ? bridgeVillageRef.current : null;
      if (!village && bridgeVillageId === null) return null;
      const hit = orderScene.villageTargetAt(screen.x, screen.y);
      const bridge = bridgeVillageId === null ? null : { villageId: bridgeVillageId };
      // kostel cizí vsi – střecha, nebo zeď a dveře (plán 2026-12-10-church-attack, Úloha 11)
      const aim = village ? orderScene.churchAt(screen.x, screen.y) : null;
      return (
        bridgeAttackTarget(hit, bridge, force) ??
        churchAttackTarget(hit, aim, village, force, burn) ??
        buildingAttackTarget(hit, village, force, burn) ??
        structureAttackTarget(hit, village, force) ??
        villageAttackTarget(hit, village, force)
      );
    };
    // cizí budova k dispozici (`ExpeditionView.atHand`) pod kurzorem: pravé tlačítko je Vejít, ne
    // Útok (plán Dobývání budov – Rozhodnutí plánu 13); jen s vlastními lidmi a na cizí mapě
    // Ctrl (Útok rovnou zapálí) a zaměřování Útoku mají přednost – Vejít se pak nenabízí; přednost
    // má i člověk skupiny rodu ve válce pod kurzorem (Útok na něj) – postava před stavbou za ní jako
    // u výběru (`pickTarget`), bojovníky skupin `villageTargetAt` nevidí
    const handAt = (
      screen: { x: number; y: number },
      ctrl: boolean,
    ): { command: ExpeditionCommand; cursor: string } | null => {
      const village = foreignVillageRef.current;
      if (!village || onlyCaptivesRef.current || ctrl || aimingRef.current) return null;
      const foe = orderScene.journeyAt(screen.x, screen.y);
      if (attackTarget(foe, ownJourneysRef.current, false) !== null) return null;
      const atHand = viewsRef.current
        .flatMap((v) => v.atHand ?? [])
        .filter((a) => a.villageId === village.villageId);
      if (atHand.length === 0) return null;
      const hit = orderScene.villageTargetAt(screen.x, screen.y);
      const house = houseClick(hit, null, atHand);
      if (house?.kind === 'enter') return { command: house.command, cursor: ENTER_CURSOR };
      const aim = orderScene.churchAt(screen.x, screen.y);
      const church = churchClick(hit, aim, null, atHand);
      return church?.kind === 'enter' ? { command: church.command, cursor: CHURCH_CURSOR } : null;
    };
    // dům pod kurzorem pro Vejít – s vybranými zajatci, nebo s vlastními lidmi na domě vsi scény
    // (`houseClick`)
    const houseAt = (screen: { x: number; y: number }): ReturnType<typeof houseClick> =>
      withCaptivesRef.current || houseRef.current !== null
        ? houseClick(orderScene.villageTargetAt(screen.x, screen.y), houseRef.current)
        : null;
    // kostel vsi scény pod kurzorem pro Vejít – jen s vlastními lidmi ve výběru (`churchClick`);
    // výběr pod kurzorem (člověk či dům před kostelem) jen nad kostelem
    const churchAt = (screen: { x: number; y: number }): ReturnType<typeof churchClick> => {
      const own = churchRef.current;
      if (own === null || onlyCaptivesRef.current) return null;
      const aim = orderScene.churchAt(screen.x, screen.y);
      if (aim === null) return null;
      return churchClick(orderScene.villageTargetAt(screen.x, screen.y), aim, own);
    };
    orderScene.setOrderMode({
      order: (point, screen, mods) => {
        const { watching, orderCell, orderMapSizeM, send, showError } = modeRef.current;
        // pravé tlačítko zaměřování Útoku zruší
        if (aimingRef.current) {
          setAiming(false);
          return;
        }
        // pravé tlačítko na vyhnané zvíře lovu = útok (hunting.md – Soubor); rozhodne server
        const captivesOnly = onlyCaptivesRef.current;
        if (!captivesOnly && !watching && orderScene.quarryAt(screen.x, screen.y)) {
          if (sending.current) return;
          strike(screen);
          return;
        }
        // pravé tlačítko na cizí budovu k dispozici = Vejít
        const hand = handAt(screen, mods.ctrl);
        if (hand) {
          if (refusalRef.current !== null) showError(refusalRef.current, screen);
          else if (!sending.current) send(hand.command, screen);
          return;
        }
        // pravé tlačítko na lidi rodu ve válce či jeho budovu = Útok (groups.md – Rozhodnutí
        // Martina, bod 2); s Ctrl budovu rovnou zapálí
        const enemy = captivesOnly ? null : targetAt(screen, false, mods.ctrl);
        if (enemy) {
          if (!sending.current) send({ kind: 'attack', target: enemy, force: false }, screen);
          return;
        }
        // pravé tlačítko na dům = Vejít (groups.md, řádky 41–45; building-capture.md – Rozhodnutí
        // plánu 8); cizí či nestojící – důvod u kurzoru
        const house = houseAt(screen);
        if (house?.kind === 'refuse') showError(house.text, screen);
        if (house?.kind === 'enter') {
          if (refusalRef.current !== null) showError(refusalRef.current, screen);
          else if (!sending.current) send(house.command, screen);
        }
        if (house) return;
        // vybraní lidé a pravé tlačítko na vlastní kostel = Vejít (groups.md, řádek 55 – garrison
        // v 0 A.D.); vyhořelý – důvod u kurzoru
        const church = churchAt(screen);
        if (church?.kind === 'refuse') showError(church.text, screen);
        if (church?.kind === 'enter') {
          if (refusalRef.current !== null) showError(refusalRef.current, screen);
          else if (!sending.current) send(church.command, screen);
        }
        if (church) return;
        // vybraní lidé a pravé tlačítko na hustý les = Vejít (groups.md, řádky 44–46 – garrison
        // v 0 A.D.); samotní zajatci jdou jako dosud
        const forest = forestEnter({
          people: !captivesOnly,
          point,
          mapSizeM: orderMapSizeM,
          cell: orderCell,
          grid: orderScene.marchGrid(),
        });
        if (forest) {
          if (refusalRef.current !== null) showError(refusalRef.current, screen);
          else if (!sending.current) send(forest, screen);
          return;
        }
        const order = orderFromClick({
          selected: true,
          point,
          mapSizeM: orderMapSizeM,
          cell: orderCell,
        });
        const click = orderClick({
          order,
          refusal: refusalRef.current,
          sending: sending.current,
        });
        if (click.kind === 'refuse') showError(click.text, screen);
        if (click.kind === 'send') send({ kind: 'order', order: click.order }, screen);
      },
      primary: (_point, screen, mods) => {
        if (!aimingRef.current) return false;
        // levý klik zaměřování: člověk skupiny, karavana, most, ves, nebo zvíře lovu; do prázdna jen
        // zruší
        setAiming(false);
        if (sending.current) return true;
        const target = targetAt(screen, true, mods.ctrl);
        if (target) modeRef.current.send({ kind: 'attack', target, force: true }, screen);
        else if (!modeRef.current.watching && orderScene.quarryAt(screen.x, screen.y)) {
          strike(screen);
        }
        return true;
      },
      hover: (point, screen, mods) => {
        const { orderMapSizeM } = modeRef.current;
        // cizí budova k dispozici: kurzor vejití (kostela)
        const hand = screen === null ? null : handAt(screen, mods.ctrl);
        if (hand) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          return hand.cursor;
        }
        // zaměřování Útoku a člověk skupiny či budova rodu ve válce pod kurzorem: kurzor Útoku,
        // s Ctrl nad cizí budovou plamen (zapálit)
        const target =
          screen !== null && !onlyCaptivesRef.current
            ? targetAt(screen, aimingRef.current, mods.ctrl)
            : null;
        if (aimingRef.current || target !== null) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          const burning = target !== null && 'burn' in target && target.burn === true;
          return burning ? BURN_CURSOR : ATTACK_CURSOR;
        }
        // nad domem pro Vejít: kurzor vejití, nad cizím či nestojícím zákaz (důvod až po kliknutí)
        const house = screen === null ? null : houseAt(screen);
        if (house) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          return house.kind === 'enter' ? ENTER_CURSOR : FORBIDDEN_CURSOR;
        }
        // s lidmi nad vlastním kostelem: kurzor kostela, nad vyhořelým zákaz (důvod po kliknutí)
        const church = screen === null ? null : churchAt(screen);
        if (church) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          return church.kind === 'enter' ? CHURCH_CURSOR : FORBIDDEN_CURSOR;
        }
        // dvorec vsi: rozkaz je Domů
        const manor = point ? manorRef.current() : null;
        if (point && manor && inManorArea(manor, point)) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          return HOME_CURSOR;
        }
        // vybraní lidé nad hustým lesem: kurzor Vejít; místo, kam skupina nedojde (hustý les bez
        // lidí, voda, odříznutá oblast, okraj bez průchodu): kurzor zákazu, bez popisku (jen
        // vizuální nápověda – rozkaz ověří server)
        const from = point ? originRef.current() : null;
        const grid = from ? orderScene.marchGrid() : null;
        const people = !onlyCaptivesRef.current;
        const cursor =
          point && from && grid ? marchCursor(grid, from, point, orderMapSizeM, people) : null;
        if (cursor !== null) {
          setNote((prev) => (prev?.tone === 'info' ? null : prev));
          return cursor === 'enter' ? FOREST_CURSOR : FORBIDDEN_CURSOR;
        }
        const direction = point ? edgeDirection(point, orderMapSizeM) : null;
        setNote((prev) => {
          if (direction === null || screen === null) return prev?.tone === 'info' ? null : prev;
          return { text: 'Na sousední mapu', tone: 'info', screen };
        });
        return direction === null ? '' : EDGE_CURSORS[direction];
      },
    });
    return () => orderScene.setOrderMode(null);
  }, [orderScene, active]);

  const buttons = useMemo((): ExpeditionPersonState[] => {
    const parties = partiesOf(homeViews, home);
    // lidé jiné vsi: jen podle její výpravy (lidi vsi scény `persons` nemají), doma = její mapa
    const atHome = chosenVillage === undefined ? homeCell : (homeViews[0]?.home ?? null);
    const strikers = homeViews.flatMap((v) => v.hunt?.strikers ?? []);
    // zajatci – Domů ano, Osedlat, Stráž a Útok ne (Úloha 6 plánu 2026-12-08-captives-forest-herds);
    // s vlastními lidmi za nimi
    let held: ExpeditionPersonState[] = [];
    if (captives) {
      const view = views.find((v) => v.villageId === captives.villageId);
      // zajatci v domě ve scéně nejsou – tlačítka jim nepatří (groups.md, řádky 41–45)
      const kept = (view?.parties ?? [])
        .flatMap((p) => p.captives ?? [])
        .filter((c) => c.inside === undefined);
      held = captives.refs
        .filter((r) => kept.some((c) => c.villageId === r.villageId && c.personId === r.personId))
        .map((r) => ({
          personId: r.personId,
          rider: false,
          mounted: false,
          horse: null,
          inParty: true,
          atHomeMap: true,
          horseWork: false,
          striking: false,
          captive: true as const,
        }));
    }
    const own = ids.flatMap((id) => {
      const person = chosenVillage === undefined ? persons.find((p) => p.id === id) : undefined;
      const state = expeditionPersonState(person, id, parties, atHome, strikers);
      return state ? [state] : [];
    });
    return [...own, ...held];
  }, [ids, homeViews, home, chosenVillage, persons, homeCell, captives, views]);

  // Panel hlídky (patrols.md – Co hráč vidí): stojící skupina vybraných lidí. Nastavení platí až
  // krokem výpravy (worker) – do té doby panel ukáže odeslanou změnu (`pending`), dokud se pohled
  // ze serveru nezmění nebo server rozkaz neodmítne.
  const patrolState = useMemo(
    () => patrolPanelState(partiesOf(homeViews, home), ids),
    [homeViews, home, ids],
  );
  const patrolKey = patrolState ? `${ids.join(',')}|${JSON.stringify(patrolState.settings)}` : null;
  const [pending, setPending] = useState<{ key: string; settings: PatrolSettings } | null>(null);
  const [patrolBusy, setPatrolBusy] = useState(false);
  useEffect(() => {
    if (pending !== null && pending.key !== patrolKey) setPending(null);
  }, [pending, patrolKey]);
  const setPatrol = useCallback(
    (settings: PatrolSettings, screen: { x: number; y: number }): void => {
      if (patrolKey === null) return;
      // bez blokování skupina jen stojí – nastavení se smaže (jádro: `null` i bez blokování)
      const c: ExpeditionCommand = {
        kind: 'patrol',
        settings: patrolBlocks(settings) ? settings : null,
      };
      const started = send(c, screen, (ok) => {
        setPatrolBusy(false);
        if (!ok) setPending(null);
      });
      if (!started) return;
      setPatrolBusy(true);
      setPending({ key: patrolKey, settings });
    },
    [send, patrolKey],
  );
  const patrol = useMemo((): PatrolPanel | null => {
    if (!patrolState) return null;
    const shown = pending?.key === patrolKey ? pending.settings : patrolState.settings;
    return {
      settings: shown,
      busy: patrolBusy,
      set: setPatrol,
    };
  }, [patrolState, pending, patrolKey, patrolBusy, setPatrol]);

  // Odznak vojvody (D1): stráž konce jako dřív u výjezdu – skupina vojvody z pohledů zmizela
  // (došel domů), ves to ale potvrdí až další den (`away.untilDay`); odznak do té doby nesvítí
  const lordOut = useMemo(
    () => lord !== null && partyMembersOf(views, villageId, lord.id) !== null,
    [views, villageId, lord],
  );
  const lordSeen = useRef(false);
  const [lordBack, setLordBack] = useState(false);
  const lordAway = lord?.away === true;
  useEffect(() => {
    if (!lordAway) {
      // ves návrat potvrdila (nebo vojvoda nevyjel) – stráž začíná znovu
      lordSeen.current = false;
      setLordBack(false);
    } else if (lordOut) {
      lordSeen.current = true;
      setLordBack(false);
    } else if (lordSeen.current) {
      lordSeen.current = false;
      setLordBack(true);
    }
  }, [lordOut, lordAway]);

  const lordSelected = lord !== null && chosenVillage === undefined && ids.includes(lord.id);
  const away = useMemo(
    () =>
      lord?.away && !lordBack
        ? {
            name: lord.name,
            selected: lordSelected,
            onSelect: (): void => {
              // pohled na skupinu vojvody (web-ui.md – Výběr z panelu)
              selectFromPanel(peopleTarget(partyOf(lord.id, undefined) ?? [lord.id]));
              // skupina vojvody na cizí mapě – scéna jde za ní
              const own = viewsRef.current.filter(
                (v) => villageIdRef.current !== null && viewOfVillage(v, villageIdRef.current),
              );
              const view = partyJourneyViewOf(own, [lord.id]);
              if (watchedJourneyCell(true, view) !== null) setFollowing(true);
            },
          }
        : null,
    [lord, lordBack, lordSelected, selectFromPanel, partyOf],
  );
  return {
    foreignBuilding,
    note,
    watching,
    followed,
    back,
    bindForeign,
    away,
    buttons,
    command,
    exitHouse,
    exitChurch,
    patrol,
    attack,
    partyOf,
    captivesOf,
  };
}
