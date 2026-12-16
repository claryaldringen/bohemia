import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import {
  strayHerdsIn,
  upgradeJourney,
  type FightSeat,
  type JourneyGroup,
  type JourneyParty,
  type JourneyState,
  type PartyPresence,
  type PartyRider,
  type StrayHerd,
} from '../domain/war';
import { archersOfMembers } from '../domain/war/journey-quiver';
import type { JourneyRepository } from './journeys';

// Skupiny výprav na mapě (groups.md – Rozhodnutí plánu 1 a 4; plán 2026-12-06-groups – Úloha A3):
// fakta, podle kterých útočící skupina hledá cíl (`CampaignWorld.partiesOn` ve workeru) a podle
// kterých use-case Útoku ověří cíl (`commandParty`). Čtou se z kontrolních bodů běžících výprav
// na políčku (`onCell`) – bod může být až `CHECKPOINT_TICKS` starý (Review Focus 5).

export interface PresenceDeps {
  journeys: Pick<JourneyRepository, 'onCell' | 'checkpoint'>;
}

/**
 * Skupiny výprav na políčku světa `cell` kromě výpravy `exceptJourneyId` (ta se počítá – své
 * skupiny zná ze stavu): v pořadí výprav z `onCell` a skupin v bodu. Výprava místní mřížky rodu
 * (`localGrid`) na políčku světa nestojí (`onCell` ji nevrací); skončená výprava ne.
 */
export async function partiesOnCell(
  deps: PresenceDeps,
  cell: GridCell,
  exceptJourneyId: string,
): Promise<PartyPresence[]> {
  const out: PartyPresence[] = [];
  for (const journeyId of await deps.journeys.onCell(cell)) {
    if (journeyId === exceptJourneyId) continue;
    const point = await deps.journeys.checkpoint(journeyId);
    if (!point) continue;
    out.push(...presencesIn(upgradeJourney(point.state), cell));
  }
  return out;
}

/**
 * Stáda bez pasáka výprav na políčku světa `cell` kromě výpravy `exceptJourneyId` (plán
 * 2026-12-08-captives-forest-herds – Úloha 14; `CampaignWorld.herdsOn` ve workeru): fakta z bodů
 * výprav na políčku (`onCell`, `strayHerdsIn`) v pořadí výprav a hloučků, s taktem bodu – jako
 * skupiny (`partiesOnCell`): stojící stádo může být až `CHECKPOINT_TICKS` staré, stádo na cestě domů
 * se ukládá každé kolo (`playerSeesChange`). Kde stádo v taktu bodu bylo a zda je pořád bez pasáka,
 * ověří výprava stáda při nároku ze své cesty (`giveHerd`).
 */
export async function herdsOnCell(
  deps: PresenceDeps,
  cell: GridCell,
  exceptJourneyId: string,
): Promise<StrayHerd[]> {
  const out: StrayHerd[] = [];
  for (const journeyId of await deps.journeys.onCell(cell)) {
    if (journeyId === exceptJourneyId) continue;
    const point = await deps.journeys.checkpoint(journeyId);
    if (!point) continue;
    out.push(...strayHerdsIn(upgradeJourney(point.state), cell));
  }
  return out;
}

/**
 * Skupiny výpravy `s` s živými lidmi na mapě `cell`: jen hloučky na ní (`members` – id osob
 * domovské vsi bez zajatců, ti nebojují; skupina jen ze zajatců ve faktech není – Úloha 4 plánu
 * 2026-12-08-captives-forest-herds; hloučky v domě či v hustém lese ve faktech nejsou – Úloha 10;
 * `riders` – kdo z nich sedí na koni, s id koně – groups.md,
 * bod 25), `home` – dvorec domovské vsi (kam jde zajatý, až půjde sám), `fight` – boj,
 * ve kterém skupina je, a její strana (`fightSeat`), `joining` – boj, ke kterému se chce přidat
 * (groups.md, bod 30; Úloha A6). Hloučky skupiny v kostele jsou ve faktech zvlášť – za každý kostel
 * jedna položka s `church` (plán 2026-12-10-church-attack – Úloha 6; jen pro Útok na kostel,
 * ostatní je vynechají – `outsidePresences`), stejně hloučky v obydlí – za každé obydlí jedna položka
 * s `house` (plán Dobývání budov – Úloha 2; `houseGroupsIn`).
 */
export function presencesIn(s: JourneyState, cell: GridCell): PartyPresence[] {
  if (s.phase === 'done' || s.localGrid) return [];
  const out: PartyPresence[] = [];
  for (const p of s.parties) {
    const here = s.groups.filter((g) => g.party === p.id && sameCell(g.cell, cell));
    // hlouček v budově (dům, hustý les, kostel) nikdo nevidí ani nenapadne (groups.md, řádek 45);
    // les mezi fakty není, kostel a dům jsou zvlášť (`church`, `house`)
    const groups = factsOf(
      s,
      here.filter((g) => g.inside === undefined),
    );
    if (groups.length > 0) out.push(presenceOf(s, p, groups));
    // lidé v kostele – fakta pro Útok na kostel, po kostelech v pořadí hloučků
    const churches = new Map<string, { villageId: string; churchId: number }>();
    for (const g of here) {
      if (g.inside?.kind !== 'church') continue;
      const { villageId, churchId } = g.inside;
      churches.set(`${villageId}:${churchId}`, { villageId, churchId });
    }
    for (const church of churches.values()) {
      const inside = factsOf(
        s,
        here.filter(
          (g) =>
            g.inside?.kind === 'church' &&
            g.inside.villageId === church.villageId &&
            g.inside.churchId === church.churchId,
        ),
      );
      if (inside.length > 0) out.push({ ...presenceOf(s, p, inside), church });
    }
    // lidé v obydlí – fakta pro dobývání budovy (Úloha 2 plánu Dobývání budov), po obydlích
    const houses = new Map<string, { villageId: string; dwellingId: number }>();
    for (const g of here) {
      if (g.inside?.kind !== 'house') continue;
      const { villageId, dwellingId } = g.inside;
      houses.set(`${villageId}:${dwellingId}`, { villageId, dwellingId });
    }
    for (const house of houses.values()) {
      const inside = factsOf(
        s,
        here.filter(
          (g) =>
            g.inside?.kind === 'house' &&
            g.inside.villageId === house.villageId &&
            g.inside.dwellingId === house.dwellingId,
        ),
      );
      if (inside.length > 0) out.push({ ...presenceOf(s, p, inside), house });
    }
  }
  return out;
}

type PresenceGroup = PartyPresence['groups'][number];

/** Fakta hloučků `groups` s živými lidmi (bez zajatců), jezdci na koni a střelci s toulcem. */
function factsOf(s: JourneyState, groups: readonly JourneyGroup[]): PresenceGroup[] {
  return groups
    .map((g) => {
      // zajatci nebojují – ve faktech nejsou (Úloha 4 plánu 2026-12-08-captives-forest-herds)
      const men = s.members.filter(
        (m) => m.group === g.id && m.status === 'active' && m.captive === undefined,
      );
      const riders: PartyRider[] = men
        .filter((m) => m.mounted)
        .map((m) => ({
          personId: m.ref.personId,
          ...(m.horseId !== undefined ? { horseId: m.horseId } : {}),
        }));
      // luk a toulec – jen liší-li se hlouček od výchozího (archery.md – Pravidla 1; Úloha 5a)
      const archers = archersOfMembers(men);
      const disarmed = men.filter((m) => m.disarmed === true).map((m) => m.ref.personId);
      return {
        cell: { x: g.cell.x, y: g.cell.y },
        pos: { x: g.pos.x, z: g.pos.z },
        members: men.map((m) => m.ref.personId),
        ...(riders.length > 0 ? { riders } : {}),
        ...(archers ? { archers } : {}),
        ...(disarmed.length > 0 ? { disarmed } : {}),
      };
    })
    .filter((g) => g.members.length > 0);
}

/** Fakta skupiny `p` výpravy `s` s hloučky `groups`. */
function presenceOf(s: JourneyState, p: JourneyParty, groups: PresenceGroup[]): PartyPresence {
  // vsi, jejichž brány kvůli výpravě zavřel správce (`stewardGatesStep` jiné výpravy na jejich mapě)
  const shutGates = (s.alarm?.villages ?? [])
    .filter((v) => v.gates !== undefined && v.gates.opened !== true)
    .map((v) => v.villageId);
  return {
    journeyId: s.id,
    partyId: p.id,
    playerId: s.playerId,
    houseId: s.houseId,
    villageId: s.home.villageId,
    fight: fightSeat(s, p),
    ...(p.joining ? { joining: { ...p.joining } } : {}),
    groups,
    home: structuredClone(s.home),
    ...(shutGates.length > 0 ? { shutGates } : {}),
    ...(s.traded?.length ? { traded: structuredClone(s.traded) } : {}),
  };
}

/**
 * Boj skupiny `p` a její strana: v boji jiné výpravy (`engaged` – napadená, nebo přijatá
 * k útočníkům), jinak vlastní boj výpravy (útočník); v žádném null. Skupina napadená jinde vlastní
 * boj opustila (A2 – `leaveFights`), takže `engaged` má přednost.
 */
export function fightSeat(s: JourneyState, p: JourneyParty): FightSeat | null {
  if (p.engaged) {
    const { journeyId, fightId } = p.engaged;
    return { journeyId, fightId, side: p.engaged.side ?? 'defend' };
  }
  const own = (s.fights ?? []).find(
    (f) => f.battle.outcome === 'ongoing' && f.parties.includes(p.id),
  );
  return own ? { journeyId: s.id, fightId: own.id, side: 'attack' } : null;
}
