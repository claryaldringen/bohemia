import { currentLord, isLineMan } from '../village/people/dynasty';
import { ageYears } from '../village/people/people';
import { sameCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import { TRAVEL } from '../world/rules-travel';
import type { WorldClock } from '../calendar';
import type { TickOut } from './tick-context';
import type { CampaignVillage } from './war-types';
import { expeditionRecruit } from './expedition-people';
import { sendHorse } from './journey-horses';
import { newJourney, type NewJourney } from './journey';
import { orderParty, recruitMember, turnHome } from './journey-parties';
import { WAR } from './rules-war';
import type {
  JourneyCommand,
  JourneyMail,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
} from './journey-types';
import { addHome, homeOf, memberKey } from './journey-homes';
import type { NewVillageEvent } from '../village/core/inbox';
import type { TidingFact } from '../world/tidings';

// Posel je skutečný člověk na mapě (groups.md, bod 27; Martin 6. 12. 2026: „Posel je vždy skutečný
// člověk se zprávou“ a „A musí být vidět ve scéně“; plán 2026-12-06-groups – Úloha B15): skupina
// o jednom člověku výpravy vsi (`JourneyParty.messenger`) běží po mapách k cílové vsi tempem
// `TRAVEL.messengerSpeedup` × pochod, zprávu doručí do schránky cílové vsi, až dojde na její mapu
// k jejímu dvorci, a pak jde domů stejnou cestou pochodem (návrh Clauda – zprávu už nenese). Je
// vidět jako každá skupina výpravy (pohled výprav, cizí mapa) a nepřítel ho může napadnout
// (`engaged`) – napadený posel zprávu nedonese a po boji jde domů. Hráč ho neřídí (`chosenMembers`).

/** Kdo jde za posla, kam a s jakou zprávou. */
export interface MessengerStart {
  recruit: JourneyRecruit;
  to: CampaignVillage;
  mail: JourneyMail;
  /** Zprávy vsi, které posel nese (news.md – Pravidla 2); chybí – žádné. */
  tidings?: TidingFact[];
}

/**
 * Kdo jde za posla (návrh Clauda – jako posel obránců `messengerOf`): nejmladší vesničan 16–44 let
 * pěšky, jinak nejmladší muž rodu (na svém jezdeckém koni, má-li ho – `horseId`), jinak nejmladší,
 * kdo smí na výpravu (od `JOURNEY.minAge` let – běžet umí každý). Vojvoda za posla nejde. Jen lidé,
 * kteří smějí na výpravu (`expeditionRecruit` – doma, zdraví). Nikdo – null (zpráva nejde).
 */
export function pickMessenger(
  state: VillageState,
  day: number,
  villageId: string,
  taken: ReadonlySet<number> = new Set(),
): JourneyRecruit | null {
  const lord = currentLord(state);
  const youngest = [...state.people].sort((a, b) => b.bornDay - a.bornDay || a.id - b.id);
  const recruits = youngest.flatMap((p) => {
    // číslo, které ve výpravě už má člověk jiné vsi, nejde (Úloha B9 – čísla jsou ve výpravě jedinečná)
    if (p.id === lord?.id || taken.has(p.id)) return [];
    const r = expeditionRecruit(state, p, day, villageId);
    return typeof r === 'string' ? [] : [{ p, r }];
  });
  const man = (p: (typeof recruits)[number]['p']): boolean =>
    p.sex === 'male' && ageYears(p.bornDay, day) >= WAR.army.minAge;
  const villager = recruits.find(
    ({ p }) => man(p) && !isLineMan(p) && ageYears(p.bornDay, day) <= WAR.army.villagerMaxAge,
  );
  if (villager) return onFoot(villager.r);
  const knight = recruits.find(({ p }) => man(p) && isLineMan(p));
  if (knight) return knight.r;
  const anyone = recruits[0];
  return anyone ? onFoot(anyone.r) : null;
}

/** Posel pěšky – bez koně (na koni jede jen muž rodu – Martin 9. 11. 2026). */
export function onFoot(recruit: JourneyRecruit): JourneyRecruit {
  const out = { ...recruit };
  delete out.horseId;
  delete out.strengthMounted;
  return out;
}

/**
 * Nová výprava vsi jen s poslem (`newJourney` se skupinou 0 o jednom člověku a rozkazem Jdi
 * k dvorci cílové vsi). Jezdec nasedne v prvním taktu (`messengerTick`).
 */
export function newMessengerJourney(
  input: Omit<NewJourney, 'recruits' | 'order' | 'hunt' | 'carts'>,
  start: MessengerStart,
  clock: WorldClock,
): JourneyState {
  const state = newJourney(
    {
      ...input,
      recruits: [start.recruit],
      order: { kind: 'go', cell: { ...start.to.cell }, pos: { ...start.to.pos } },
    },
    clock,
  );
  const party = state.parties[0];
  if (party) party.messenger = messengerOf(start);
  return state;
}

/**
 * Posel do běžící výpravy (příkaz `messenger`): nová skupina o jednom člověku doma (id z `nextId`),
 * rozkaz Jdi k dvorci cílové vsi. Člověk, který už ve výpravě je, nic nezmění.
 */
export function addMessenger(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'messenger' }>,
): void {
  const key = memberKey(command.recruit);
  if (s.members.some((m) => memberKey(m) === key)) return;
  // posel jiné vsi než `home` vyjde od svého dvorce (Úloha B9)
  addHome(s, command.home);
  const home = homeOf(s, command.recruit.ref.villageId);
  const party: JourneyParty = {
    id: s.nextId++,
    phase: 'out',
    arrivedTick: null,
    messenger: messengerOf(command),
  };
  s.parties.push(party);
  const group = s.nextId++;
  s.groups.push({
    id: group,
    party: party.id,
    order: 'follow-leader',
    cell: { ...home.cell },
    pos: { ...home.pos },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
  });
  s.members.push(recruitMember(command.recruit, group));
  const to = command.to;
  orderParty(s, party, { kind: 'go', cell: { ...to.cell }, pos: { ...to.pos } }, home);
}

function messengerOf(start: MessengerStart): NonNullable<JourneyParty['messenger']> {
  return {
    to: structuredClone(start.to),
    mail: structuredClone(start.mail),
    ...(start.tidings && start.tidings.length > 0
      ? { tidings: structuredClone(start.tidings) }
      : {}),
  };
}

/**
 * Zprávy vsi, které posel donesl se zprávou `mail` v den `day` (news.md – Pravidla 2; plán zpráv
 * 2026-12-08 – Úloha 5): událost `tidings` se zdrojem `messenger` do schránky cílové vsi (`ref`
 * `<ref zprávy>:tidings` – opakované doručení nic nezdvojí). Žádné – nic.
 */
export function messengerTidings(
  mail: JourneyMail,
  tidings: readonly TidingFact[] | undefined,
  day: number,
): NewVillageEvent[] {
  if (!tidings || tidings.length === 0) return [];
  return [
    {
      villageId: mail.villageId,
      day,
      ref: `${mail.ref}:tidings`,
      body: { kind: 'tidings', tidings: structuredClone([...tidings]), source: 'messenger' },
    },
  ];
}

/** Tempo skupiny `party` vůči pochodu – posel se zprávou běží (travel.md – Pravidla 1). */
export function messengerPace(party: JourneyParty | undefined): number {
  return party?.messenger && !party.messenger.caught ? TRAVEL.messengerSpeedup : 1;
}

/**
 * Posel před pohybem taktu: jezdec s koněm nasedne (domů `journey-horse` – kůň je venku); posel,
 * kterého napadli (`engaged`), zprávu ztratí (`caught` – svolání pak jde zpět jako událost
 * `summons` nebo `help` s `caught`, ref `…:caught`); po boji (bez `engaged`) a při návratu domů bez zprávy
 * přestane být poslem – napadený jde domů hned; nedoručený návrat bez boje pošle tutéž událost.
 */
export function messengerTick(s: JourneyState, out: TickOut): void {
  for (const party of s.parties) {
    const m = party.messenger;
    if (!m) continue;
    if (party.engaged !== undefined) {
      // chycený posel se svoláním – svolání nedorazí, pán se to dozví (Úloha B9); jen jednou
      if (!m.caught) undelivered(s, m, out);
      m.caught = true;
      continue;
    }
    if (m.caught || party.phase === 'returning') {
      // nedoručený návrat bez boje (hlídka ho vrátila, cesta neprošla, dezerce) – jako chycený,
      // jinak svolání a žádost o pomoc zůstanou „na cestě“ do konce války (r2-war-rest – nález 3)
      if (!m.caught) undelivered(s, m, out);
      delete party.messenger;
      if (party.phase === 'out') turnHome(s, party);
      continue;
    }
    for (const member of membersOf(s, party)) {
      if (member.horseId === undefined || member.horse !== undefined) continue;
      member.mounted = true;
      member.horse = 'ridden';
      sendHorse(s, out, member.ref.personId, member.horseId);
    }
  }
}

/**
 * Skupiny `gone`, které zmizely (všichni padli nebo dezertovali – `afterLosses`): posel svolání či
 * žádosti o pomoc zprávu nedonesl (`undelivered`) – jinak by zůstaly „na cestě“ do konce války.
 */
export function messengersGone(s: JourneyState, gone: readonly JourneyParty[], out: TickOut): void {
  for (const party of gone) {
    const m = party.messenger;
    if (m && !m.caught) undelivered(s, m, out);
  }
}

/**
 * Posel svolání nebo žádosti o pomoc zprávu nedonese (napadli ho, nebo se vrátil nedoručený):
 * událost `summons` / `help` s `caught` (ref `…:caught` – jednou), pán se to dozví a smí znovu.
 */
function undelivered(
  s: JourneyState,
  m: NonNullable<JourneyParty['messenger']>,
  out: TickOut,
): void {
  if (m.mail.body.kind !== 'summons' && m.mail.body.kind !== 'help') return;
  out.events.push({
    ...m.mail,
    ref: `${m.mail.ref}:caught`,
    day: s.day,
    body: { ...m.mail.body, caught: true },
  });
}

/**
 * Posel po pohybu taktu: stojí-li na mapě cílové vsi u cíle (hlouček dojel), zpráva jde do schránky
 * cílové vsi na den taktu (`ref` zprávy – opakované doručení nic nezdvojí) a posel jde domů.
 */
export function deliverMessages(s: JourneyState, out: TickOut): void {
  for (const party of s.parties) {
    const m = party.messenger;
    if (!m || m.caught || party.phase !== 'out') continue;
    const groups = s.groups.filter((g) => g.party === party.id);
    if (groups.length === 0 || !groups.every((g) => g.arrived && sameCell(g.cell, m.to.cell))) {
      continue;
    }
    out.events.push({ ...m.mail, day: s.day }, ...messengerTidings(m.mail, m.tidings, s.day));
    delete party.messenger;
    turnHome(s, party);
  }
}

function membersOf(s: JourneyState, party: JourneyParty): JourneyState['members'] {
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && groups.has(m.group));
}
