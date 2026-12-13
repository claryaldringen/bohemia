import { churchRoofed } from '../village/buildings/church-roof';
import { churchStock, type ChurchStock } from '../village/core/church-stores';
import { sameCell, type GridCell } from '../village/people/world-grid';
import { gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import { goneFromBuilding } from './building-access';
import { arrowStep, inBowRange, isBowman } from './journey-arrows';
import { doorStep } from './journey-church-door';
import { ladderStep } from './journey-church-ladder';
import { approach, endAttack, mannedGroups, openDoorFight } from './journey-fight';
import { churchGroupsIn, outsidePresences } from './journey-inside';
import { sameTarget } from './journey-parties';
import { houseReachable, loadGoods, plunderersIn } from './journey-plunder';
import { approachVillage, villageTargetOf } from './journey-raid';
import { atSite, menAtSite } from './journey-site';
import type {
  ChurchTarget,
  JourneyChurch,
  JourneyGroup,
  JourneyLadder,
  JourneyParty,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from './journey-types';
import type { Pos } from './march-grid';
import { dist2 } from './orders';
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
// (Úloha 6 – `journey-inside.ts`): kostel s lidmi jiných výprav uvnitř (fakta `churchGroupsIn`) má
// zavřené dveře. Útok na střechu (`way: 'roof'` – Otázka 2) ho nevyplení a střechu rovnou zapálí,
// svíčky a víno shoří celé; útok na zeď či dveře (`way: 'door'`) napřed vyrazí dveře jako bránu
// palisády (`doorStep` – Úloha 8; Rozhodnutí plánu 5), pak boj u dveří s lidmi v kostele
// (`openDoorFight` – Úloha 9; Rozhodnutí plánu 6 – fronta `church-door-fight.ts`): vyhrají-li
// útočníci, skupina je poražená (`JourneyChurch.beaten`) a kostel se plení a zapálí jako prázdný
// (kdo v něm zůstal – ranění –, dostane kouř); prohrají-li, jdou domů. Odejdou-li lidé z kostela,
// plení a zapálí se jako prázdný.
// Nedojdou-li muži ke dveřím (kostel za vodou), střecha se rovnou zapálí. Hořící střecha je vyžene
// ven (Úloha 7; Rozhodnutí plánu 8): v taktu zapálení si výprava zapíše jejich skupiny
// (`JourneyChurch.defenders`) a jejich výpravám pošle záměr `smoke-out` – vyjdou dveřmi v taktu
// doručení, nikdo neuhoří (`smokeOut`). Útok pak přejde na první z nich, která stojí venku (Útok na
// skupinu – `approach`): ozbrojení se brání, neozbrojení se po dostižení vzdají (groups.md, řádek
// 43). Napadené kostely si výprava pamatuje (`JourneyState.churches`). Jen det-math.

/** Technická mez, ne pravidlo: šum plovoucí čárky – „nic“ se neodnáší ani nehlásí. */
const EPS = 1e-9;

/**
 * Útok na kostel (`fightTick` – skupina s cílem kostel mimo boj a mimo nájezd): výprava kostel už
 * zapálila – lidé, kteří v něm byli, dostanou útok, až vyjdou (`afterFire`). Ves z mapy zmizela,
 * kostel nestojí nebo už vyhořel – útok skončí bez události. Útočníci ves ještě nedrží – nájezd na ves
 * kostela (`approachVillage`: přiblížení, nový nájezd, nebo přidání k běžícímu). Po vyhraném boji
 * (`raided`) a mimo boj (`engaged` – napadená skupina stojí): jsou-li v kostele lidé jiných výprav
 * (`defendersIn` bez poražených u dveří – `beaten`), útok `way: 'door'` a ke dveřím se dá dojít, jdou
 * hloučky ke dveřím a vyrážejí je (`breakDoor`); vyražené – boj u dveří s první z nich
 * (`fightAtDoor`). Jinak dokud je kostel prázdný,
 * nevyplenili ho a ke dveřím se dá dojít (`houseReachable`), jdou hloučky ke dveřím (`menAtSite`);
 * je-li u nich muž, který plení (`plunderersIn`), v tom taktu kostel vyplení (`plunderChurch`).
 * Pak šípy (`arrowStep` na střed lodi): první střelec v dostřelu střechu zapálí (`lightChurch` –
 * shoří s tím, co v kostele zůstalo; nevypleněný se vším; lidem uvnitř `smoke-out`); bez střelce
 * žebřík z lesa (`ladderStep` – střecha chytne, když ho nosič donese ke zdi). Nejde-li ani jedno,
 * nebo po zapálení prázdného kostela útok skončí. Mění stav na místě.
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
  if (job?.litDay !== undefined) {
    afterFire(s, p, t, job, tick, ctx, out);
    return;
  }
  if (!churchStands(s, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  if (!t.raided) {
    approachVillage(s, p, tick, ctx, out, villageTargetOf(t, t.name));
    return;
  }
  if (p.engaged !== undefined) return;
  if (t.mode === 'enter') {
    enterChurch(s, p, own, t, job, tick, ctx, out);
    return;
  }
  // lidé v kostele – dveře jsou zavřené: útok na zeď či dveře je napřed vyrazí, na střechu zapálí;
  // poražení u dveří (`beaten`) se nepočítají – kdo z nich zůstal (ranění), dostane jen kouř
  const present = defendersIn(s, t, ctx);
  const inside = present.filter((d) => !(job?.beaten ?? []).some((x) => sameTarget(x, d)));
  const byDoor = t.mode === undefined && t.way === 'door';
  if (inside.length > 0 && byDoor && doorReachable(s, own, t, ctx)) {
    if (!job?.doorBroken) breakDoor(s, p, own, t, ctx, out);
    else fightAtDoor(s, p, own, t, inside[0]!, tick, ctx, out);
    return;
  }
  let left: ChurchStock | undefined = job?.left;
  if (t.mode === 'burn') left = burnLeft(s, t, ctx);
  else if (inside.length === 0 && !job?.plundered && doorReachable(s, own, t, ctx)) {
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
  let how: 'arrows' | 'ladder' | null = shot === 'lit' ? 'arrows' : null;
  if (how === null) {
    const climb = ladderStep(s, own, t, grid, hoursPerTick(ctx.world.clock));
    if (climb === 'going') return;
    if (climb === 'lit') how = 'ladder';
  }
  if (how !== null) lightChurch(s, t, out, left ?? churchStockOf(s, t, ctx), how, present);
  // lidé uvnitř – útok počká, až vyjdou (`afterFire`)
  if (how === null || present.length === 0) endAttack(s, p, out);
}

/**
 * Útok bez Ctrl (`mode: 'enter'`; plán Dobývání budov – Úloha 3): lidé v kostele (bez poražených
 * u dveří) – vyrazit dveře a boj u dveří jako dřív; ke dveřím se nedá dojít – útok skončí bez
 * události. Kostel prázdný nebo po výhře u dveří: muži dojdou ke dveřím a útok skončí – nic se
 * nenaloží ani nezapálí. Mění stav na místě.
 */
function enterChurch(
  s: JourneyState,
  p: JourneyParty,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  job: JourneyChurch | undefined,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (!doorReachable(s, own, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  const inside = defendersIn(s, t, ctx).filter(
    (d) => !(job?.beaten ?? []).some((x) => sameTarget(x, d)),
  );
  if (inside.length > 0) {
    if (!job?.doorBroken) breakDoor(s, p, own, t, ctx, out);
    else fightAtDoor(s, p, own, t, inside[0]!, tick, ctx, out);
    return;
  }
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  const at = own.filter((g) => atSite(g, t, WAR.burn.reachM)).map((g) => g.id);
  if (plunderersIn(s, at).length === 0) return;
  endAttack(s, p, out);
}

/**
 * Svíčky a víno kostela cíle `t`, které shoří při Útoku s Ctrl: zásoby kostela (`churchStock`) minus
 * to, co výprava z kostela už vzala a ves o tom ještě neví (`goneFromBuilding`).
 */
function burnLeft(s: JourneyState, t: ChurchTarget, ctx: TickContext): ChurchStock {
  const stock = churchStockOf(s, t, ctx);
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const gone = goneFromBuilding(s, t.villageId, village, { kind: 'church', churchId: t.churchId });
  return {
    waxKg: Math.max(0, stock.waxKg - (gone.wax ?? 0)),
    wineL: Math.max(0, stock.wineL - (gone.wine ?? 0)),
  };
}

/**
 * Zavřené dveře kostela cíle `t` (lidé uvnitř, útok `way: 'door'`; Rozhodnutí plánu 5): hloučky
 * `own` jdou ke dveřím (`menAtSite`, `WAR.burn.reachM` – jako plenění); stojí-li u nich někdo,
 * výprava si kostel zapíše (`JourneyChurch.doorManHours`) a muži u dveří pracují (`doorStep` – po
 * taktech, nejvýš `FORTIFICATIONS.assault.maxMen`). Mění stav na místě.
 */
function breakDoor(
  s: JourneyState,
  p: JourneyParty,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  ctx: TickContext,
  out: TickOut,
): void {
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  const known = churchOf(s, t);
  markChurch(s, t, { doorManHours: known?.doorManHours ?? 0 });
  doorStep(s, own, t, churchOf(s, t)!, hoursPerTick(ctx.world.clock));
}

/**
 * Boj u vyražených dveří kostela cíle `t` se skupinou `d` z kostela (Rozhodnutí plánu 6, Úloha 9):
 * hloučky `own` jdou ke dveřím (`menAtSite`); stojí-li tam někdo, otevře se boj u dveří
 * (`openDoorFight` – lidé skupiny z faktů mapy, fronta `doorQueue`). Bojuje-li skupina v boji jiné
 * výpravy, útočníci počkají u dveří. Nikdo z lidí v kostele nemůže bojovat (ranění) – skupina je
 * poražená (`beaten`; v dalším taktu kořist a zapálení); útočníci nemají nikoho k boji – útok
 * skončí. Mění stav na místě.
 */
function fightAtDoor(
  s: JourneyState,
  p: JourneyParty,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  d: PartyTarget,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  const x = churchGroupsIn(factsOn(t.cell, ctx), t.villageId, t.churchId).find((y) =>
    sameTarget(y, d),
  );
  if (x === undefined || (x.fight !== null && x.fight.journeyId !== s.id)) return;
  const door = { villageId: t.villageId, churchId: t.churchId, at: { ...t.pos } };
  const start = openDoorFight(s, p, d, t.cell, x, door, tick, ctx, out);
  if (start === 'no-defenders') {
    const job = churchOf(s, t)!;
    (job.beaten ??= []).push({ ...d });
  } else if (start === 'no-attackers') endAttack(s, p, out);
}

/**
 * Po zapálení (Rozhodnutí plánu 8): první skupina z `JourneyChurch.defenders`, která podle faktů mapy
 * stojí venku s lidmi na mapě kostela, je nový cíl – Útok na skupinu (`approach` v tomto taktu:
 * v dohledu boj, jinak k ní jdou); ozbrojení se brání, neozbrojení se po dostižení vzdají (groups.md,
 * řádek 43 – `yield.ts`). Je-li některá ještě v kostele (`smoke-out` k ní nedošel), útok počká; nikdo
 * uvnitř ani venku (výprava skončila, odešli z mapy) – útok skončí. Starší bod bez `defenders` – útok
 * skončí jako dřív.
 */
function afterFire(
  s: JourneyState,
  p: JourneyParty,
  t: ChurchTarget,
  job: JourneyChurch,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const defenders = job.defenders ?? [];
  const facts = defenders.length > 0 ? factsOn(t.cell, ctx) : [];
  const outside = outsidePresences(facts).filter((x) =>
    x.groups.some((g) => sameCell(g.cell, t.cell) && g.members.length > 0),
  );
  const next = defenders.find((d) => outside.some((x) => sameTarget(x, d)));
  if (next !== undefined) {
    p.attack = { ...next };
    approach(s, p, tick, ctx, out);
    return;
  }
  const inside = churchGroupsIn(facts, t.villageId, t.churchId);
  if (!defenders.some((d) => inside.some((x) => sameTarget(x, d)))) endAttack(s, p, out);
}

/**
 * Skupiny jiných výprav v kostele cíle `t` podle faktů mapy (`churchGroupsIn`) jako cíle Útoku na
 * skupinu, každá jednou (pořadí z fakt). Vlastní výprava se nepočítá – kostel cizí vsi.
 */
function defendersIn(s: JourneyState, t: ChurchTarget, ctx: TickContext): PartyTarget[] {
  const found: PartyTarget[] = [];
  for (const x of churchGroupsIn(factsOn(t.cell, ctx), t.villageId, t.churchId)) {
    if (x.journeyId === s.id || found.some((d) => sameTarget(d, x))) continue;
    const { journeyId, partyId, playerId, houseId, villageId } = x;
    found.push({ kind: 'party', journeyId, partyId, playerId, houseId, villageId });
  }
  return found;
}

/** Fakta skupin výprav na mapě `cell` (i v kostele); svět bez dotazu – žádné, nenačtené – `MissingData`. */
function factsOn(cell: GridCell, ctx: TickContext): readonly PartyPresence[] {
  const on = ctx.world.partiesOn;
  if (on === undefined) return [];
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return found;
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
 * `churches` dostane `litDay` (den výpravy; šípy navíc `arrows`, žebřík zůstane v `ladder`; místo
 * kostela `at` pro pohled – `churchWorkAt`) a ves
 * `church-fire` na následující den s `left` – svíčky a víno, které v kostele zůstaly (po plenění to,
 * co nepobrali; nevypleněný kostel celé zásoby), shoří se střechou. Skupiny jiných výprav v kostele
 * (`inside` – Úloha 7) se zapíší do `defenders` a každá jejich výprava dostane jednou záměr
 * `smoke-out` s taktem zapálení – vyjdou dveřmi. Útok na rod vsi tu není – válku začal nájezd.
 * Mutuje stav.
 */
export function lightChurch(
  s: JourneyState,
  t: ChurchTarget,
  out: TickOut,
  left: ChurchStock,
  how: 'arrows' | 'ladder',
  inside: readonly PartyTarget[] = [],
): void {
  markChurch(s, t, {
    litDay: s.day,
    ...(how === 'arrows' ? { arrows: true as const } : {}),
    at: { cell: { ...t.cell }, door: { ...t.pos }, roof: { ...t.roof } },
    ...(inside.length > 0 ? { defenders: inside.map((d) => ({ ...d })) } : {}),
  });
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'church-fire', journeyId: s.id, churchId: t.churchId, left: { ...left } },
  });
  const journeys = [...new Set(inside.map((d) => d.journeyId))];
  for (const journeyId of journeys) {
    (out.fightCommands ??= []).push({
      journeyId,
      tick: s.tick,
      body: { kind: 'smoke-out', villageId: t.villageId, churchId: t.churchId },
    });
  }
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

/**
 * Co muži hloučku u napadeného kostela dělají (pohled pro scénu – plán 2026-12-10-church-attack,
 * Úloha 10; `at` – místo práce, `roof` – střed hlavní lodi): `door` – vyrážejí zavřené dveře (`at`
 * dveře); `ladder` – nosič žebříku jde k lesu (`fetch`) a vyrábí ho u něj (`make`; `at` okraj lesa),
 * nese ho ke zdi (`carry`) a dnes po něm zapálil střechu (`up` – žebřík u zdi a muž na střeše; `at`
 * dveře, scéna opře žebřík o zeď nejblíž nosiči); `arrows` – střelci (`archers`) dnes zapálili
 * střechu zápalnými šípy (`at` střed lodi).
 */
export type ChurchAttackWork =
  | { kind: 'door'; at: Pos; roof: Pos }
  | { kind: 'ladder'; phase: JourneyLadder['phase'] | 'up'; at: Pos; roof: Pos }
  | { kind: 'arrows'; at: Pos; roof: Pos; archers: number };

/**
 * Práce hloučku `g` u kostela (jako `buildingBurnAt` u domu; hra nic nepočítá, jen čte stav výpravy):
 * v den zapálení (`JourneyChurch.litDay` se zapsaným místem `at` – i po konci útoku) šípy, stojí-li
 * hlouček s lidmi s lukem (`isBowman`) v dostřelu od středu lodi (`inBowRange`), a žebřík u zdi, stojí-li
 * nosič (`ladder.groupId`) u dveří do `WAR.burn.reachM`. Před zapálením podle útoku skupiny na kostel
 * (`raided`): nosič žebříku se schopným mužem (`plunderersIn`) na mapě kostela – fáze žebříku; hlouček
 * se schopným mužem u zavřených dveří, na kterých se pracuje (`doorManHours`, ještě ne `doorBroken`
 * – pak boj u dveří) – dveře. Jinak null.
 */
export function churchWorkAt(s: JourneyState, g: JourneyGroup): ChurchAttackWork | null {
  const reach2 = WAR.burn.reachM * WAR.burn.reachM;
  for (const c of s.churches ?? []) {
    const at = c.at;
    if (c.litDay !== s.day || !at || !sameCell(at.cell, g.cell)) continue;
    const roof = { ...at.roof };
    if (c.arrows) {
      const archers = inBowRange(g.pos, at.roof)
        ? s.members.filter((m) => isBowman(m) && m.group === g.id).length
        : 0;
      if (archers > 0) return { kind: 'arrows', at: { ...at.roof }, roof, archers };
    } else if (c.ladder?.groupId === g.id && dist2(g.pos, at.door) <= reach2) {
      return { kind: 'ladder', phase: 'up', at: { ...at.door }, roof };
    }
  }
  const t = s.parties.find((p) => p.id === g.party)?.attack;
  if (t?.kind !== 'church' || !t.raided || !sameCell(g.cell, t.cell)) return null;
  const job = churchOf(s, t);
  if (job === undefined || job.litDay !== undefined) return null;
  if (plunderersIn(s, [g.id]).length === 0) return null;
  const roof = { ...t.roof };
  const ladder = job.ladder;
  if (ladder?.groupId === g.id) {
    const at = ladder.phase === 'carry' ? t.pos : ladder.forest;
    return { kind: 'ladder', phase: ladder.phase, at: { x: at.x, z: at.z }, roof };
  }
  if (job.doorManHours === undefined || job.doorBroken || !atSite(g, t, WAR.burn.reachM)) {
    return null;
  }
  return { kind: 'door', at: { x: t.pos.x, z: t.pos.z }, roof };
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
