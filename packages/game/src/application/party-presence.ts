import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import {
  strayHerdsIn,
  upgradeJourney,
  type FightSeat,
  type JourneyParty,
  type JourneyState,
  type PartyPresence,
  type PartyRider,
  type StrayHerd,
} from '../domain/war';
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
 * (groups.md, bod 30; Úloha A6).
 */
export function presencesIn(s: JourneyState, cell: GridCell): PartyPresence[] {
  if (s.phase === 'done' || s.localGrid) return [];
  const out: PartyPresence[] = [];
  for (const p of s.parties) {
    // hlouček v budově (dům, hustý les) nikdo nevidí ani nenapadne (groups.md, řádek 45)
    const groups = s.groups
      .filter((g) => g.party === p.id && g.inside === undefined && sameCell(g.cell, cell))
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
        return {
          cell: { x: g.cell.x, y: g.cell.y },
          pos: { x: g.pos.x, z: g.pos.z },
          members: men.map((m) => m.ref.personId),
          ...(riders.length > 0 ? { riders } : {}),
        };
      })
      .filter((g) => g.members.length > 0);
    if (groups.length === 0) continue;
    out.push({
      journeyId: s.id,
      partyId: p.id,
      playerId: s.playerId,
      houseId: s.houseId,
      villageId: s.home.villageId,
      fight: fightSeat(s, p),
      ...(p.joining ? { joining: { ...p.joining } } : {}),
      groups,
      home: structuredClone(s.home),
    });
  }
  return out;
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
