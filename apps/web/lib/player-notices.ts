import {
  dateOfDayIndex,
  type LevyPart,
  type PlayerNotice,
  type PlayerNoticeKind,
  type TradeGood,
  type TradeGoods,
} from '@bohemia/game';
import { formatGameDate } from './game-date';
import { groupTradedText, tradeRefusalText, type TradeRefusal } from './group-trade-text';
import { campaignReturnedText, journeyReturnedText } from './journey-return-text';
import { goodsText } from './trade-names';
import { LEVY_UNITS } from './levy-labels';
import { raidWhere } from './raid-news';
import type { NoticeLine } from '@/components/game/hud/NoticeLines';

// Upozornění mezi hráči (`docs/code/world.md` – Upozornění mezi hráči): server je drží v tabulce
// `player_notice`, klient si je vyzvedává při dotazování na ves a ukáže jako řádky nahoře
// uprostřed vedle upozornění vsi. Čistý modul – smí do prohlížeče.

/** Nejvýš tolik upozornění naráz (jedna odpověď dotazu). */
export const NOTICE_BATCH = 20;

/**
 * Panel, který upozornění otevírá: záložka knihy Vazalové (pozvánky, jednání, vazalství, spory –
 * family-tree.md – Záložky knihy), dialog Odvody, nebo záložka Válka.
 */
export type NoticePanel = 'vassals' | 'levy' | 'war';

/** Panel podle druhu upozornění; null – upozornění nic neotevírá. */
export function noticePanel(kind: PlayerNoticeKind): NoticePanel | null {
  switch (kind) {
    case 'invite-accepted':
    case 'invitee-played':
    case 'newcomer-request':
    case 'newcomer-accepted':
    case 'newcomer-rejected-all':
    case 'newcomer-assigned':
    case 'newcomer-taken':
    case 'negotiation-offer':
    case 'negotiation-counter':
    case 'negotiation-accepted':
    case 'negotiation-rejected':
    case 'negotiation-withdrawn':
    case 'negotiation-expired':
    case 'blocked':
    case 'breakaway':
    case 'pledge-decided':
    case 'pledge-defied':
    case 'vassalage-renounced':
    case 'levy-sent':
    case 'levy-steward':
    case 'complaint-filed':
    case 'complaint-answered':
    case 'judgment-given':
      return 'vassals';
    case 'war-declared':
    case 'protection-ending':
    case 'passage-announced':
    case 'passage-answered':
    case 'summons-sent':
    case 'summons-lapsed':
    case 'summons-steward':
    case 'protection-requested':
    case 'protection-sent':
    case 'protection-recalled':
    case 'campaign-returned':
    case 'campaign-disbanded':
    case 'foreign-army':
    case 'party-attacked':
    case 'group-traded':
    case 'group-trade-refused':
    case 'group-took':
    case 'group-take-refused':
    case 'army-warned':
    case 'refuge-arrived':
    case 'refuge-caught':
    case 'messenger-caught':
    case 'village-surrendered':
      return 'war';
    case 'levy-pending':
    case 'summons-open':
    case 'help-asked':
    case 'pledge-broken':
      return 'levy';
    case 'player-succession':
    case 'christianity-known':
    // výprava (expeditions.md) – panel výpravy zatím není
    case 'journey-returned':
    case 'patrol-stopped':
    // zpráva o přepadení karavany – žádný panel (místo ukáže mapa světa)
    case 'caravan-raid':
      return null;
  }
}

/**
 * Ves upozornění varování a útěku (`army-warned`, `refuge-arrived`, `refuge-caught`,
 * `messenger-caught` – payload `villageId`): klik otevře panel dvorce té vsi s ikonami varování
 * (plán 2026-11-09 – Úloha 12 data, Úloha 13 panel). Jiné upozornění null.
 */
export function alarmNoticeVillage(n: Pick<PlayerNotice, 'kind' | 'payload'>): string | null {
  switch (n.kind) {
    case 'army-warned':
    case 'refuge-arrived':
    case 'refuge-caught':
    case 'messenger-caught':
      return stringOf(n.payload.villageId);
    default:
      return null;
  }
}

/**
 * Co udělá klik na upozornění: varování a útěk otevřou panel dvorce své vsi (`village`), ostatní
 * panel podle druhu (`panel`); upozornění bez panelu nic (undefined).
 */
export function noticeOpener(
  n: Pick<PlayerNotice, 'kind' | 'payload'>,
  open: { village: (villageId: string) => void; panel: (panel: NoticePanel) => void },
): (() => void) | undefined {
  const villageId = alarmNoticeVillage(n);
  if (villageId !== null) return () => open.village(villageId);
  const panel = noticePanel(n.kind);
  return panel ? () => open.panel(panel) : undefined;
}

/** „ ze vsi Kněžice“ (jméno vsi se neskloňuje); bez jména nic. */
function fromVillage(payload: Record<string, unknown>): string {
  const name = stringOf(payload.name);
  return name === null ? '' : ` ze vsi ${name}`;
}

function nameOf(payload: Record<string, unknown>): string {
  return typeof payload.name === 'string' && payload.name !== '' ? payload.name : 'Pozvaný';
}

/** Jméno druhého rodu v upozornění z jednání; bez jména „Jiný rod“. */
function otherName(payload: Record<string, unknown>): string {
  return typeof payload.name === 'string' && payload.name !== '' ? payload.name : 'Jiný rod';
}

/** 3. pád mužského jména rodu („Vypovědět Bořivojovi“): -a → -ovi, jinak +ovi. */
export function dativeOf(name: string): string {
  if (name.endsWith('a')) return `${name.slice(0, -1)}ovi`;
  return `${name}ovi`;
}

/**
 * 4. pád mužského jména rodu („Hraješ za Ctibora“): -a → -u, -ek → -ka, měkká souhláska +e, jinak
 * +a; jména na jinou samohlásku zůstanou. Jména rodu jsou krátký seznam českých mužských jmen.
 */
export function accusativeOf(name: string): string {
  if (name.endsWith('a')) return `${name.slice(0, -1)}u`;
  if (name.endsWith('něk')) return `${name.slice(0, -3)}ňka`;
  if (name.endsWith('ek')) return `${name.slice(0, -2)}ka`;
  if (/[eiyouáéíóúůý]$/i.test(name)) return name;
  if (/[šžčřcjďťň]$/i.test(name)) return `${name}e`;
  return `${name}a`;
}

/** Zboží z payloadu upozornění (jen kladná konečná čísla); cokoli jiného – nic. */
function goodsOf(value: unknown): TradeGoods {
  const out: TradeGoods = {};
  if (typeof value !== 'object' || value === null) return out;
  for (const [good, amount] of Object.entries(value)) {
    if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
      out[good as TradeGood] = amount;
    }
  }
  return out;
}

const numberOf = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** Věta důvodu odmítnutého obchodu malým písmenem po pomlčce; neznámý důvod – null. */
function tradeReasonOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = tradeRefusalText(value as TradeRefusal);
  return typeof text === 'string' ? text.charAt(0).toLowerCase() + text.slice(1) : null;
}

/** Důvod, proč skupina nic neodvezla (`TakeReason`). */
function takeReasonText(value: unknown): string | null {
  switch (value) {
    case 'busy':
      return 'teď nemůže.';
    case 'npc-led':
      return 'skupinu vede jiný.';
    case 'no-host':
      return 'tady není ves.';
    case 'peace':
      return 'rod vsi s vámi není ve válce.';
    case 'nothing':
      return 'nic takového tu není.';
    case 'no-room':
      return 'skupina to neunese.';
    default:
      return null;
  }
}

/** Suroviny dílen z payloadu (`CraftRaw`) jako věta; nic – prázdný řetězec. */
function rawText(value: unknown): string {
  if (typeof value !== 'object' || value === null) return '';
  const names: Record<string, string> = {
    clayKg: 'kg hlíny',
    oreKg: 'kg rudy',
    bloomKg: 'kg železné lupy',
    arrowheads: 'hrotů',
    timber: 'klád',
  };
  return Object.entries(value)
    .filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n > 0)
    .map(([key, n]) => `${Math.round(n as number)} ${names[key] ?? key}`)
    .join(', ');
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Políčko mřížky světa z payloadu (`{ x, y }` celá čísla); jinak null. */
function cellOf(value: unknown): { x: number; y: number } | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return Number.isInteger(x) && Number.isInteger(y) ? { x: x as number, y: y as number } : null;
}

/** Věta o rozsudku pána podle druhu a strany sporu (obžalovaný / žalobce). */
function judgmentLine(payload: Record<string, unknown>): string {
  const lord = stringOf(payload.lordName) ?? 'Pán';
  const defendant = payload.asDefendant === true;
  switch (payload.verdict) {
    case 'compensation':
      return defendant
        ? `${lord} ti uložil náhradu zbožím – čeká odeslání.`
        : `${lord} ti přiznal náhradu zbožím.`;
    case 'return-people':
      return defendant
        ? `${lord} ti uložil vrátit lidi – čeká odeslání.`
        : `${lord} ti přiznal vrácení lidí.`;
    case 'peace':
      return `${lord} rozsoudil mír mezi tebou a ${stringOf(payload.otherName) ?? 'druhým vazalem'}.`;
    default:
      return defendant ? `${lord} žalobu zamítl.` : `${lord} tvou žalobu zamítl.`;
  }
}

function textOf(n: PlayerNotice): string {
  switch (n.kind) {
    case 'invite-accepted':
      return `${nameOf(n.payload)} přijal pozvánku – je tvým vazalem.`;
    case 'invitee-played':
      return `${nameOf(n.payload)} se rozehrál.`;
    case 'newcomer-request':
      return `${otherName(n.payload)} žádá o přijetí za vazala.`;
    case 'newcomer-accepted':
      return `${otherName(n.payload)} tě přijal za vazala.`;
    case 'newcomer-rejected-all':
      return 'Všichni vybraní páni žádost odmítli.';
    case 'newcomer-assigned':
      if (n.payload.houseId === null) return 'Týden uplynul – začínáš svobodný.';
      return n.payload.asLord === true
        ? `Los ti přidělil vazala: ${otherName(n.payload)}.`
        : `Týden uplynul – los tě přidělil pánovi: ${otherName(n.payload)}.`;
    case 'newcomer-taken':
      return `${otherName(n.payload)} už má jiného pána.`;
    case 'negotiation-offer':
      return `${otherName(n.payload)} ti poslal návrh dohody.`;
    case 'negotiation-counter':
      return `${otherName(n.payload)} poslal protinávrh.`;
    case 'negotiation-accepted':
      return `${otherName(n.payload)} přijal dohodu.`;
    case 'negotiation-rejected':
      return `${otherName(n.payload)} odmítl tvůj návrh.`;
    case 'negotiation-withdrawn':
      return `${otherName(n.payload)} stáhl svůj návrh.`;
    case 'negotiation-expired':
      return `Návrh dohody vypršel bez odpovědi – ${otherName(n.payload)}.`;
    case 'blocked':
      return `${otherName(n.payload)} tě zablokoval.`;
    case 'complaint-filed':
      return `${otherName(n.payload)} žaluje ${accusativeOf(stringOf(n.payload.otherName) ?? 'jiného vazala')}.`;
    case 'complaint-answered':
      return `${otherName(n.payload)} se vyjádřil ke sporu.`;
    case 'judgment-given':
      return judgmentLine(n.payload);
    case 'war-declared':
      return `${otherName(n.payload)} opověděl válku.`;
    case 'protection-ending':
      return 'Ochrana končí za 1 den.';
    case 'passage-announced':
      return `${otherName(n.payload)} ohlásil průchod.`;
    case 'passage-answered':
      return n.payload.trust === false
        ? `${otherName(n.payload)} nevěří ohlášení průchodu.`
        : `${otherName(n.payload)} vzal ohlášení průchodu na vědomí.`;
    case 'summons-open': {
      // posel pána: kolik mužů a kam (groups.md – 12h); starší upozornění bez počtu a vsi
      // maximum – pán chce všechny muže, kdo můžou (groups.md – 12j); do roku 1350 jezdce (12l)
      const riders = n.payload.riders === true;
      const men =
        n.payload.max === true
          ? riders
            ? ' všechny jezdce'
            : ' všechny muže'
          : typeof n.payload.men === 'number'
            ? ` ${riders ? ridersText(n.payload.men) : menText(n.payload.men)}`
            : '';
      const target = stringOf(n.payload.targetName);
      return `${otherName(n.payload)} svolává${men}${target === null ? '' : ` do vsi ${target}`}.`;
    }
    case 'summons-sent':
      if (n.payload.steward === true) {
        return `${otherName(n.payload)}: za nepřítomného poslal správce ${summonedText(n.payload)}.`;
      }
      // vazal muže vede sám (groups.md, bod 12)
      return n.payload.lead === true
        ? `${otherName(n.payload)} vede ${summonedText(n.payload)}.`
        : `${otherName(n.payload)} poslal ${summonedText(n.payload)}.`;
    case 'summons-lapsed':
      return `${otherName(n.payload)} nepřišel do války.`;
    case 'summons-steward':
      return `Správce za tebe poslal ${summonedText(n.payload)} na svolání – ${otherName(n.payload)}.`;
    case 'protection-requested':
      return `${otherName(n.payload)} žádá o ochranu.`;
    case 'protection-sent':
      return `${otherName(n.payload)} poslal ${menText(n.payload.men)} na ochranu.`;
    case 'protection-recalled':
      return `${otherName(n.payload)} odvolal muže z ochrany.`;
    case 'campaign-returned':
      // `yielded` – vojvoda napadené vsi se vzdal (war.md – Hráč ve vsi a mimo ni; text návrh Clauda);
      // počty, cíl a kořist z payloadu (Martin 11. 12. 2026) – `journey-return-text.ts`
      return campaignReturnedText(n.payload);
    case 'campaign-disbanded':
      return 'Výprava se rozpadla.';
    // jen starší záznamy – Začít znovu obránce ves vzdávalo do 12. 12. 2026, teď rod převezme NPC
    // (population.md – Rod převezme NPC); výpis neumí neznámý druh přeskočit, text proto zůstává
    case 'village-surrendered':
      return `${stringOf(n.payload.name) ?? 'Ves'} se vzdala a připadla ti.`;
    // návrat hloučku výpravy (expeditions.md – Upozornění; lord-control.md: „Bořivoj se vrátil.“)
    case 'journey-returned':
      // odkud, s kolika lidmi, s čím a co se stalo (Martin 11. 12. 2026) – `journey-return-text.ts`
      return journeyReturnedText(n.payload);
    case 'patrol-stopped': {
      // výprava pěšky u hlídky (patrols.md – Rozhodnutí plánu 8): vůdce hloučku v 1. pádě jako
      // u návratu – 4. pád jmen („nepustila Bořivoje“) nejde spolehlivě odvodit (návrh Clauda)
      const leader = stringOf(n.payload.leader);
      // proč: hlídka cestu zakázala, nebo skupina nemá na mýto (jádro píše `reason`)
      const why =
        n.payload.reason === 'toll'
          ? ' – rod nemá na mýto'
          : n.payload.reason === 'blocked'
            ? ' – hlídka tudy nikoho nepustí'
            : '';
      if (!leader) return `Výprava neprošla přes hlídku${why}.`;
      return `${leader} ${n.payload.female === true ? 'neprošla' : 'neprošel'} přes hlídku${why}.`;
    }
    // skupina jiného rodu napadla lidi hráče (groups.md – bod 9) – jméno hlavy rodu útočníka jako
    // u opovědi války (text návrh Clauda)
    // obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade, Úloha 7)
    case 'group-traded':
      return groupTradedText(
        goodsOf(n.payload.give),
        goodsOf(n.payload.wants),
        numberOf(n.payload.payCoins),
        numberOf(n.payload.receiveCoins),
      );
    case 'group-trade-refused': {
      const why = tradeReasonOf(n.payload.reason);
      return why === null ? 'Skupina neobchodovala.' : `Skupina neobchodovala – ${why}`;
    }
    // odvoz vybavení budov skupinou (plán Dobývání budov – Úloha 7; text návrh Clauda)
    case 'group-took': {
      const what = [goodsText(goodsOf(n.payload.goods)), rawText(n.payload.raw)].filter(
        (x) => x !== '',
      );
      return what.length === 0 ? 'Skupina nic neodvezla.' : `Skupina odvezla ${what.join(', ')}.`;
    }
    case 'group-take-refused': {
      const why = takeReasonText(n.payload.reason);
      return why === null ? 'Skupina nic neodvezla.' : `Skupina nic neodvezla – ${why}`;
    }
    case 'party-attacked':
      return `${otherName(n.payload)} napadl naše lidi!`;
    case 'foreign-army':
      // jméno vsi se neskloňuje (2. pád jmen vsí nejde spolehlivě odvodit) – „u vsi Kněžice“
      return `Cizí vojsko u vsi ${stringOf(n.payload.name) ?? ''}!`.replace(' !', '!');
    // Varování, poslové a útěk do hradiště (war.md) – texty návrh Clauda; upozornění posílá tažení
    // od Úlohy 2 a 5–8 (plán 2026-11-09), pohled a klik na panel doplní Úloha 12.
    case 'army-warned': {
      const name = stringOf(n.payload.name);
      return `Vesničan spatřil cizí vojsko${name === null ? '' : ` u vsi ${name}`}!`;
    }
    case 'refuge-arrived': {
      const host = stringOf(n.payload.hostName);
      return `Uprchlíci${fromVillage(n.payload)} došli ${host === null ? 'do hradiště' : `do vsi ${host}`}.`;
    }
    case 'refuge-caught':
      return `Uprchlíci${fromVillage(n.payload)} byli dostiženi.`;
    case 'messenger-caught':
      return `Posel${fromVillage(n.payload)} byl chycen.`;
    case 'help-asked': {
      const attacker = stringOf(n.payload.attackerName);
      if (attacker !== null) {
        return `${stringOf(n.payload.name) ?? 'Tvůj vazal'} prosí o pomoc proti ${dativeOf(attacker)}.`;
      }
      return `${stringOf(n.payload.name) ?? 'Tvůj vazal'} prosí o pomoc${stringOf(n.payload.targetName) ? ` ve vsi ${stringOf(n.payload.targetName)}` : ''}.`;
    }
    case 'breakaway':
      return `Vojvoda ${stringOf(n.payload.name) ?? 'vsi rodu'} se odtrhl a založil vlastní rod.`;
    case 'pledge-broken': {
      const defender = stringOf(n.payload.defenderName);
      return `${stringOf(n.payload.attackerName) ?? 'Tvůj vazal'} napadl ${defender === null ? 'tvého vazala' : `${accusativeOf(defender)}, tvého vazala`}. Porušil slib míru.`;
    }
    case 'pledge-decided': {
      const lord = stringOf(n.payload.lordName) ?? 'Pán';
      const attacker = stringOf(n.payload.attackerName) ?? 'útočník';
      const defender = stringOf(n.payload.defenderName) ?? 'napadený';
      if (n.payload.verdict === 'attacker') return `${lord} vypověděl věrnost rodu ${attacker}.`;
      if (n.payload.verdict === 'defender') return `${lord} vypověděl věrnost rodu ${defender}.`;
      return `${lord} útok vazalů ${attacker} a ${defender} nechal být.`;
    }
    case 'pledge-defied':
      return `${stringOf(n.payload.name) ?? 'Vazal téhož pána'} opověděl válku rodu ${stringOf(n.payload.attackerName) ?? 'útočníka'}.`;
    case 'vassalage-renounced': {
      const lord = stringOf(n.payload.lordName) ?? 'Pán';
      const vassal = stringOf(n.payload.vassalName) ?? 'Vazal';
      return `Vazalství mezi ${lord} (pán) a ${vassal} (vazal) skončilo vypovězením.`;
    }
    case 'levy-pending': {
      const lord = stringOf(n.payload.lordName) ?? 'pánovi';
      const years = typeof n.payload.years === 'number' ? n.payload.years : 1;
      if (n.payload.loan === true) return `Čas splátky – ${lord} čeká splátku půjčky.`;
      if (n.payload.trade === true) return `Obchod s ${lord} – čeká odeslání zboží.`;
      if (n.payload.peace === true) return `Mír s ${lord} – čeká odeslání zboží.`;
      return years > 1
        ? `Odvody pánu ${lord} čekají už ${years} roky.`
        : `Čas odvodů – pán ${lord} čeká dávku.`;
    }
    case 'levy-sent': {
      const vassal = stringOf(n.payload.vassalName) ?? 'Vazal';
      const parts = Array.isArray(n.payload.parts) ? (n.payload.parts as LevyPart[]) : [];
      const what = parts.map((p) => `${p.sent} ${LEVY_UNITS[p.good] ?? p.good}`).join(', ');
      const day = typeof n.payload.arrivesDay === 'number' ? n.payload.arrivesDay : null;
      const when = day === null ? '' : ` Dorazí ${formatGameDate(dateOfDayIndex(day))}.`;
      const message = stringOf(n.payload.message);
      const noun =
        n.payload.trade === true
          ? 'zboží z obchodu'
          : n.payload.loan === true
            ? 'splátku půjčky'
            : 'odvod';
      const short =
        n.payload.trade === true && n.payload.short === true ? ' Míň, než bylo domluveno.' : '';
      const steward = n.payload.steward === true ? ' Za nepřítomného odvedl správce.' : '';
      return (
        `${vassal} ti posílá ${noun}${what === '' ? ' – tentokrát nic' : `: ${what}`}.${when}${short}${steward}` +
        (message === null ? '' : ` Vzkaz: „${message}“`)
      );
    }
    case 'levy-steward': {
      const lord = stringOf(n.payload.lordName) ?? 'pánovi';
      const parts = Array.isArray(n.payload.parts) ? (n.payload.parts as LevyPart[]) : [];
      const sent = parts.filter((p) => p.sent > 0);
      const what = sent.map((p) => `${p.sent} ${LEVY_UNITS[p.good] ?? p.good}`).join(', ');
      const noun =
        n.payload.kind === 'repay'
          ? 'splátku půjčky'
          : n.payload.kind === 'tribute-send'
            ? 'zboží z míru'
            : 'odvod';
      // `short` spočítal server (napřed mince – řádek splní i mince); starší upozornění ho nemají
      const isShort =
        typeof n.payload.short === 'boolean'
          ? n.payload.short
          : parts.some((p) => p.sent < p.agreed);
      const short = isShort ? ' Míň, než bylo domluveno.' : '';
      return `Správce za tebe poslal ${noun} – ${lord}${what === '' ? ': tentokrát nic' : `: ${what}`}.${short}`;
    }
    case 'christianity-known':
      return 'Rod se dozvěděl o novém Bohu.';
    case 'caravan-raid': {
      // news.md – Co hráč vidí: ves, kam zpráva došla první, a místo od ní („3 mapy na západ“);
      // jméno vsi vždy – upozornění rodu nezná, na kterou ves se hráč dívá (návrh Clauda)
      const cell = cellOf(n.payload.cell);
      const where = cell === null ? '' : raidWhere(cellOf(n.payload.home), cell);
      const name = stringOf(n.payload.name);
      return name === null ? `Přepadení karavany${where}.` : `${name}: přepadení karavany${where}.`;
    }
    case 'player-succession': {
      const dead = stringOf(n.payload.deadName) ?? 'Tvůj muž';
      const next = stringOf(n.payload.newName);
      return `${dead} zemřel. Hraješ za ${next === null ? 'dalšího muže rodu' : accusativeOf(next)}.`;
    }
  }
}

/** Text upozornění pro hráče (řádek i panel Upozornění). */
export function playerNoticeText(n: PlayerNotice): string {
  return textOf(n);
}

/**
 * Řádek upozornění pro hráče. `id` řádku je záporné číslo upozornění: vesnická upozornění mají
 * kladná id z čítače v `useNoticeLines` (`village-game/`), takže se obě řady nikdy nesrazí.
 */
export function playerNoticeLine(n: PlayerNotice): NoticeLine {
  // přepadení karavany je varování jako upozornění vsi (Martin 8. 12. 2026: „musí se řešit“)
  const tone = n.kind === 'caravan-raid' ? 'warn' : 'info';
  return { id: -n.id, kind: n.kind, tone, text: textOf(n) };
}

/**
 * Připojí řádky upozornění hráče k těm, které už jsou vidět: v pořadí příchodu (vesnická i
 * hráčská upozornění jdou do jednoho seznamu, jak přicházejí), bez těch, které už v seznamu
 * jsou, nejvýš `max` nejnovějších.
 */
export function mergeNoticeLines(
  current: readonly NoticeLine[],
  incoming: readonly NoticeLine[],
  max: number,
): NoticeLine[] {
  const known = new Set(current.map((n) => n.id));
  const fresh = incoming.filter((n) => !known.has(n.id));
  return [...current, ...fresh].slice(-max);
}

/**
 * Chce klient v odpovědi dotazu na ves i upozornění mezi hráči? `{ withNotices: true }` ve vstupu
 * `getVillageView`; `playerId` ze vstupu se nečte (hráč je jen ze session).
 */
export function wantsPlayerNotices(input: unknown): boolean {
  return typeof input === 'object' && input !== null && 'withNotices' in input
    ? input.withNotices === true
    : false;
}

/**
 * Odpověď hráči, který ještě nemá ves (jen sídlo), když žádá upozornění: místo `null` nese jen
 * doručená upozornění, aby mu nepropadla, dokud ves nezaloží.
 */
export interface VillageNone {
  noVillage: true;
}

/** Je výsledek dotazu odpovědí „hráč nemá ves“ s upozorněními? */
export function isVillageNone(result: unknown): result is WithPlayerNotices<VillageNone> {
  return typeof result === 'object' && result !== null && 'noVillage' in result;
}

/** Výsledek dotazu na ves s doručenými upozorněními (jen když o ně klient požádal). */
export type WithPlayerNotices<T> = T & { playerNotices?: PlayerNotice[] };

/** Počet z upozornění (chybí – 0). */
function countOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** „1 muže“, „3 muže“, „5 mužů“ (4. pád). */
function menText(value: unknown): string {
  const n = countOf(value);
  return `${n} ${n >= 1 && n <= 4 ? 'muže' : 'mužů'}`;
}

/** „1 jezdce“, „3 jezdce“, „5 jezdců“ (4. pád). */
function ridersText(value: unknown): string {
  const n = countOf(value);
  return `${n} ${n >= 1 && n <= 4 ? 'jezdce' : 'jezdců'}`;
}

/**
 * Kdo přišel na svolání (groups.md – 12l): do roku 1350 (`riders`) „2 jezdce s 5 muži“ – jezdci
 * a doprovod, bez jezdců jen „1 muže“; jinak „3 muže“.
 */
function summonedText(payload: Record<string, unknown>): string {
  if (payload.riders !== true) return menText(payload.men);
  const riders = countOf(payload.men);
  const escort = countOf(payload.escort);
  if (riders === 0) return menText(escort);
  if (escort === 0) return ridersText(riders);
  return `${ridersText(riders)} s ${escort} ${escort === 1 ? 'mužem' : 'muži'}`;
}
