import { gateUsable } from '../village/fortification';
import type { AttackedStructureRef } from '../village/types';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { TickOut } from './tick-context';
import { stewardGatesShut } from './alarm-gates';
import { endAttack } from './journey-fight';
import type {
  JourneyBreach,
  JourneyFelled,
  JourneyGroup,
  JourneyParty,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { sendGroup } from './movement';
import { dist2 } from './orders';
import { breachFortification } from './raid-apply';
import type { SeenCell, SeenPart } from './seen';

// Útok skupiny na stavbu (groups.md – Rozhodnutí Martina 31–35): společné části útoku na most
// (`journey-bridge.ts`) a na dřevěnou stavbu (`journey-burn.ts`) – přiblížení mužů k místu práce
// a co výprava na mapě zničila dřív, než se to ves dozví (`journeyWrecks`): ves dostane událost až
// následující herní den, pohled scény útočníka i vlastníka zánik a požár bere hned ze stavu výpravy.
// Jen det-math.

/** Místo práce útoku na stavbu – mapa a bod. */
export interface SiteTarget {
  cell: GridCell;
  pos: Pos;
}

/** Stojí hlouček `g` u místa `t` (na jeho mapě do `reachM`)? */
export function atSite(g: JourneyGroup, t: SiteTarget, reachM: number): boolean {
  return sameCell(g.cell, t.cell) && dist2(g.pos, t.pos) <= reachM * reachM;
}

/**
 * Muži skupiny `p` u místa práce `t`: hloučky `own` mimo dosah `reachM` jdou k němu; nedojde-li
 * žádný (všechny stojí v cíli mimo dosah) – útok skončí (`endAttack`). Vrátí počet živých
 * nezraněných mužů hloučků u místa (0 – dnes nikdo nepracuje).
 */
export function menAtSite(
  s: JourneyState,
  p: JourneyParty,
  own: readonly JourneyGroup[],
  t: SiteTarget,
  reachM: number,
  out: TickOut,
): number {
  const sent = (g: JourneyGroup): boolean =>
    g.goal !== null && sameCell(g.goal.cell, t.cell) && samePos(g.orderedPos ?? g.goal.pos, t.pos);
  const at = own.filter((g) => atSite(g, t, reachM));
  for (const g of own) {
    if (!atSite(g, t, reachM) && !sent(g)) {
      sendGroup(g, { cell: { ...t.cell }, pos: { ...t.pos } });
    }
  }
  if (at.length === 0) {
    // k místu se nedá dojít (hloučky stojí v cíli mimo dosah)
    if (own.every((g) => sent(g) && g.arrived)) endAttack(s, p, out);
    return 0;
  }
  const groups = new Set(at.map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && !m.wounded && groups.has(m.group)).length;
}

/**
 * Přeseknuté mosty (id) a zapálená obydlí (id a den zapálení) – `journeyWrecks`; `churches` – kostely
 * se zapálenou střechou (id a den zapálení; plán 2026-12-10-church-attack, Úloha 10), žádný – chybí.
 */
export interface JourneyWrecks {
  bridges: number[];
  burning: { id: number; day: number }[];
  churches?: { id: number; day: number }[];
  /** Ohrady zapálené útokem (`structureFires`; id a den zapálení), žádné – chybí. */
  structures?: { ref: AttackedStructureRef; day: number }[];
  /** Průlomy opevnění z bojů nájezdů (`breaches` výpravy), žádné – chybí. */
  breaches?: JourneyBreach[];
  /** Podetnuté modly a svatyně (`felled` výpravy), žádné – chybí. */
  felled?: JourneyFelled[];
  /**
   * Brány vsi zavřel správce při varování výpravy a ves to ještě nemusí vědět
   * (`stewardGatesShut`; fortifications.md – Kdo zavírá bránu); jinak chybí.
   */
  gatesShut?: true;
}

/**
 * Co výprava `s` ve vsi `villageId` zničila a ves to ještě nemusí vědět (událost dostane až
 * následující herní den): přeseknuté mosty (`bridgeCuts` – `fell`), zapálené stavby (`burns` –
 * `lit`) a kostely (`churches` – `litDay`; jen do dne po zapálení – pak už hoří, nebo leží, podle
 * stavu vsi). Pohled scény je bere hned – nikdo nesmí vidět stát stavbu, která už padla nebo hoří.
 */
export function journeyWrecks(s: JourneyState, villageId: string): JourneyWrecks {
  const bridges = (s.bridgeCuts ?? [])
    .filter((c) => c.fell && c.villageId === villageId)
    .map((c) => c.bridgeId);
  const burning = (s.burns ?? [])
    .filter((b) => b.villageId === villageId && b.litDay !== undefined && s.day <= b.litDay + 1)
    .map((b) => ({ id: b.dwellingId, day: b.litDay! }));
  const churches = (s.churches ?? [])
    .filter((c) => c.villageId === villageId && c.litDay !== undefined && s.day <= c.litDay + 1)
    .map((c) => ({ id: c.churchId, day: c.litDay! }));
  const structures = (s.structureFires ?? [])
    .filter((f) => f.villageId === villageId && s.day <= f.litDay + 1)
    .map((f) => ({ ref: f.ref, day: f.litDay }));
  const breaches = (s.breaches ?? []).filter(
    (b) => b.villageId === villageId && s.day <= b.day + 1,
  );
  const felled = (s.felled ?? []).filter((f) => f.villageId === villageId && s.day <= f.day + 1);
  const gatesShut = stewardGatesShut(s.alarm, villageId, s.day);
  return {
    bridges,
    burning,
    ...(churches.length > 0 ? { churches } : {}),
    ...(structures.length > 0 ? { structures } : {}),
    ...(breaches.length > 0 ? { breaches } : {}),
    ...(felled.length > 0 ? { felled } : {}),
    ...(gatesShut ? { gatesShut: true as const } : {}),
  };
}

/**
 * Znalost mapy `seen` se zničeným od výpravy (`journeyWrecks`): přeseknutý most má `gone: 'cut'`,
 * zapálené obydlí `burning`, dostavěný kostel se zapálenou střechou `roofFire` (den zapálení; plán
 * 2026-12-10-church-attack – vyhořelý, o kterém ves už ví, ne), opevnění brány zavřené správcem
 * (`gatesShut` – použitelné otevřené dostanou `closed: 'steward'`, jako událost `steward-gates`).
 * Mění jen viděné stavby; nezměnilo-li se nic, vrátí `seen` (týž objekt).
 */
export function seenWithWrecks(seen: SeenCell, wrecks: JourneyWrecks): SeenCell {
  const churches = wrecks.churches ?? [];
  const structures = wrecks.structures ?? [];
  const breaches = wrecks.breaches ?? [];
  const felled = wrecks.felled ?? [];
  if (
    wrecks.bridges.length === 0 &&
    wrecks.burning.length === 0 &&
    churches.length === 0 &&
    structures.length === 0 &&
    breaches.length === 0 &&
    felled.length === 0 &&
    !wrecks.gatesShut
  ) {
    return seen;
  }
  let changed = false;
  const parts = seen.parts.map((p): SeenPart => {
    const d = p.data;
    if (d.kind === 'bridge' && d.gone === undefined && wrecks.bridges.includes(d.id)) {
      changed = true;
      return { ...p, data: { ...d, gone: 'cut' } };
    }
    const lit = d.kind === 'dwelling' ? wrecks.burning.find((b) => b.id === d.id) : undefined;
    if (d.kind === 'dwelling' && d.burning === undefined && lit) {
      changed = true;
      // den záznamu = den zapálení (scéna podle něj kreslí požár)
      return { ...p, day: Math.max(p.day, lit.day), data: { ...d, burning: true } };
    }
    const roof = d.kind === 'church' ? churches.find((c) => c.id === d.id) : undefined;
    if (
      d.kind === 'church' &&
      roof &&
      d.built &&
      d.roofBurnedDay === undefined &&
      d.roofFire === undefined
    ) {
      changed = true;
      return { ...p, day: Math.max(p.day, roof.day), data: { ...d, roofFire: roof.day } };
    }
    const fire =
      d.kind === 'pen'
        ? structures.find((f) => f.ref.structure === 'pen' && f.ref.id === d.id)
        : undefined;
    if (d.kind === 'pen' && d.burning === undefined && fire) {
      changed = true;
      return { ...p, day: Math.max(p.day, fire.day), data: { ...d, burning: true } };
    }
    // podetnutá modla leží hned jako zbytek (ves se to dozví další den)
    if (d.kind === 'sacred' && d.built && felled.some((f) => f.ref.id === d.id)) {
      changed = true;
      return {
        ...p,
        data: { kind: 'sacredRuin', id: d.id, type: d.type, position: d.position, overgrowth: 0 },
      };
    }
    if (d.kind === 'fortification') {
      const mine = breaches.filter((b) => b.fortificationId === d.fort.id);
      const shut = wrecks.gatesShut === true && d.fort.gates.some((g) => openUsable(d.fort, g));
      if (mine.length === 0 && !shut) return p;
      const fort = structuredClone(d.fort);
      let hit = false;
      for (const b of mine) if (breachFortification(fort, b.day, b)) hit = true;
      if (shut) {
        for (const g of fort.gates) if (openUsable(fort, g)) g.closed = 'steward';
        hit = true;
      }
      if (!hit) return p;
      changed = true;
      return { ...p, data: { ...d, fort } };
    }
    return p;
  });
  return changed ? { ...seen, parts } : seen;
}

/** Otevřená brána, kterou správce zavře (`withGatesShut` – stojí na postaveném dílu). */
function openUsable(
  fort: Parameters<typeof gateUsable>[0],
  gate: Parameters<typeof gateUsable>[1],
): boolean {
  return gate.closed === undefined && gateUsable(fort, gate);
}

function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.z === b.z;
}
