import { roadChainIds, type HerdSpecies } from '@bohemia/game';
import type { SceneVillage, VillageRoad } from '../village-view';
import {
  personExists,
  selectedFieldPart,
  targetExists,
  selectedOrchardSquare,
  selectedVineyardSquare,
  wholeTarget,
  type CaptiveRef,
  type CaptivesPick,
  type HerdPick,
  type VillageTarget,
} from './village-picking';

// Výběr víc obydlí (migration.md – Výběr víc obydlí; jako v 0 A.D.): Ctrl / Shift + klik přidá
// nebo ubere obydlí z výběru, Ctrl + A vybere všechna hotová obydlí vsi. Čisté funkce bez
// Babylonu.

/** Id vybraných obydlí – jedno, víc, nebo žádné (vybrané je něco jiného). */
export function selectedDwellingIds(target: VillageTarget | null): readonly number[] {
  if (target?.kind === 'dwelling') return [target.id];
  if (target?.kind === 'dwellings') return target.ids;
  return [];
}

/** Výběr z id obydlí: žádné → nic, jedno → obydlí, víc → víc obydlí. */
export function dwellingsTarget(ids: readonly number[]): VillageTarget | null {
  const [first] = ids;
  if (first === undefined) return null;
  return ids.length === 1 ? { kind: 'dwelling', id: first } : { kind: 'dwellings', ids };
}

/** Id vybraných lidí – jeden, víc, nebo žádný (vybrané je něco jiného). */
export function selectedPeopleIds(target: VillageTarget | null): readonly number[] {
  if (target?.kind === 'person') return [target.id];
  if (target?.kind === 'people') return target.ids;
  return [];
}

/**
 * Domovská ves vybraných lidí, není-li to ves scény (`villageId` výběru – id osoby je jedinečné jen
 * ve vsi); lidé vsi scény, nebo vybrané není nikdo – undefined.
 */
export function selectedPeopleVillage(target: VillageTarget | null): string | undefined {
  return target?.kind === 'person' || target?.kind === 'people' ? target.villageId : undefined;
}

/** Id vozů vybraných s lidmi (vozy s jídlem – groups.md, Rozhodnutí plánu 16); jinak žádné. */
export function selectedPeopleCarts(target: VillageTarget | null): readonly number[] {
  return target?.kind === 'people' ? (target.carts ?? []) : [];
}

/**
 * Výběr z id lidí vsi `villageId` (chybí – ves scény) a vozů vsi scény `carts`: nikdo → nic (bez
 * lidí zbude první vůz), jeden člověk bez vozů → člověk, jinak víc lidí (s vozy).
 */
export function peopleTarget(
  ids: readonly number[],
  villageId?: string,
  carts: readonly number[] = [],
): VillageTarget | null {
  const [first] = ids;
  if (first === undefined) return carts[0] === undefined ? null : { kind: 'cart', id: carts[0] };
  const village = villageId === undefined ? {} : { villageId };
  if (carts.length > 0) return { kind: 'people', ids, ...village, carts };
  return ids.length === 1
    ? { kind: 'person', id: first, ...village }
    : { kind: 'people', ids, ...village };
}

/**
 * Shift / Ctrl + klik na vůz vsi (vozy s jídlem – groups.md, Rozhodnutí plánu 16; jako jednotky
 * v 0 A.D.) při vybraných lidech: k lidem vsi scény vůz přidá, vybraný ubere; k vybranému vozu lidi přidá klik
 * na člověka (`nextPeopleSelection`). Lidé jiné vsi vůz vsi scény nevezmou (výběr zůstane).
 */
function nextCartSelection(
  current: VillageTarget | null,
  clicked: Extract<VillageTarget, { kind: 'cart' }>,
): VillageTarget | null {
  const ids = selectedPeopleIds(current);
  if (selectedPeopleVillage(current) !== undefined) return current;
  const carts = selectedPeopleCarts(current);
  return carts.includes(clicked.id)
    ? peopleTarget(
        ids,
        undefined,
        carts.filter((id) => id !== clicked.id),
      )
    : peopleTarget(ids, undefined, [...carts, clicked.id]);
}

/**
 * Skupina člověka `personId` vsi `villageId` (chybí – ves scény) venku – id lidí skupiny, i jeho;
 * člověk mimo skupinu → null.
 */
export type PartyOf = (personId: number, villageId: string | undefined) => readonly number[] | null;

/** Zajatci skupiny, ve které je zajatec `ref` výpravy `journeyId`; není – null. */
export type CaptivesOf = (journeyId: string, ref: CaptiveRef) => readonly CaptiveRef[] | null;

const captiveKey = (r: CaptiveRef): string => `${r.villageId}:${r.personId}`;

/** Vybraní zajatci – samotní (`captives`), nebo s vlastními lidmi (`people.captives`); jinak null. */
export function selectedCaptives(target: VillageTarget | null): CaptivesPick | null {
  if (target?.kind === 'captives') return { journeyId: target.journeyId, refs: target.refs };
  return target?.kind === 'people' ? (target.captives ?? null) : null;
}

/**
 * Výběr lidí `people` (člověk, lidé, vůz, nebo nic) se zajatci `pick`: bez zajatců lidé; bez lidí
 * zajatci (`captives`); s obojím lidé se zajatci – i jeden člověk (`people`). Vozy bez lidí zajatci
 * nevezmou.
 */
function withCaptives(
  people: VillageTarget | null,
  pick: CaptivesPick | null,
): VillageTarget | null {
  if (pick === null || pick.refs.length === 0) return people;
  const ids = selectedPeopleIds(people);
  if (ids.length === 0) return { kind: 'captives', journeyId: pick.journeyId, refs: pick.refs };
  const village = selectedPeopleVillage(people);
  const carts = selectedPeopleCarts(people);
  return {
    kind: 'people',
    ids,
    ...(village === undefined ? {} : { villageId: village }),
    ...(carts.length > 0 ? { carts } : {}),
    captives: pick,
  };
}

/** Výběr bez zajatců – lidé a vozy (`peopleTarget`); vybrané není nikdo z lidí – null. */
function withoutCaptives(target: VillageTarget | null): VillageTarget | null {
  if (target?.kind === 'person') return target;
  if (target?.kind !== 'people') return null;
  return peopleTarget(target.ids, target.villageId, target.carts ?? []);
}

/** Zajatci `pick` a `more` téže výpravy dohromady (každý jednou); jiná výprava – jen `more`. */
function joinCaptives(pick: CaptivesPick | null, more: CaptivesPick): CaptivesPick {
  if (pick === null || pick.journeyId !== more.journeyId) return more;
  const had = new Set(pick.refs.map(captiveKey));
  return {
    journeyId: pick.journeyId,
    refs: [...pick.refs, ...more.refs.filter((r) => !had.has(captiveKey(r)))],
  };
}

/**
 * Klik na zajatce (Úloha 6 plánu 2026-12-08-captives-forest-herds; jako jednotky v 0 A.D.): bez
 * modifikátoru vybere zajatce jeho skupiny (`captivesOf`), s Ctrl / Shift je k vybraným zajatcům
 * téže výpravy přidá, nebo ubere, jsou-li všichni vybraní; vybraní vlastní lidé zůstanou (lidé se
 * zajatci – `withCaptives`). Jiný výběr nahradí.
 */
function nextCaptivesSelection(
  current: VillageTarget | null,
  clicked: Extract<VillageTarget, { kind: 'captives' }>,
  additive: boolean,
  captivesOf: CaptivesOf | undefined,
): VillageTarget | null {
  const [first] = clicked.refs;
  const party = first ? (captivesOf?.(clicked.journeyId, first) ?? null) : null;
  const group = party && party.length > 0 ? party : clicked.refs;
  const whole: CaptivesPick = { journeyId: clicked.journeyId, refs: group };
  if (!additive) return withCaptives(null, whole);
  const people = withoutCaptives(current);
  const pick = selectedCaptives(current);
  if (pick === null || pick.journeyId !== clicked.journeyId) return withCaptives(people, whole);
  const had = new Set(pick.refs.map(captiveKey));
  const refs = group.every((r) => had.has(captiveKey(r)))
    ? pick.refs.filter((r) => !group.some((g) => captiveKey(g) === captiveKey(r)))
    : [...pick.refs, ...group.filter((r) => !had.has(captiveKey(r)))];
  return withCaptives(people, { journeyId: clicked.journeyId, refs });
}

/** Vybrané kusy dobytka – samotné (`herd`), nebo s lidmi (`people.herd`); jinak null. */
export function selectedHerd(target: VillageTarget | null): HerdPick | null {
  if (target?.kind === 'herd') return target.herd;
  return target?.kind === 'people' ? (target.herd ?? null) : null;
}

/** Bez vybraného kusu – výprava bez kusů a žádný kus vsi. */
function herdEmpty(pick: HerdPick): boolean {
  return pick.ids.length === 0 && Object.values(pick.village ?? {}).every((s) => s.length === 0);
}

/**
 * Výběr `target` (člověk, lidé, nebo nic) s kusy `pick`: bez kusů jen výběr; bez lidí kusy
 * (`herd`); s lidmi lidé s kusy – i jeden člověk (`people`).
 */
function withHerd(target: VillageTarget | null, pick: HerdPick | null): VillageTarget | null {
  if (pick === null || herdEmpty(pick)) return target;
  if (target === null) return { kind: 'herd', herd: pick };
  if (target.kind === 'person') {
    return {
      kind: 'people',
      ids: [target.id],
      ...(target.villageId === undefined ? {} : { villageId: target.villageId }),
      herd: pick,
    };
  }
  return target.kind === 'people' ? { ...target, herd: pick } : { kind: 'herd', herd: pick };
}

/** Výběr bez kusů dobytka – lidé (jeden člověk bez vozů a zajatců je `person`), jinak beze změny. */
function withoutHerd(target: VillageTarget | null): VillageTarget | null {
  if (target?.kind === 'herd') return null;
  if (target?.kind !== 'people' || target.herd === undefined) return target;
  if (target.captives) {
    const people: VillageTarget = { ...target };
    delete people.herd;
    return people;
  }
  return peopleTarget(target.ids, target.villageId, target.carts ?? []);
}

/**
 * Kusy `pick` po kliknutí na kus (Shift – jako jednotky v 0 A.D.): kusy výpravy přidá, nebo ubere,
 * jsou-li všechny vybrané (jiná výprava kusy výpravy nahradí); kusy vsi přidá či ubere druhu.
 * Bez výběru (`pick` null) jen kliknuté kusy.
 */
function toggleHerd(
  pick: HerdPick | null,
  clicked: Extract<VillageTarget, { kind: 'animals' | 'village-animals' }>,
): HerdPick {
  const village = pick?.village;
  if (clicked.kind === 'animals') {
    const same = pick?.journeyId === clicked.journeyId ? pick.ids : [];
    const all = clicked.ids.every((id) => same.includes(id));
    const ids = all
      ? same.filter((id) => !clicked.ids.includes(id))
      : [...same, ...clicked.ids.filter((id) => !same.includes(id))];
    return {
      ...(ids.length > 0 ? { journeyId: clicked.journeyId } : {}),
      ids,
      ...(village ? { village } : {}),
    };
  }
  const had = village?.[clicked.species] ?? [];
  const all = clicked.slots.every((k) => had.includes(k));
  const slots = all
    ? had.filter((k) => !clicked.slots.includes(k))
    : [...had, ...clicked.slots.filter((k) => !had.includes(k))];
  const next: Partial<Record<HerdSpecies, readonly number[]>> = { ...village };
  if (slots.length > 0) next[clicked.species] = slots;
  else delete next[clicked.species];
  return {
    ...(pick?.journeyId === undefined ? {} : { journeyId: pick.journeyId }),
    ids: pick?.ids ?? [],
    ...(Object.keys(next).length > 0 ? { village: next } : {}),
  };
}

/**
 * Vybrané kusy stád vsi, jak je scéna nakreslila (`VillageLivestock.herdAnimals` – druh, pořadí
 * kusu druhu a poloha): kde má být kroužek výběru (Martin 9. 12. 2026 – žluté kolečko jako
 * u lidí). Kus s pořadím, které stádo už nemá, kroužek nedostane; nic vybraného – [].
 */
export function selectedVillageAnimals<S extends HerdSpecies>(
  animals: readonly { species: S; slot: number; x: number; z: number; hx: number; hz: number }[],
  village: HerdPick['village'] | null,
): { species: S; x: number; z: number; hx: number; hz: number }[] {
  if (!village) return [];
  return animals
    .filter((a) => village[a.species]?.includes(a.slot) ?? false)
    .map(({ species, x, z, hx, hz }) => ({ species, x, z, hx, hz }));
}

/**
 * Kusy výběru jako vstup rozkazu (`ExpeditionInput` – `animals`, `villageAnimals`): kusy výpravy
 * id, kusy vsi počtem po druzích; nic vybraného – {}.
 */
export function herdInput(pick: HerdPick | null): {
  animals?: number[];
  villageAnimals?: Partial<Record<HerdSpecies, number>>;
} {
  if (pick === null) return {};
  const counts: Partial<Record<HerdSpecies, number>> = {};
  for (const [sp, slots] of Object.entries(pick.village ?? {}) as [HerdSpecies, number[]][]) {
    if (slots.length > 0) counts[sp] = slots.length;
  }
  return {
    ...(pick.ids.length > 0 ? { animals: [...pick.ids] } : {}),
    ...(Object.keys(counts).length > 0 ? { villageAnimals: counts } : {}),
  };
}

/**
 * Klik na člověka (expeditions.md – Výběr a skupina; jako jednotky v 0 A.D.): bez modifikátoru
 * vybere člověka, člena skupiny venku celou skupinu; s Ctrl / Shift (`additive`) člověka přidá
 * nebo ubere, u člena skupiny celou skupinu. Člověk jiné domovské vsi (`villageId` výběru) výběr
 * nahradí, obydlí a lidé se nemíchají (člověk k obydlím výběr nahradí).
 */
function nextPeopleSelection(
  current: VillageTarget | null,
  clicked: Extract<VillageTarget, { kind: 'person' }>,
  additive: boolean,
  partyOf: PartyOf | undefined,
): VillageTarget | null {
  // vybraní zajatci s Shiftem zůstanou – lidé se zajatci v jednom výběru (jako v 0 A.D.)
  const people = nextOwnPeople(withoutCaptives(current) ?? current, clicked, additive, partyOf);
  return withCaptives(people, additive ? selectedCaptives(current) : null);
}

/** `nextPeopleSelection` bez zajatců. */
function nextOwnPeople(
  current: VillageTarget | null,
  clicked: Extract<VillageTarget, { kind: 'person' }>,
  additive: boolean,
  partyOf: PartyOf | undefined,
): VillageTarget | null {
  const village = clicked.villageId;
  // bojovník v boji se vybírá sám jako jednotka v 0 A.D. (Úloha B6)
  const party = clicked.alone ? null : (partyOf?.(clicked.id, village) ?? null);
  const group = party && party.length > 0 ? party : [clicked.id];
  // k vybranému vozu vsi scény přidá člověka vsi scény
  if (additive && current?.kind === 'cart' && village === undefined) {
    return peopleTarget(group, undefined, [current.id]);
  }
  const ids = selectedPeopleIds(current);
  if (!additive || ids.length === 0) return peopleTarget(group, village);
  if (selectedPeopleVillage(current) !== village) return peopleTarget(group, village);
  const carts = selectedPeopleCarts(current);
  const allIn = group.every((id) => ids.includes(id));
  return allIn
    ? peopleTarget(
        ids.filter((id) => !group.includes(id)),
        village,
        carts,
      )
    : peopleTarget([...ids, ...group.filter((id) => !ids.includes(id))], village, carts);
}

/**
 * Nový výběr po kliknutí do scény: bez modifikátoru vybere, co je pod kurzorem (prázdná zem
 * výběr zruší) – u pole a sadu jen díl / čtverec pod kurzorem, dvojklik (`double`) celé pole či
 * sad (Martin 19. 10. 2026 – fields.md, Co hráč vidí); dvojklik na ostatní je jako klik. S Ctrl
 * / Shift (`additive`) přidá obydlí k vybraným obydlím, nebo ho z výběru ubere, když už vybrané
 * je; prázdná zem výběr nechá. Jiný cíl než obydlí (úsek cesty mezi domy, pole…) vybraná obydlí
 * nezruší – klik vedle domu výběr nerozbije; když obydlí vybraná nejsou, vybere se sám (víc
 * najednou jde vybrat jen obydlí a lidi – ti přes `partyOf` – a k lidem vozy vsi).
 */
export function nextSelection(
  current: VillageTarget | null,
  clicked: VillageTarget | null,
  additive: boolean,
  double = false,
  partyOf?: PartyOf,
  captivesOf?: CaptivesOf,
): VillageTarget | null {
  const herd = selectedHerd(current);
  if (clicked?.kind === 'animals' || clicked?.kind === 'village-animals') {
    if (!additive) return withHerd(null, toggleHerd(null, clicked));
    const people = withoutHerd(current);
    const base = people?.kind === 'person' || people?.kind === 'people' ? people : null;
    return withHerd(base, toggleHerd(herd, clicked));
  }
  const base = withoutHerd(current);
  const next = nextOwnSelection(base, clicked, additive, double, partyOf, captivesOf);
  if (next === base) return current;
  if (!additive || herd === null) return next;
  // kusy s Shiftem zůstanou u lidí; jiný cíl (stavba, prázdná zem) výběr kusů nezruší
  if (next === null || next.kind === 'person' || next.kind === 'people') {
    return withHerd(next, herd);
  }
  return current;
}

/** `nextSelection` bez kusů dobytka. */
function nextOwnSelection(
  current: VillageTarget | null,
  clicked: VillageTarget | null,
  additive: boolean,
  double: boolean,
  partyOf: PartyOf | undefined,
  captivesOf: CaptivesOf | undefined,
): VillageTarget | null {
  if (clicked?.kind === 'captives') {
    return nextCaptivesSelection(current, clicked, additive, captivesOf);
  }
  if (clicked?.kind === 'person') {
    return nextPeopleSelection(current, clicked, additive, partyOf);
  }
  // obdélník tažením přes vlastní bojovníky (Úloha B6), lidi výpravy a zajatce – s Shiftem / Ctrl
  // přidá k lidem téže vsi a k zajatcům téže výpravy
  if (clicked?.kind === 'people') {
    const pick = additive ? selectedCaptives(current) : null;
    const captives = clicked.captives ? joinCaptives(pick, clicked.captives) : pick;
    if (clicked.ids.length === 0) {
      return withCaptives(additive ? withoutCaptives(current) : null, captives);
    }
    const ids = selectedPeopleIds(current);
    const boxed = clicked.captives ? peopleTarget(clicked.ids, clicked.villageId) : clicked;
    if (!additive || ids.length === 0 || selectedPeopleVillage(current) !== clicked.villageId) {
      return withCaptives(boxed, captives);
    }
    const merged = peopleTarget(
      [...ids, ...clicked.ids.filter((id) => !ids.includes(id))],
      clicked.villageId,
      selectedPeopleCarts(current),
    );
    return withCaptives(merged, captives);
  }
  if (clicked?.kind === 'cart' && additive && selectedPeopleIds(current).length > 0) {
    // vybraní zajatci u lidí zůstanou
    return withCaptives(nextCartSelection(current, clicked), selectedCaptives(current));
  }
  const picked = double && clicked !== null ? wholeTarget(clicked) : clicked;
  if (!additive) return picked;
  if (picked === null) return current;
  // lidé vybraní → jiný cíl s Shiftem výběr lidí nezruší
  if (selectedPeopleIds(current).length > 0) return current;
  const ids = selectedDwellingIds(current);
  if (picked.kind !== 'dwelling') return ids.length > 0 ? current : picked;
  return ids.includes(picked.id)
    ? dwellingsTarget(ids.filter((id) => id !== picked.id))
    : dwellingsTarget([...ids, picked.id]);
}

/** Všechna hotová obydlí vsi (Ctrl + A) – staveniště ne, ještě v nich nikdo nebydlí. */
export function allDwellingsTarget(village: SceneVillage): VillageTarget | null {
  return dwellingsTarget(village.dwellings.filter((d) => d.built).map((d) => d.id));
}

/**
 * Id hotového obydlí, které stojí na místě dostavěného staveniště `id` (jinak null): staveniště
 * bylo v `previous` (ne bourání), v `next` už není a v `next` je na jeho poloze hotové obydlí
 * stejného typu a řemesla.
 */
function builtFrom(previous: SceneVillage, next: SceneVillage, id: number): number | null {
  const site = previous.dwellings.find((d) => d.id === id);
  if (!site || site.built || site.demolition !== undefined) return null;
  if (next.dwellings.some((d) => d.id === id)) return null;
  const { x, z } = site.position;
  const done = next.dwellings.find(
    (d) =>
      d.built &&
      d.type === site.type &&
      d.craft === site.craft &&
      d.position.x === x &&
      d.position.z === z,
  );
  return done?.id ?? null;
}

/**
 * Dostavěné staveniště (jako v 0 A.D. – výběr přejde ze základů na hotovou budovu; návrh Clauda,
 * web-ui.md – Výběr): staveniště obydlí, řemeslné dílny i přestavby na novém pozemku je ve scéně
 * pod id stavby, hotová stavba pod id obydlí (stavba 6 → obydlí 1). Vybrané staveniště, které
 * mezi obnovenými stavy vsi `previous` → `next` zmizelo a na jeho místě stojí hotové obydlí
 * stejného druhu, se vymění za to obydlí (i ve výběru víc obydlí). Nic k výměně → null.
 * Modla, svatyně, humno a ohrada si id stavby nechají – výběr na ně trvá sám.
 */
export function followConstruction(
  previous: SceneVillage,
  next: SceneVillage,
  target: VillageTarget,
): VillageTarget | null {
  if (target.kind === 'dwelling') {
    const id = builtFrom(previous, next, target.id);
    return id === null ? null : { kind: 'dwelling', id };
  }
  if (target.kind !== 'dwellings') return null;
  const ids = target.ids.map((id) => builtFrom(previous, next, id) ?? id);
  if (ids.every((id, k) => id === target.ids[k])) return null;
  return dwellingsTarget([...new Set(ids)]);
}

/**
 * Bouraná stavba ve scéně zmizí a nahradí ji staveniště pod id stavby bourání (demolition-view.ts)
 * – vybraný dům, humno, modla či svatyně tak po pokynu Zbourat zůstane vybraný jako staveniště
 * bourání (panel ukáže průběh a Zrušit). Jiný cíl, nebo stavba, která ve vsi ještě je, → null.
 */
export function followDemolition(
  village: SceneVillage,
  target: VillageTarget,
): VillageTarget | null {
  const kinds = {
    dwelling: ['dwelling'],
    'threshing-floor': ['threshing-floor'],
    pier: ['pier'],
    bridge: ['bridge'],
    sacred: ['idol', 'shrine'],
  } as const;
  if (
    target.kind !== 'dwelling' &&
    target.kind !== 'threshing-floor' &&
    target.kind !== 'pier' &&
    target.kind !== 'bridge' &&
    target.kind !== 'sacred'
  ) {
    return null;
  }
  if (targetExists(village, target)) return null;
  const structures: readonly string[] = kinds[target.kind];
  const site = (village.demolitions ?? []).find(
    (d) => d.targetId === target.id && structures.includes(d.structure),
  );
  return site ? { kind: target.kind, id: site.id } : null;
}

/**
 * Vybraný cíl, jak ho ves po obnovení stavu ještě má: zaniklé obydlí, díl pole (zarostl lesem,
 * ustoupil stavbě) či čtverec sadu → null, z víc obydlí zbydou jen existující (jedno zbylé je
 * obydlí). Beze změny vrátí tentýž objekt.
 */
export function presentTarget(
  village: SceneVillage,
  target: VillageTarget | null,
): VillageTarget | null {
  if (target === null) return null;
  // kusy dobytka (Úloha 15) – kusy vsi nad počet stáda vypadnou, lidé jako jinde
  const herd = selectedHerd(target);
  if (herd) {
    const base = withoutHerd(target);
    const rest = presentTarget(village, base);
    const kept = presentHerd(village, herd);
    return rest === base && kept === herd ? target : withHerd(rest, kept);
  }
  const moved = followDemolition(village, target);
  if (moved) return moved;
  if (target.kind !== 'dwellings') {
    // zaniklá pole z výběru všech polí vypadnou, jedno zbylé je pole
    if (target.kind === 'fields') {
      const ids = target.ids.filter((id) => village.fields.some((f) => f.id === id));
      if (ids.length === target.ids.length) return target;
      const [only] = ids;
      if (only === undefined) return null;
      return ids.length === 1 ? { kind: 'field', id: only } : { kind: 'fields', ids };
    }
    if (target.kind === 'dwelling') {
      return village.dwellings.some((d) => d.id === target.id) ? target : null;
    }
    if (target.kind === 'field-part') {
      return selectedFieldPart(village, target) ? target : null;
    }
    if (target.kind === 'orchard-square') {
      return selectedOrchardSquare(village, target) ? target : null;
    }
    if (target.kind === 'vineyard-square') {
      return selectedVineyardSquare(village, target) ? target : null;
    }
    // lidé jiné vsi hráče (`villageId` – člen její výpravy) ve vsi scény nejsou – výběr zůstane
    if ((target.kind === 'person' || target.kind === 'people') && target.villageId) return target;
    // zemřelý člověk (villagers.md – Výběr postavy)
    if (target.kind === 'person') return personExists(village, target.id) ? target : null;
    // víc lidí: zemřelí z výběru vypadnou, vozy, které ves doma nemá (odjely s výpravou,
    // doslouží – `SceneVillage.carts`), také
    if (target.kind === 'people') {
      const ids = target.ids.filter((id) => personExists(village, id));
      const carts = selectedPeopleCarts(target).filter((id) =>
        (village.carts ?? []).some((c) => c.id === id),
      );
      const same = ids.length === target.ids.length && carts.length === (target.carts ?? []).length;
      return same ? target : peopleTarget(ids, undefined, carts);
    }
    // spřežení, když se dnes neorá; vůz, který ves už nemá (doslouží)
    if (target.kind === 'plough-team' || target.kind === 'cart') {
      return targetExists(village, target) ? target : null;
    }
    return target;
  }
  const ids = target.ids.filter((id) => village.dwellings.some((d) => d.id === id));
  return ids.length === target.ids.length ? target : dwellingsTarget(ids);
}

/**
 * Vybrané kusy, jak je ves po obnovení stavu ještě má: kusy vsi s pořadím nad počet stáda druhu
 * (`SceneVillage.livestock`) vypadnou; kusy výpravy zůstanou (zmizelý kus server přeskočí). Beze
 * změny vrátí tentýž objekt.
 */
function presentHerd(village: SceneVillage, pick: HerdPick): HerdPick {
  const herds = village.livestock;
  if (!herds || !pick.village) return pick;
  let changed = false;
  const next: Partial<Record<HerdSpecies, readonly number[]>> = {};
  for (const [sp, slots] of Object.entries(pick.village) as [HerdSpecies, readonly number[]][]) {
    const kept = slots.filter((k) => k < herds[sp]);
    if (kept.length !== slots.length) changed = true;
    if (kept.length > 0) next[sp] = kept;
  }
  if (!changed) return pick;
  return {
    ...(pick.journeyId === undefined ? {} : { journeyId: pick.journeyId }),
    ids: pick.ids,
    ...(Object.keys(next).length > 0 ? { village: next } : {}),
  };
}

/** Je klávesa výběr všech obydlí (Ctrl + A, na Macu i Cmd + A)? */
export function selectsAllDwellings(event: {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (
    event.code === 'KeyA' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
  );
}

/**
 * Výpis výběru do konzole prohlížeče – typ a id objektu, ať Martin může říct, který objekt zlobí
 * (Martin 24. 10. 2026). U cesty všechny úseky řetězu, úsek pod kurzorem a oba konce cesty
 * z pohledu na ves (`VillageRoad.ends` – Martin 25. 10. 2026), např. `… – od dwelling 12 do
 * junction 565`.
 */
export function describeTarget(
  target: VillageTarget,
  village: Pick<SceneVillage, 'roads'>,
  views: readonly Pick<VillageRoad, 'segments' | 'ends'>[] = [],
): string {
  if (target.kind === 'road') {
    const chain = roadChainIds(village.roads ?? [], target.segment ?? target.id);
    const clicked = target.segment === undefined ? '' : `, kliknutý úsek ${target.segment}`;
    const view = views.find((v) => v.segments.includes(target.segment ?? target.id));
    const ends = view ? ` – od ${view.ends[0].log} do ${view.ends[1].log}` : '';
    return `road ${target.id} – úseky ${chain.join(', ')}${clicked}${ends}`;
  }
  const { kind, ...rest } = target;
  return `${kind} ${JSON.stringify(rest)}`;
}
