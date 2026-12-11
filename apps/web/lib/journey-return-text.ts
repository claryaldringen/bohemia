import type { RaidLoot, TradeGoods } from '@bohemia/game';
import { listText, lootItems } from './loot-text';
import { formatAnimals, formatInteger, plural } from './village-format';
import { goodsText } from './trade-names';
import { inVillage, toVillage } from './village-name-cases';

// Text upozornění `journey-returned` (Martin 11. 12. 2026: „upozornění jsou úplně debilní, neříkají
// vůbec nic“) – odkud se skupina vrátila, s kolika lidmi, s čím a co se jí stalo. Všechna pole
// payloadu kromě jména vůdce jsou volitelná (`returnPayload` v jádře); upozornění bez nich má
// dnešní text „Bořivoj se vrátil.“. Čistý modul – smí do prohlížeče. Texty návrh Clauda.

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Odkud se skupina vrátila („z nájezdu v Lhotě“, „z trhu“); bez záznamu „z cesty“. */
function fromText(errands: unknown): string {
  const list = Array.isArray(errands) ? errands.filter(isRecord) : [];
  const parts: string[] = [];
  const raided = list.filter((e) => e.kind === 'raid');
  if (raided.length > 0) {
    const names = raided.map((e) => str(e.name)).filter((n): n is string => n !== null);
    parts.push(
      names.length === 0
        ? raided.length > 1
          ? 'z nájezdů'
          : 'z nájezdu'
        : `z ${raided.length > 1 ? 'nájezdů' : 'nájezdu'} ${listText([...new Set(names)].map(inVillage))}`,
    );
  }
  if (list.some((e) => e.kind === 'caravan')) parts.push('z přepadení karavany');
  if (list.some((e) => e.kind === 'trade')) parts.push('z trhu');
  if (list.some((e) => e.kind === 'patrol')) parts.push('od hlídky na cestě');
  return parts.length === 0 ? 'z cesty' : listText(parts);
}

/** „6 z 8 lidí“ / „3 lidé“ – kolik se vrátilo; jeden člověk nic. */
function peopleLine(sent: number, back: number): string {
  if (sent <= 1 && back <= 1) return '';
  const people = (n: number): string => `${n} ${plural(n, 'člověk', 'lidé', 'lidí')}`;
  return sent > back ? ` – ${back} z ${sent} lidí` : ` – ${people(back)}`;
}

/** Co nesou domů: kořist, koupené zboží, dobytek, vozy; prázdné – null. */
function haulText(payload: Record<string, unknown>): string | null {
  const items: string[] = [];
  const loot = isRecord(payload.loot) ? (payload.loot as unknown as RaidLoot) : null;
  if (loot !== null) {
    if (isRecord(loot.livestock)) items.push(...lootItems(loot));
    const goods = isRecord(loot.goods) ? (loot.goods as TradeGoods) : null;
    if (goods !== null) {
      const text = goodsText(goods);
      if (text !== 'nic') items.push(text);
    }
  }
  if (isRecord(payload.animals)) {
    const animals = formatAnimals(payload.animals as Record<string, number>);
    if (animals !== '') items.push(animals);
  }
  const carts = count(payload.carts);
  if (carts > 0) items.push(`${carts} ${plural(carts, 'cizí vůz', 'cizí vozy', 'cizích vozů')}`);
  return items.length === 0 ? null : listText(items);
}

/**
 * Věty o návratu hloučku výpravy: „Krok se vrátil z nájezdu v Lhotě – 6 z 8 lidí, 2 padli.
 * Přinesli 120 kg obilí a 3 krávy.“ Bez rozšířených polí (starší upozornění) jen „Krok se vrátil.“
 */
export function journeyReturnedText(payload: Record<string, unknown>): string {
  const leader = str(payload.leader);
  const female = payload.female === true;
  const sent = count(payload.sent);
  const back = count(payload.back);
  const detailed = sent > 0 || payload.errands !== undefined;
  if (!detailed) {
    return leader === null
      ? 'Výprava se vrátila.'
      : `${leader} se ${female ? 'vrátila' : 'vrátil'}.`;
  }
  const who = leader ?? 'Výprava';
  const verb = leader === null ? 'vrátila' : female ? 'vrátila' : 'vrátil';
  const alone = sent <= 1 && back <= 1;
  const fallen = count(payload.fallen);
  const wounded = count(payload.wounded);
  const losses = [
    ...(fallen > 0 ? [`${fallen} ${plural(fallen, 'padl', 'padli', 'padlých')}`] : []),
    ...(wounded > 0 ? [`${wounded} ${plural(wounded, 'raněn', 'ranění', 'raněných')}`] : []),
  ];
  const lossText =
    losses.length > 0 ? `${peopleLine(sent, back) === '' ? ' –' : ','} ${losses.join(', ')}` : '';
  const head = `${who} se ${verb} ${fromText(payload.errands)}${peopleLine(sent, back)}${lossText}.`;
  const sentences = [head];
  const haul = haulText(payload);
  const brought = alone && female ? 'Přinesla' : 'Přinesli';
  if (haul !== null) sentences.push(`${brought} ${haul}.`);
  const captives = count(payload.captives);
  if (captives > 0) {
    sentences.push(
      `Vedou ${formatInteger(captives)} ${plural(captives, 'zajatce', 'zajatce', 'zajatců')}.`,
    );
  }
  const days = count(payload.days);
  if (days > 0) sentences.push(`Cesta trvala ${days} ${plural(days, 'den', 'dny', 'dní')}.`);
  return sentences.join(' ');
}

/** Kořist tažení z payloadu (`RaidLoot`, i se šípy a luky) výčtem; prázdná – null. */
function campaignHaulText(payload: Record<string, unknown>): string | null {
  const loot = isRecord(payload.loot)
    ? (payload.loot as unknown as RaidLoot & { arrows?: number })
    : null;
  if (loot === null || !isRecord(loot.livestock)) return null;
  const items = lootItems(loot);
  return items.length === 0 ? null : listText(items);
}

/**
 * Věty o návratu vojska z tažení: „Vojsko se vrátilo z tažení do Lhoty – 52 z 60 mužů, 8 padlých.
 * Přineslo 400 kg obilí a 6 ovcí.“ Bez rozšířených polí (starší upozornění) dnešní text; důvody
 * `yielded` a `supplies` zůstávají a dostanou k tomu počty.
 */
export function campaignReturnedText(payload: Record<string, unknown>): string {
  const reason = payload.reason;
  const sent = count(payload.sent);
  if (sent === 0) {
    if (reason === 'yielded') return 'Vojsko se vrátilo i se zajatým vojvodou.';
    return reason === 'supplies' ? 'Vojsko se vrátilo – došlo jídlo.' : 'Vojsko se vrátilo domů.';
  }
  const back = count(payload.back);
  const target = str(payload.target);
  const fallen = count(payload.fallen);
  const wounded = count(payload.wounded);
  const parts = [
    ...(reason === 'supplies' ? ['došlo jídlo'] : []),
    back < sent ? `${back} z ${sent} mužů` : `${back} ${plural(back, 'muž', 'muži', 'mužů')}`,
    ...(fallen > 0 ? [`${fallen} ${plural(fallen, 'padl', 'padli', 'padlých')}`] : []),
    ...(wounded > 0 ? [`${wounded} ${plural(wounded, 'raněn', 'ranění', 'raněných')}`] : []),
  ];
  const head =
    reason === 'yielded' ? 'Vojsko se vrátilo i se zajatým vojvodou' : 'Vojsko se vrátilo';
  const where = target === null ? '' : ` z tažení ${toVillage(target)}`;
  const sentences = [`${head}${where} – ${parts.join(', ')}.`];
  const haul = campaignHaulText(payload);
  if (haul !== null) sentences.push(`Přineslo ${haul}.`);
  const captives = count(payload.captives);
  if (captives > 0) {
    sentences.push(
      `Vedou ${formatInteger(captives)} ${plural(captives, 'zajatce', 'zajatce', 'zajatců')}.`,
    );
  }
  return sentences.join(' ');
}
