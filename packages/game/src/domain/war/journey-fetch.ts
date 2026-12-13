import { sameCell } from '../village/people/world-grid';
import { TRADE_GOODS } from '../village/trade/goods';
import type { VillageState } from '../village/types';
import type { WorldClock } from '../calendar';
import { joinCarts } from './journey-carts';
import { addHome, homeOf, memberKey } from './journey-homes';
import { newJourney, type NewJourney } from './journey';
import { onFoot, pickMessenger } from './journey-messenger';
import { orderParty, recruitMember, turnHome } from './journey-parties';
import { takeGoodsHere } from './journey-take';
import type {
  JourneyCartLoad,
  JourneyCommand,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
} from './journey-types';
import type { TickContext, TickOut } from './tick-context';
import type { CampaignVillage } from './war-types';
import type { CraftRaw, TradeGoods } from '../village/types';

// Výprava pro věci z vlastní vsi (plán Dobývání budov – Úloha 8; building-capture.md – Vybavení
// budovy, cesta 2; Rozhodnutí plánu 11): skupina výpravy (`JourneyParty.fetch`) z lidí a vozů vlastní
// vsi, kterou hráč neřídí (jako posla) – je vidět a dá se napadnout. Dojde k dvorci cílové vsi ve
// válce, naloží vybrané vybavení budov k dispozici (`takeGoodsHere`, zboží v pořadí `TRADE_GOODS`),
// kolik unese, a jde domů; mezitím mír nebo nic k dispozici – domů prázdná, napadená – po boji domů.

/**
 * Lidé výpravy pro věci – `n` volných lidí vsi v pořadí `pickMessenger` (pěšky; bez čísel `taken`);
 * nestačí-li, null.
 */
export function pickFetchCrew(
  state: VillageState,
  day: number,
  villageId: string,
  n: number,
  taken: ReadonlySet<number>,
): JourneyRecruit[] | null {
  const used = new Set(taken);
  const crew: JourneyRecruit[] = [];
  for (let i = 0; i < n; i++) {
    const next = pickMessenger(state, day, villageId, used);
    if (next === null) return null;
    const recruit = onFoot(next);
    used.add(recruit.ref.personId);
    crew.push(recruit);
  }
  return crew;
}

/** Co výprava pro věci nese a kam jde. */
export interface FetchStart {
  recruits: JourneyRecruit[];
  carts: JourneyCartLoad[];
  to: CampaignVillage;
  wants: TradeGoods;
  raw?: CraftRaw;
}

function fetchOf(
  start: Pick<FetchStart, 'to' | 'wants' | 'raw'>,
): NonNullable<JourneyParty['fetch']> {
  return {
    to: structuredClone(start.to),
    wants: structuredClone(start.wants),
    ...(start.raw ? { raw: structuredClone(start.raw) } : {}),
  };
}

/**
 * Nová výprava vsi jen s výpravou pro věci (`newJourney` se skupinou 0 a rozkazem Jdi k dvorci cílové
 * vsi, vozy jedou s ní).
 */
export function newFetchJourney(
  input: Omit<NewJourney, 'recruits' | 'order' | 'hunt' | 'carts'>,
  start: FetchStart,
  clock: WorldClock,
): JourneyState {
  const state = newJourney(
    {
      ...input,
      recruits: start.recruits,
      carts: start.carts,
      order: { kind: 'go', cell: { ...start.to.cell }, pos: { ...start.to.pos } },
    },
    clock,
  );
  const party = state.parties[0];
  if (party) party.fetch = fetchOf(start);
  return state;
}

/**
 * Nová skupina s `fetch` do běžící výpravy (příkaz `fetch`): lidé stojí doma v nové skupině (id z
 * `nextId`), vozy jedou s ní, rozkaz Jdi k dvorci cílové vsi (pochodem). Člověk, který už ve výpravě
 * je, nic nezmění.
 */
export function addFetch(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'fetch' }>,
  out: TickOut,
): void {
  const keys = new Set(s.members.map(memberKey));
  const recruits = command.recruits.filter((r) => !keys.has(memberKey(r)));
  if (recruits.length === 0) {
    // druhé doručení téhož záměru: vozy, které výprava nemá, jsou zase doma (lidé už ve výpravě jsou)
    const known = new Set((s.carts ?? []).map((c) => c.cartId));
    const lost = command.carts.filter((c) => !known.has(c.cartId)).map((c) => c.cartId);
    const villageId = command.recruits[0]?.ref.villageId;
    if (lost.length > 0 && villageId !== undefined) {
      out.events.push({
        villageId,
        day: s.day + 1,
        ref: `journey:${s.id}:fetch-carts:${lost.join(',')}`,
        body: { kind: 'away-ends', refId: s.id, untilDay: s.day + 1, personIds: [], cartIds: lost },
      });
    }
    return;
  }
  addHome(s, command.home);
  const home = homeOf(s, recruits[0]!.ref.villageId);
  const party: JourneyParty = {
    id: s.nextId++,
    phase: 'out',
    arrivedTick: null,
    fetch: fetchOf(command),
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
  for (const r of recruits) s.members.push(recruitMember(r, group));
  joinCarts(s, command.carts, group);
  orderParty(
    s,
    party,
    { kind: 'go', cell: { ...command.to.cell }, pos: { ...command.to.pos } },
    home,
  );
}

/**
 * Výprava pro věci po pohybu předchozího taktu: napadená nic nenaloží (`loaded`), po boji jde domů;
 * skupina, která došla na mapu cíle k dvorci (všechny její hlouček stojí u cíle), naloží vybrané
 * (`takeGoodsHere` – pořadí `TRADE_GOODS`, jen budovy k dispozici, co unese), `loaded` a `turnHome`
 * (mír, nic k dispozici ani místo – domů prázdná). Mapa, ves nebo rod vsi nenačtené – `MissingData`.
 */
export function fetchTick(s: JourneyState, ctx: TickContext, out: TickOut): void {
  for (const party of s.parties) {
    const f = party.fetch;
    if (!f) continue;
    if (party.engaged !== undefined) {
      f.loaded = true;
      continue;
    }
    if (party.phase !== 'out') continue;
    if (f.loaded) {
      turnHome(s, party);
      continue;
    }
    const groups = s.groups.filter((g) => g.party === party.id);
    if (groups.length === 0 || !groups.every((g) => g.arrived && sameCell(g.cell, f.to.cell))) {
      continue;
    }
    takeGoodsHere(
      s,
      groups.map((g) => g.id),
      f.to.villageId,
      { goods: f.wants, ...(f.raw ? { raw: f.raw } : {}) },
      TRADE_GOODS,
      ctx,
      out,
    );
    f.loaded = true;
    turnHome(s, party);
  }
}
