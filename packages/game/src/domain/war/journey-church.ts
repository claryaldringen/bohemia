import { churchRoofed } from '../village/buildings/church-roof';
import { churchStock, type ChurchStock } from '../village/core/church-stores';
import { sameCell } from '../village/people/world-grid';
import { gridOf, MissingData, type TickContext, type TickOut } from './campaign-tick';
import { arrowStep } from './journey-arrows';
import { ladderStep } from './journey-church-ladder';
import { endAttack, mannedGroups } from './journey-fight';
import { houseReachable, loadGoods, plunderersIn } from './journey-plunder';
import { approachVillage, villageTargetOf } from './journey-raid';
import { atSite, menAtSite } from './journey-site';
import type {
  ChurchTarget,
  JourneyChurch,
  JourneyGroup,
  JourneyParty,
  JourneyState,
} from './journey-types';
import { WAR } from './rules-war';
import { hoursPerTick } from './ticks';

// Útok skupiny na kostel (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu
// 1–3, Úloha 4): skupina s cílem kostel (`ChurchTarget`) napřed jede nájezd na ves kostela
// (`approachVillage` nad `villageTargetOf` – jako Útok na dům, řádek 58; válku začne nájezd). Po
// vyhraném boji (`raided`) jdou hloučky ke dveřím; prázdný kostel (dveře nikdo nezavřel) – jak ke
// dveřím dojde první muž, lidé a vozy hloučků u dveří naráz naloží svíčky a víno kostela
// (`churchStock`; každý do `WAR.carryKg.man` u sebe, zbytek vozy – `loadGoods`), ves o ně přijde
// (`church-plunder`) a co nepobrali, shoří se střechou. Pak šindelovou střechu zapálí střelci (muži
// rodu s lukem) zápalnými šípy na střed hlavní lodi (`arrowStep` nad `ChurchTarget.roof`) – hned, jak
// první střelec stojí v dostřelu (Martin 9. 12. 2026: „… osmihodinové zapalování šindele také“).
// Dveře, ke kterým muži nedojdou (kostel za vodou), – šípy bez plenění, kostel shoří se vším. Bez
// střelce donese jeden hlouček žebřík z nejbližšího dosažitelného hustého lesa ke zdi kostela a v taktu
// příchodu střecha chytne (`ladderStep` – Úloha 5); bez lesa i bez střelce útok skončí. Ves dostane
// `church-fire` na následující den s tím, co v kostele zůstalo (`left`). Lidé smí do kostela vejít
// (Úloha 6 – `journey-inside.ts`), útok je zatím přehlíží – vykouření, dveře a boj u dveří přijdou
// s Úlohami 7–9; do té doby se každý kostel plení jako prázdný a `way` nerozhoduje (Rozhodnutí plánu 7
// – prázdný kostel vždy napřed vyplení), lidé uvnitř vyjdou, až kostel vyhoří (`settleInside`).
// Napadené kostely si výprava pamatuje (`JourneyState.churches`). Jen det-math.

/** Technická mez, ne pravidlo: šum plovoucí čárky – „nic“ se neodnáší ani nehlásí. */
const EPS = 1e-9;

/**
 * Útok na kostel (`fightTick` – skupina s cílem kostel mimo boj a mimo nájezd): ves z mapy zmizela,
 * kostel nestojí, už vyhořel, nebo ho výprava už zapálila – útok skončí bez události. Útočníci ves
 * ještě nedrží – nájezd na ves kostela (`approachVillage`: přiblížení, nový nájezd, nebo přidání
 * k běžícímu). Po vyhraném boji (`raided`) a mimo boj (`engaged` – napadená skupina stojí): dokud
 * kostel nevyplenili a ke dveřím se dá dojít (`houseReachable`), jdou hloučky ke dveřím
 * (`menAtSite`); je-li u nich muž, který plení (`plunderersIn`), v tom taktu kostel vyplení
 * (`plunderChurch`). Pak šípy (`arrowStep` na střed lodi): první střelec v dostřelu střechu zapálí
 * (`lightChurch` – shoří s tím, co v kostele zůstalo; nevypleněný se vším); bez střelce žebřík
 * z lesa (`ladderStep` – střecha chytne, když ho nosič donese ke zdi). Nejde-li ani jedno, nebo po
 * zapálení útok skončí. Mění stav na místě.
 */
export function approachChurch(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as ChurchTarget;
  const job = churchOf(s, t);
  if (job?.litDay !== undefined || !churchStands(s, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  if (!t.raided) {
    approachVillage(s, p, tick, ctx, out, villageTargetOf(t, t.name));
    return;
  }
  if (p.engaged !== undefined) return;
  let left: ChurchStock | undefined = job?.left;
  if (!job?.plundered && doorReachable(s, own, t, ctx)) {
    // prázdný kostel: muž u dveří – naložit, kolik unesou, zbytek shoří se střechou
    if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
    const at = own.filter((g) => atSite(g, t, WAR.burn.reachM)).map((g) => g.id);
    if (plunderersIn(s, at).length === 0) return;
    left = plunderChurch(s, t, at, ctx, out);
    markChurch(s, t, { plundered: true, left: { ...left } });
  }
  const grid = gridOf(t.cell, s.day, ctx);
  const shot = arrowStep(s, own, { cell: t.cell, pos: t.roof }, grid);
  if (shot === 'going') return;
  if (shot === 'lit') {
    lightChurch(s, t, out, left ?? churchStockOf(s, t, ctx), 'arrows');
    endAttack(s, p, out);
    return;
  }
  const climb = ladderStep(s, own, t, grid, hoursPerTick(ctx.world.clock));
  if (climb === 'going') return;
  if (climb === 'lit') lightChurch(s, t, out, left ?? churchStockOf(s, t, ctx), 'ladder');
  endAttack(s, p, out);
}

/**
 * Vyplenění prázdného kostela cíle `t` v den výpravy: lidé a vozy hloučků `groups` u dveří naloží
 * svíčky a víno kostela (`churchStock`), kolik unesou (`loadGoods` – každý do `WAR.carryKg.man`
 * u sebe, zbytek vozy; vosk váží jako jídlo); ves dostane `church-plunder` s odneseným na
 * následující den (nic neodnesli – žádná událost). Vrátí, co v kostele zůstalo (shoří se střechou).
 * Mutuje stav.
 */
export function plunderChurch(
  s: JourneyState,
  t: ChurchTarget,
  groups: readonly number[],
  ctx: TickContext,
  out: TickOut,
): ChurchStock {
  const stock = churchStockOf(s, t, ctx);
  const taken = loadGoods(s, stock, groups);
  if (taken.waxKg > EPS || taken.wineL > EPS) {
    out.events.push({
      villageId: t.villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'church-plunder',
        journeyId: s.id,
        churchId: t.churchId,
        waxKg: taken.waxKg,
        wineL: taken.wineL,
      },
    });
  }
  return {
    waxKg: Math.max(0, stock.waxKg - taken.waxKg),
    wineL: Math.max(0, stock.wineL - taken.wineL),
  };
}

/**
 * Střecha kostela cíle `t` chytla (`how` – zápalné šípy, nebo muž po žebříku z lesa): záznam
 * `churches` dostane `litDay` (den výpravy; šípy navíc `arrows`, žebřík zůstane v `ladder`) a ves
 * `church-fire` na následující den s `left` – svíčky a víno, které v kostele zůstaly (po plenění to,
 * co nepobrali; nevypleněný kostel celé zásoby), shoří se střechou. Útok na rod vsi tu není – válku začal nájezd. Mutuje stav.
 */
export function lightChurch(
  s: JourneyState,
  t: ChurchTarget,
  out: TickOut,
  left: ChurchStock,
  how: 'arrows' | 'ladder',
): void {
  markChurch(s, t, { litDay: s.day, ...(how === 'arrows' ? { arrows: true as const } : {}) });
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'church-fire', journeyId: s.id, churchId: t.churchId, left: { ...left } },
  });
}

/** Záznam výpravy o kostele cíle `t`; žádný – undefined. */
export function churchOf(s: JourneyState, t: ChurchTarget): JourneyChurch | undefined {
  return (s.churches ?? []).find((c) => c.villageId === t.villageId && c.churchId === t.churchId);
}

/** Zapíše do záznamu kostela cíle `t` pole `fields` (záznam chybí – založí ho). Mutuje stav. */
export function markChurch(
  s: JourneyState,
  t: ChurchTarget,
  fields: Omit<JourneyChurch, 'villageId' | 'churchId'>,
): void {
  const job = churchOf(s, t);
  if (job) Object.assign(job, fields);
  else (s.churches ??= []).push({ villageId: t.villageId, churchId: t.churchId, ...fields });
}

/** Svíčky a víno kostela cíle `t` v den výpravy (`churchStock`). */
function churchStockOf(s: JourneyState, t: ChurchTarget, ctx: TickContext): ChurchStock {
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  return churchStock(village, s.day, t.churchId);
}

/** Stojí ves cíle `t` na mapě a kostel ve vsi se střechou (`churchRoofed`) v den výpravy? */
function churchStands(s: JourneyState, t: ChurchTarget, ctx: TickContext): boolean {
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) return false;
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const church = village.churches?.find((c) => c.id === t.churchId);
  return church !== undefined && churchRoofed(church);
}

/**
 * Dojdou muži skupiny ke dveřím kostela cíle `t` (`houseReachable` z místa některého hloučku `own`
 * na mapě cíle)? Žádný hlouček na mapě cíle – ano (napřed k ní dojdou, `menAtSite`).
 */
function doorReachable(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  ctx: TickContext,
): boolean {
  const here = own.filter((g) => sameCell(g.cell, t.cell));
  if (here.length === 0) return true;
  const grid = gridOf(t.cell, s.day, ctx);
  return here.some((g) => houseReachable(grid, g.pos, t.pos));
}
