import type { Landscape } from '../landscape';
import { villageEnclosure } from './fort-enclosure';
import { stewardShutGates } from './alarm-gates';
import { villageGate } from '../village/people/departure';
import type { VillageState } from '../village/types';
import {
  alarmCellOf,
  alarmEnded,
  alarmOwnGates,
  alarmVillage,
  armyEyes,
  isWarned,
  refugeHosts,
  type AlarmIntentBody,
} from './alarm';
import type { AlarmVillage } from './alarm-types';
import { gridOf, MissingData, sameCell } from './tick-context';
import type { OwnGates, TickContext, TickOut } from './tick-context';
import type { CampaignPlace } from './war-types';
import { memberStrength, type RaidHost } from './raid-host';
import { alarmTaken, departFlight, withoutTaken } from './evacuation';
import { defenderRoster } from './defenders';
import { stewardDefends } from './flight';
import { lordHomeAt } from './lord-home';
import { sendMessenger, warnDomain } from './messenger';
import {
  refugeHostOf,
  refugeOptions,
  stewardAlarmChoice,
  type RefugeOptions,
} from './refuge-choice';
import { WAR } from './rules-war';
import { absentTicks } from './ticks';

// Kdo za varovanou ves rozhoduje (war.md – Hráč ve vsi a mimo ni; Varování, poslové a útěk do
// hradiště; plán 2026-11-14 – Rozhodnutí plánu 3, Úloha 5b). Martin 14. 11. 2026: „Pokud je ve
// vesnici, tak … je na něm, jak zorganizuje obranu, či evakuaci. Pokud ve vesnici není, vesničané
// se zachovají podle nastavení.“ a „Pokud je hráč ve své vesnici, tak jí ovládá.“ Vsi NPC rodů
// a vsi, kde vojvoda není doma, rozhodnou pravidlem správce hned (lhůta hráče odpadá); ves
// s vojvodou doma – i se zapnutým správcem – se zeptá, zda je hráč u hry (`askedTick` – worker
// odpoví záměrem `alarm-presence`), a rozhoduje hráč, dokud u hry je – bez přítomnosti déle než
// 1 herní den (`absentTicks`) rozhodne správce. Ves, která na hráče čekala, rozhodne nastavení jen,
// dokud jí vojsko hrozí (`armyThreatens` – Ruling 9). Vzdáním vojvody varování vsi končí
// (`alarmEnded`). Pravidlo
// (`stewardAlarmChoice`; groups.md, řádek 53 – postoj vsi je zrušený, řádek 52): má-li ves aspoň
// 1,5× sílu nepřítele, brání se a do lesa jdou jen neozbrojení s dobytkem; jinak posel do hradiště pána, jde-li
// (vesničan pěšky, bez vesničana muž rodu – Martin 9. 11. 2026 „Ano“), a bez vlastního útočiště
// lidé do hradiště „se vším“, stihnou-li to, jinak do lesa. Totéž hradiště pro posly do vsí své
// domény (od příchodu posla vsi).

/**
 * Rozhodnutí za vsi ve varování v taktu `tick` (po spatření a poslech – campaignTick (zrušené tažení)): ves, která
 * o vojsku ví a za kterou ještě nerozhodl správce, se zařídí podle `deciderOf` – správce rozhodne
 * pravidlem, hráč nic, 'ask' zapíše dotaz na přítomnost. Ves, kde už volil hráč
 * (`decided: 'player'`), převezme správce, když za ni teď rozhoduje nastavení (`playerLeft` –
 * vojvoda vyběhl jako posel, odjel, je v zajetí, nebo hráč není u hry), dokud jsou lidé doma.
 * Hradiště hráče (NPC hradiště – `hillfortHeard` v `messenger.ts`), ke kterému doběhl posel vsi
 * a které posly do domény ještě nerozeslalo, se zařídí podle téhož pravidla. Ves, kterou posel
 * správce právě varoval, rozhodne v témž taktu. Správce rozhoduje jednou – i když pravidlo nic
 * nepustí. Ves, jejíž varování skončilo vzdáním vojvody (`alarmEnded`), už nerozhoduje nikdo.
 * Ves, která čekala na hráče (`waitedForPlayer`), za kterou by teď rozhodlo nastavení (hráč odešel,
 * vojvoda ves opustil), rozhodne jen, dokud jí vojsko hrozí (`armyThreatens`); jinak čekající
 * rozhodnutí propadne – žádný posel ani útěk (Ruling 9; hrozí-li znovu, rozhodne pak).
 */
export function decideAlarms(s: RaidHost, tick: number, ctx: TickContext, out: TickOut): void {
  const alarm = s.alarm;
  if (!alarm) return;
  const done = new Set<string>();
  for (;;) {
    const v = alarm.villages.find((x) => !done.has(x.villageId));
    if (!v) return;
    done.add(v.villageId);
    if (v.warnTick > tick || alarmEnded(s, v.villageId)) continue;
    if (v.decided !== 'steward') decideVillage(s, v, tick, ctx, out);
    decideDomain(s, v, tick, ctx, out);
  }
}

/** Záměr obránce varované vsi kromě vzdání vojvody (to umí jen tažení – campaign.ts (zrušené tažení)). */
export type DefenderAlarmBody = Exclude<AlarmIntentBody, { kind: 'lord-surrender' }>;

/**
 * Záměr obránce varované vsi (plán 2026-11-09 – Rozhodnutí plánu) v tažení i ve výpravě (plán
 * 2026-12-06-groups – Úloha B5, Rozhodnutí plánu 14): platí jen od hráče, kterému ves patří
 * (`AlarmVillage.owner`), a jen když ves o vojsku ví; co nejde (`refugeOptions`), se zahodí. Každý
 * takový záměr je přítomnost hráče u hry (`notePresence` – plán 2026-11-14, Rozhodnutí plánu 2):
 * odpověď workeru `alarm-presence` nese poslední přítomnost, jiný záměr svůj takt (`tick`). Po
 * vzdání vojvody (`alarmEnded` – Úloha 5b) je záměr jen přítomnost.
 */
export function applyDefenderAlarm(
  s: RaidHost,
  byPlayer: string,
  body: DefenderAlarmBody,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const v = alarmVillage(s, body.village);
  if (!v || v.owner.playerId !== byPlayer || !isWarned(s, v.villageId, s.tick)) return;
  notePresence(v, body.kind === 'alarm-presence' ? body.seenTick : tick);
  if (alarmEnded(s, v.villageId)) return;
  switch (body.kind) {
    case 'alarm-presence':
      // jen přítomnost – kdo rozhodne, určí `deciderOf` v `decideAlarms` téhož taktu
      return;
    case 'alarm-messenger':
      sendMessenger(s, v.villageId, ctx, out, {
        by: 'player',
        ...(body.personId === undefined ? {} : { personId: body.personId }),
      });
      return;
    case 'alarm-domain':
      // hradiště hráče rozešle posly do vybraných vsí domény (Úloha 6, Otevřené 5)
      warnDomain(s, v.villageId, ctx, out, body.to);
      return;
    case 'alarm-flee':
      // evakuace do hradiště nebo do lesa (Úloha 8, Otevřené 7)
      departFlight(s, v.villageId, body.mode, ctx, out, { by: 'player' });
      return;
  }
}

/**
 * Kdo za ves v taktu rozhoduje – Rozhodnutí plánu 3 a Úloha 5b; 'ask' = zapsat askedTick a čekat.
 * V tomto pořadí: ves bez hráče (`withoutPlayer` – NPC rod, vojvoda není doma) → správce hned;
 * čeká se na odpověď (`askedTick`) → hráč; bez údaje o přítomnosti → zeptat se; hráč u hry nebyl
 * (`presenceTick` null) nebo je pryč déle než `absentTicks` → správce; jinak hráč. Zapnutý správce
 * pořadí nemění (Martin 14. 11. 2026: „Pokud je hráč ve své vesnici, tak jí ovládá.“).
 */
export function deciderOf(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  ctx: TickContext,
): 'steward' | 'player' | 'ask' {
  if (withoutPlayer(s, v, ctx)) return 'steward';
  if (v.askedTick !== undefined) return 'player';
  if (v.presenceTick === undefined) return 'ask';
  if (v.presenceTick === null || tick - v.presenceTick > absentTicks(ctx.world.clock)) {
    return 'steward';
  }
  return 'player';
}

/**
 * Je ves bez hráče (war.md – Hráč ve vsi a mimo ni: „Hráč je tam, kde je vojvoda“)? NPC rod, nebo
 * hráčův muž není doma (`lordHomeAt` – i když ho tažení dnes odvedlo jako posla, se skupinou
 * uprchlíků nebo do zajetí). Zapnutý správce na tom nic nemění (Martin 14. 11. 2026: „Pokud je
 * hráč ve své vesnici, tak jí ovládá.“ – Úloha 5b, přebíjí Rozhodnutí plánu 3).
 */
function withoutPlayer(s: RaidHost, v: AlarmVillage, ctx: TickContext): boolean {
  return v.owner.npc || !lordHomeAt(s, v.villageId, v.owner, ctx);
}

/**
 * Záměr vlastníka varované vsi je přítomnost hráče u hry (Rozhodnutí plánu 2): odpověď na dotaz
 * (`askedTick` zmizí) a `presenceTick` = pozdější ze známé přítomnosti a `seen` (`alarm-presence` –
 * `seenTick`, jiný záměr – jeho takt); null jen, když žádnou neznáme.
 */
export function notePresence(v: AlarmVillage, seen: number | null): void {
  delete v.askedTick;
  const known = v.presenceTick ?? null;
  if (known === null) v.presenceTick = seen;
  else if (seen !== null) v.presenceTick = Math.max(known, seen);
}

/**
 * Co potřebuje varovaná ves `v` po taktu `s.tick` vědět o přítomnosti hráče – odpovídá worker
 * záměrem `alarm-presence` (plán 2026-11-14 – Rozhodnutí plánu 2, Úloha 6): 'ask' – ves hráče se
 * ptá (`askedTick`; odpověď dostane každý dotaz, i hradiště, kde vesnickou část už rozhodl
 * správce); 'refresh' – známá přítomnost je stará `presenceRefreshTicks` a víc a o vsi ještě může
 * rozhodnout (`presenceMatters`); jinak null. NPC ves nic; hráč u hry nebyl (`presenceTick` null) –
 * za ves už rozhodl správce, obnova nic nezmění.
 */
export function presenceWanted(s: RaidHost, v: AlarmVillage): 'ask' | 'refresh' | null {
  if (v.owner.npc || v.owner.playerId === null) return null;
  if (v.askedTick !== undefined) return 'ask';
  if (typeof v.presenceTick !== 'number') return null;
  if (s.tick - v.presenceTick < WAR.alarm.presenceRefreshTicks) return null;
  return presenceMatters(s, v) ? 'refresh' : null;
}

/**
 * Rozhodne o vsi ještě přítomnost hráče (`deciderOf`)? Vesnickou část nerozhodl nikdo, nebo hráč
 * a lidé jsou doma (`playerLeft` – Ruling 4: hráč, který po volbě dál hraje, o ves nepřijde), nebo
 * hradiště s doběhlým poslem vsi posly do domény ještě nerozeslalo (`decideDomain`). Ne po vzdání
 * vojvody (`alarmEnded` – varování skončilo) a ne, když se vojsko vrací domů (`armyOut` – nastavení
 * by za ves už nerozhodlo, Ruling 9); vojsko, které ves jen minulo, se vrátit může.
 */
function presenceMatters(s: RaidHost, v: AlarmVillage): boolean {
  if (alarmEnded(s, v.villageId) || !armyOut(s)) return false;
  if (v.decided === undefined || (v.decided === 'player' && v.flight === undefined)) return true;
  return v.domain === undefined && heardTick(s, v.villageId) !== null;
}

function stateOf(s: RaidHost, villageId: string, ctx: TickContext): VillageState {
  const state = ctx.world.villageAt(villageId, s.day);
  if (state === null) throw new MissingData([], [villageId]);
  return state;
}

/**
 * Pravidlo správce za ves (groups.md, řádek 53), rozhoduje-li za ni správce (`deciderOf`; ves, kde
 * už volil hráč, jen dokud jsou lidé doma – `playerLeft`): co ves může (`refugeOptions` – stav bez
 * toho, co tažení dnes odvedlo), síla (ozbrojení obránci vsi proti nepříteli – `stewardDefends`)
 * a vlastní útočiště (`refugeHostOf` – hotové opevnění s plochou) → `stewardAlarmChoice`; posel vyběhne první, skupina odejde bez něj (`departFlight` volbu ověří
 * znovu). Na volbu hráče jen naváže – posla ani skupinu podruhé nepošle. `decided` = správce,
 * i když nic nešlo. 'ask' – dotaz na přítomnost (`askedTick`).
 */
function decideVillage(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const by = v.decided === 'player' ? playerLeft(s, v, tick, ctx) : deciderOf(s, v, tick, ctx);
  if (by === 'ask') v.askedTick = tick;
  if (by !== 'steward') return;
  if (waitedForPlayer(v) && !armyThreatens(s, v)) return;
  const { options, home, village, landscape } = alarmChoices(s, v, tick, ctx);
  const ownRefuge =
    refugeHostOf(
      v.villageId,
      home,
      landscape,
      village.cell,
      s.day,
      villageEnclosure(landscape, home, s.day),
    ) !== null;
  const armed = defenderRoster(home, s.day).filter((d) => d.armed);
  const strong = stewardDefends(enemyOf(s, v), armed);
  const choice = stewardAlarmChoice(options, strong, ownRefuge);
  if (choice.messenger) sendMessenger(s, v.villageId, ctx, out, { by: 'steward' });
  if (choice.flee !== null) {
    departFlight(s, v.villageId, choice.flee, ctx, out, {
      by: 'steward',
      ...(choice.unarmedOnly ? { unarmedOnly: true as const } : {}),
    });
  }
  // brány vsi zavře (fortifications.md – Kdo zavírá bránu; plán 2026-12-12-gate-control – Úloha 4)
  stewardShutGates(s, v, tick, home, out);
  v.decided = 'steward';
}

/**
 * Nepřítel, se kterým správce vsi `v` měří síly (groups.md, řádek 53): živí lidé hostitele na mapě
 * vsi; nikdo tam nestojí (ves varoval posel) – všichni živí (návrh Clauda). Síla jako v boji
 * (`memberStrength`).
 */
function enemyOf(s: RaidHost, v: AlarmVillage): { strength: number }[] {
  const cell = alarmCellOf(v);
  const active = s.members.filter((m) => m.status === 'active');
  const onMap = new Set(s.groups.filter((g) => sameCell(g.cell, cell)).map((g) => g.id));
  const here = active.filter((m) => onMap.has(m.group));
  return (here.length > 0 ? here : active).map((m) => ({ strength: memberStrength(m) }));
}

/**
 * Ves, kde už volil hráč: zbytek převezme správce, když za ni teď rozhoduje nastavení (`deciderOf`
 * – vojvoda není doma, nebo hráč déle než `absentTicks` není u hry; Úloha 5b – doslovné čtení
 * „hráč není u hry → nastavení“) a lidé jsou ještě doma – skupina uprchlíků bere všechny přítomné
 * (`flightLoad`), po ní správce nemá co rozhodnout. Co hráč zvolil, správce nezopakuje (posel –
 * `messengerSent`, útěk – tato podmínka). Přítomnost po volbě obnovuje worker (Úloha 6).
 */
function playerLeft(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  ctx: TickContext,
): 'steward' | 'player' {
  return v.flight === undefined && deciderOf(s, v, tick, ctx) === 'steward' ? 'steward' : 'player';
}

/** Co varovaná ves v taktu může – `alarmChoices`. */
export interface AlarmChoices {
  options: RefugeOptions;
  /** Stav vsi bez lidí, zásob a dobytka, které tažení dnes už odvedlo (posel, skupina). */
  home: VillageState;
  /** Políčko a střed vsi. */
  village: CampaignPlace;
  /** Krajina mapy vsi (vlastní útočiště – `refugeHostOf`). */
  landscape: Landscape;
  /** Lidé vsi projdou zavřenou branou vsí svého rodu (`alarmOwnGates`; Rozhodnutí plánu 5). */
  own?: OwnGates;
}

/**
 * Co varovaná ves `v` v taktu `tick` může (`refugeOptions`) – pravidlo správce i pohled hráče
 * (Úloha 12 – zašedlé volby s důvodem a odhady): stav vsi bez toho, co tažení dnes odvedlo,
 * kandidáti hradišť (`refugeHosts`), mřížka mapy vsi, místo a čas spatření, běžící posel a odešlá
 * skupina. `messengerId` = posel, kterého vybral hráč. Chybí-li data, takt čeká (`MissingData`).
 */
export function alarmChoices(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  ctx: TickContext,
  messengerId?: number,
): AlarmChoices {
  const state = stateOf(s, v.villageId, ctx);
  const cell = alarmCellOf(v);
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  const home = withoutTaken(state, alarmTaken(s, v.villageId, s.day, ctx.world.clock));
  const { hosts } = refugeHosts(s, v.villageId, cell, ctx);
  const village = { cell, pos: villageGate(state, map.landscape) };
  const own = alarmOwnGates(s, v.villageId);
  const options = refugeOptions({
    state: home,
    day: s.day,
    village,
    grid: gridOf(cell, s.day, ctx, own),
    seenAt: v.seenAt,
    sinceSeenTicks: tick - v.seenTick,
    hosts,
    messengerSent: v.messenger !== undefined,
    fled: v.flight !== undefined,
    ...(messengerId === undefined ? {} : { messengerId }),
  });
  return { options, home, village, landscape: map.landscape, own };
}

/**
 * Hradiště hráče rozešle posly do domény (Otevřené 5) za správce: doběhl-li k němu posel vsi
 * (`heardTick`) a posly ještě nerozeslalo (`AlarmVillage.domain`) – podle `deciderOf` jako ves
 * (bez hráče hned, hráč u hry sám, bez přítomnosti po `absentTicks`; 'ask' – dotaz). NPC hradiště
 * rozesílá samo při příchodu (`hillfortHeard`); bez portu domény nic.
 */
function decideDomain(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (v.owner.npc || v.domain !== undefined || !ctx.world.domainOf) return;
  const heard = heardTick(s, v.villageId);
  if (heard === null || heard > tick) return;
  const by = deciderOf(s, v, tick, ctx);
  if (by === 'ask') v.askedTick = tick;
  if (by !== 'steward') return;
  // zprávu přinesl posel vsi – doméně vojsko hrozí, dokud nejde domů (Ruling 9)
  if (waitedForPlayer(v) && !armyOut(s)) return;
  warnDomain(s, v.villageId, ctx, out, null);
}

/**
 * Čekala ves na hráče (Ruling 9)? Hráč byl u hry, když se ves ptala nebo když ji obnovoval worker,
 * nebo dal pokyn (`presenceTick` je takt). Rozhodnutí nastavením je pak čekající rozhodnutí
 * (hráč odešel, vojvoda ves opustil), ne okamžitá reakce vsi na vojsko.
 */
function waitedForPlayer(v: AlarmVillage): boolean {
  return typeof v.presenceTick === 'number';
}

/**
 * Hrozí vojsko ještě vsi `v` (war.md – Hráč ve vsi a mimo ni; Ruling 9 – nastavení rozhoduje jen,
 * dokud hrozba trvá)? Tažení nejde domů (`armyOut`) a ves je jeho cíl, na její mapě stojí skupina
 * s aktivním mužem (táž podmínka, podle které ves vojsko spatřila – `sightAlarms`), nebo ji varoval
 * posel (kde vojsko je, ves neví). Vojsko ves minulo (mapu opustilo a ves není cíl), nebo se vrací
 * domů – nehrozí.
 */
export function armyThreatens(s: RaidHost, v: AlarmVillage): boolean {
  if (!armyOut(s)) return false;
  if (v.villageId === s.target.villageId || v.by === 'messenger') return true;
  const cell = alarmCellOf(v);
  return armyEyes(s).some((e) => sameCell(e.cell, cell));
}

/** Tažení ještě nejde domů – pochod nebo nájezd (ne návrat, rozpad, konec). */
function armyOut(s: RaidHost): boolean {
  return s.phase === 'marching' || s.phase === 'raiding';
}

/**
 * Takt, kdy do hradiště `villageId` doběhl první posel vsi (ne posel jiného hradiště do domény –
 * `AlarmVillage.messenger` odesílatele); žádný – null.
 */
export function heardTick(s: RaidHost, villageId: string): number | null {
  let heard: number | null = null;
  for (const m of s.alarm?.messengers ?? []) {
    if (m.toVillageId !== villageId || m.status !== 'arrived' || m.doneTick === undefined) continue;
    if (alarmVillage(s, m.fromVillageId)?.messenger !== m.refId) continue;
    if (heard === null || m.doneTick < heard) heard = m.doneTick;
  }
  return heard;
}
