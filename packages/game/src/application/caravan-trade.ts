import {
  CARAVANS,
  COIN_GOOD,
  MERCHANTS,
  TRADE_GOODS,
  TRADE_GOOD_VALUES,
  caravanPurse,
  isPieceGood,
  isSellableCargo,
  type CaravanLedgerEntry,
  type TradeGood,
  type TradeGoods,
} from '../domain/village';
import type { CaravanHanded, MerchantCaravan } from './caravans';

// Měšec a náklad karavany ve světě (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4, 5, 7,
// 9, 10, 12 a 13; markets.md – Kupecká karavana, body 2–5 – Martin 6. 12. 2026: „Ano takhle to zní
// dobře“, „Ano, rozděl měšec na zastávky“): plný měšec při vjezdu, díl zastávky, náklad a díl
// nosnosti, vyúčtování dílů ze souhrnu vsi s nákupními cenami a mýto z celého měšce. Díl zastávky
// je jen mez, kolik smí kupci ve vsi nejvýš utratit – mince jsou dál v měšci (oprava 7. 12. 2026,
// Martin: „tohle je hrozná píčovina“ k otočení na mýtě s mincemi u kupců). Čisté pomocníky kroku
// světa karavan (`stepCaravans`) – mutují jen karavanu.

/** Zboží seznamu kupců (`MERCHANTS.wants`) – karavana ho veze ven ze světa (Rozhodnutí plánu 9). */
const LIST: TradeGoods = MERCHANTS.wants;
const isListGood = (good: TradeGood): boolean => (LIST[good] ?? 0) > 0;

/**
 * Zboží v nákladu karavany: zboží seznamu a skladné zboží na přeprodej (`CARAVANS.resaleGoods` –
 * markets.md, Rozhodnutí plánu kupecké ekonomiky, bod 16).
 */
const isCargoGood = (good: TradeGood): boolean =>
  isListGood(good) || (CARAVANS.resaleGoods as readonly TradeGood[]).includes(good);

/**
 * Karavana, která vjela před měšcem (bez `purse`), dostane plný měšec `caravanPurse()` a prázdný
 * náklad (Rozhodnutí plánu 13). Náklad z doby před Úlohou 3b nesl i jídlo na cestu z vyúčtování
 * (obilí, seno…) – v nákladu zůstane jen zboží seznamu a zboží na přeprodej (návrh Clauda).
 * Idempotentní.
 */
export function withPurse(c: MerchantCaravan): void {
  c.purse ??= caravanPurse();
  c.cargo ??= {};
  for (const good of Object.keys(c.cargo) as TradeGood[]) {
    if (!isCargoGood(good)) delete c.cargo[good];
  }
}

/** Otroci karavany – v nákladu z vyúčtování (`cargo.slaves`); vsím se nepředávají (`splitCargo`). */
function caravanSlaves(c: MerchantCaravan): number {
  return Math.max(0, c.cargo?.slaves ?? 0);
}

/**
 * Nosnost karavany v kg (Rozhodnutí plánu 4, 10 a 11; markets.md – Kupecká karavana, bod 2):
 * `CARAVANS.loadKg` a `CARAVANS.slaveCarryKg` (25 kg) za každého otroka karavany.
 */
export function caravanLoadKg(c: MerchantCaravan): number {
  return CARAVANS.loadKg + caravanSlaves(c) * CARAVANS.slaveCarryKg;
}

/**
 * Jedlíci karavany (Rozhodnutí plánu 11; markets.md – Kupecká karavana, bod 2): lidé karavany
 * (`CARAVANS.people`) a otroci – kupci ve vsi pro ně shánějí jídlo na cestu (`trade.eaters`).
 */
export function caravanEaters(c: MerchantCaravan): number {
  return CARAVANS.people + caravanSlaves(c);
}

/** Váha zboží v kg (`TRADE_GOOD_VALUES[g].carryKg` – zlato, otroci a mince nic neváží). */
function weightKg(goods: TradeGoods | undefined): number {
  let kg = 0;
  if (goods === undefined) return kg;
  for (const [good, amount] of Object.entries(goods) as [TradeGood, number][]) {
    kg += amount * TRADE_GOOD_VALUES[good].carryKg;
  }
  return kg;
}

/**
 * Volná nosnost karavany v kg (Rozhodnutí plánu 10): nosnost bez nákladu v ruce, bez nákladu
 * předaného vsím, které ještě nevyúčtovaly, a bez jejich dílů nosnosti – co kupci ve vsi naloží,
 * přijde vyúčtováním (návrh Clauda: díl nosnosti spící vsi zůstává zabraný, jako mince). Nejméně 0.
 */
export function freeLoadKg(c: MerchantCaravan): number {
  let used = weightKg(c.cargo);
  for (const h of c.handed ?? []) used += weightKg(h.cargo) + (h.capacityKg ?? 0);
  return Math.max(0, caravanLoadKg(c) - used);
}

/**
 * Náklad k prodeji rozdělený mezi `villages` vsí jedné mapy (Rozhodnutí plánu 10): rovným dílem,
 * kusové zboží (`isPieceGood`) po celých kusech, zbytek první vsi. Předá se jen zboží, které kupec
 * smí nabídnout (`isSellableCargo`) – otroci a zlato zůstanou karavaně (návrh Clauda: kupec je ve
 * vsi nikdy nenabídne). Vstup nemění.
 */
export function splitCargo(cargo: TradeGoods, villages: number): TradeGoods[] {
  const n = Math.max(1, villages);
  const parts: TradeGoods[] = Array.from({ length: n }, () => ({}));
  for (const good of TRADE_GOODS) {
    const amount = cargo[good] ?? 0;
    if (!(amount > 0) || !isSellableCargo(good)) continue;
    const each = isPieceGood(good) ? Math.floor(amount / n) : amount / n;
    const first = amount - each * (n - 1);
    parts.forEach((part, i) => {
      const share = i === 0 ? first : each;
      if (share > 0) part[good] = share;
    });
  }
  return parts;
}

/** Ubere zboží `goods` z `from` (mutuje; nula zmizí). */
function takeGoods(from: TradeGoods, goods: TradeGoods): void {
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (!(amount > 0)) continue;
    const left = (from[good] ?? 0) - amount;
    if (left > 0) from[good] = left;
    else delete from[good];
  }
}

/** Nákupní ceny zboží `goods` z `costs` (jen známé). */
function costsOf(costs: TradeGoods | undefined, goods: TradeGoods): TradeGoods {
  const out: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const cost = costs?.[good];
    if ((goods[good] ?? 0) > 0 && cost !== undefined) out[good] = cost;
  }
  return out;
}

/**
 * Náklad karavany do ruky vsi (mutuje karavanu): ubere `part` z nákladu (`cargo`) a vrátí ho
 * s nákupními cenami pro zápis `merchants-arrive` (`CaravanHandout.cargo`, `costs`). Prázdný díl –
 * bez nákladu.
 */
export function handOutCargo(
  c: MerchantCaravan,
  part: TradeGoods,
): { cargo: TradeGoods; costs: TradeGoods } | null {
  if (Object.keys(part).length === 0) return null;
  takeGoods((c.cargo ??= {}), part);
  return { cargo: part, costs: costsOf(c.costs, part) };
}

/**
 * Měšec karavany (oprava 7. 12. 2026 – díl zastávky je jen mez): mince v ruce (`purse`, se dluhem
 * za mýto záporné) a mince dílů u kupců ve vsích, které ještě nevyúčtovaly (`handed` – zavázané).
 * Z něj karavana rozhoduje a platí mýto (`tollShares`).
 */
export function wholePurse(c: MerchantCaravan): number {
  let coins = c.purse ?? 0;
  for (const h of c.handed ?? []) coins += h.coins;
  return coins;
}

/**
 * Díl zastávky (Rozhodnutí plánu 5): ⌊mince v ruce ÷ zastávky před karavanou včetně této⌋ – mince
 * v ruce jsou měšec bez zavázaných dílů (`wholePurse` − `handed`); poslední zastávka dostane celý
 * zbytek, prázdná ruka nebo dluh za mýto nic (nedělí nulou).
 */
export function stopShare(purse: number, stopsAhead: number): number {
  return Math.max(0, Math.floor(purse / Math.max(1, stopsAhead)));
}

/** Přičte zboží `goods` do `into` (mutuje; mince ne – jdou do měšce). */
function addGoods(into: TradeGoods, goods: TradeGoods): void {
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (good === COIN_GOOD || !(amount > 0)) continue;
    into[good] = (into[good] ?? 0) + amount;
  }
}

/**
 * Naložené do nákladu ze zápisu: `loaded`; zápis z doby před Úlohou 3b (bez `loaded`) – zboží
 * seznamu z koupeného (jídlo na cestu – obilí, seno, maso… – kupci snědí).
 */
function loadedOf(entry: CaravanLedgerEntry): TradeGoods {
  if (entry.loaded) return entry.loaded;
  const out: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = entry.bought[good] ?? 0;
    if (amount > 0 && isListGood(good)) out[good] = amount;
  }
  return out;
}

/**
 * Zaplacené za naložené `amount` zboží `good` ze zápisu: zaplacené po zboží (`paid`) poměrem
 * naložené ÷ koupené (zbytek je jídlo na cestu).
 */
function loadedPaid(entry: CaravanLedgerEntry, good: TradeGood, amount: number): number {
  const bought = entry.bought[good] ?? 0;
  return (entry.paid[good] ?? 0) * (bought > 0 ? Math.min(1, amount / bought) : 0);
}

/**
 * Naložené zboží do nákladu s nákupní cenou (mutuje karavanu; Úloha 3b): cena = průměr dosavadní
 * ceny nákladu (v ruce i u vsí, které nevyúčtovaly) a zaplaceného za naložené (`loadedPaid`).
 */
function addLoaded(c: MerchantCaravan, entry: CaravanLedgerEntry): void {
  const cargo = (c.cargo ??= {});
  const loaded = loadedOf(entry);
  for (const good of TRADE_GOODS) {
    const amount = loaded[good] ?? 0;
    if (good === COIN_GOOD || !(amount > 0)) continue;
    const paid = loadedPaid(entry, good, amount);
    let held = cargo[good] ?? 0;
    for (const h of c.handed ?? []) held += h.cargo?.[good] ?? 0;
    const costs = (c.costs ??= {});
    costs[good] = ((costs[good] ?? 0) * held + paid) / (held + amount);
    cargo[good] = (cargo[good] ?? 0) + amount;
  }
}

/**
 * Zisk zastávky ve vsi v mincích (markets.md – Zisk karavany; Martin 7. 12. 2026: „karavana by měla
 * počítat svoje náklady a zisky“): kolik mincí kupci karavan ve vsi za jednu návštěvu průměrně
 * proměnili ve zboží seznamu, které naložili do nákladu (`loadedOf`, zaplacené `loadedPaid`), podle
 * vyúčtování, která ves drží (zápisy `CARAVANS.ledgerDays` dní před posledním odjezdem kupců – ves,
 * kam karavany přestaly jezdit, drží poslední nákupy). Pevnou cenu za hranicí svět nemá (Martin
 * 6. 12. 2026: „to je nesmysl“) – zisk zastávky se měří obratem: zboží, které karavana za hranicí
 * prodá, tu koupila za tolik mincí (návrh Clauda). Jen zboží seznamu – zboží na přeprodej vydělá na
 * rozdílu cen ve světě, ne obratem za hranicí (bod 16, návrh Clauda). Návštěva bez nákupu se počítá;
 * bez vyúčtování 0.
 */
export function caravanStopGain(ledger: readonly CaravanLedgerEntry[] | undefined): number {
  if (!ledger || ledger.length === 0) return 0;
  let coins = 0;
  for (const entry of ledger) {
    const loaded = loadedOf(entry);
    for (const good of TRADE_GOODS) {
      const amount = loaded[good] ?? 0;
      if (!isListGood(good) || !(amount > 0)) continue;
      coins += loadedPaid(entry, good, amount);
    }
  }
  return coins / ledger.length;
}

/**
 * Vyúčtování dílů (Rozhodnutí plánu 12; Review Focus 1): nevyúčtované díly každé vsi pokryje
 * nejstarší zápis vyúčtování téhož klíče (`ledgerOf` – souhrn vsi z okamžiku kroku) s dnem odjezdu
 * ≥ dni předání – všechny díly vsi předané do toho dne; díly přestanou být zavázané a mince, které
 * kupci vrátili, jdou do ruky (splatí i dluh za mýto) – měšec tak ubude jen o utracené, vrácený náklad
 * (`cargo` – nákupní cena beze změny) a naložené (`loaded`, ne jídlo na cestu – návrh Clauda,
 * Úloha 3b) do nákladu s průměrnou nákupní cenou (`addLoaded`). Zápis s dnem nejvýš posledního použitého
 * (`MerchantCaravan.settled`) už nic nepokryje – díl předaný týž den, který ves zpracuje pozdě, čeká
 * na další zápis (návrh Clauda). Ves bez zápisu (spí) – díl čeká, jeho mince zůstávají zavázané
 * v měšci (díly dalších zastávek z nich nejsou, mýto z nich zaplatit smí).
 */
export function settleHanded(
  c: MerchantCaravan,
  ledgerOf: (villageId: string) => readonly CaravanLedgerEntry[] | undefined,
): void {
  if (!c.handed || c.handed.length === 0) return;
  const villages = [...new Set(c.handed.map((h) => h.villageId))];
  for (const villageId of villages) {
    const since = c.settled?.[villageId] ?? -Infinity;
    const entries = (ledgerOf(villageId) ?? [])
      .filter((e) => e.key === c.key && e.day > since)
      .sort((a, b) => a.day - b.day);
    for (const entry of entries) {
      const pending: CaravanHanded[] = c.handed;
      const covered = pending.filter((h) => h.villageId === villageId && h.day <= entry.day);
      if (covered.length === 0) continue;
      c.purse = (c.purse ?? 0) + entry.coins;
      c.handed = pending.filter((h) => !covered.includes(h));
      addGoods((c.cargo ??= {}), entry.cargo);
      addLoaded(c, entry);
      (c.settled ??= {})[villageId] = entry.day;
    }
  }
  if (c.handed.length === 0) delete c.handed;
}

/**
 * Mýto z měšce (Rozhodnutí plánu 7): poplatky hlídek `fees` v pořadí cesty z celého měšce `purse`
 * (`wholePurse` – i z mincí u kupců, oprava 7. 12. 2026) – celé, má-li karavana dost mincí, jinak,
 * co má, napřed první hlídce na cestě.
 */
export function tollShares(purse: number, fees: readonly number[]): number[] {
  let left = Math.max(0, purse);
  return fees.map((fee) => {
    const coins = Math.min(fee, left);
    left -= coins;
    return coins;
  });
}
