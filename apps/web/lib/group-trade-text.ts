import type { FetchSent, GroupTradeReason, TradeGoods, TradeSpotRefusal } from '@bohemia/game';
import { coinsText, goodsText } from './trade-names';

// Věty Obchodu skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 7). Jedno místo pro důvod odmítnutí – u kurzoru (rozkaz), v dialogu, v upozornění a v tooltipu
// zašedlého tlačítka. Čistý modul, smí i do prohlížeče.

/** Důvod, proč se Obchod nepovedl (náhled, rozkaz i krok výpravy). */
export type TradeRefusal = GroupTradeReason | TradeSpotRefusal;

/** Věta důvodu odmítnutí obchodu pro hráče. */
export function tradeRefusalText(reason: TradeRefusal): string {
  switch (reason) {
    case 'bad-order':
      return 'Tohle nejde.';
    case 'nothing-offered':
      return 'Ves nic nenabízí.';
    case 'not-sold':
      return 'Ves tolik neprodá.';
    case 'not-bought':
      return 'Ves tolik nekoupí.';
    case 'host-no-coins':
      return 'Ves nemá čím zaplatit.';
    case 'busy':
    case 'engaged':
      return 'Skupina teď nemůže obchodovat.';
    case 'npc-led':
      return 'Skupinu vede jiný.';
    case 'no-host':
    case 'trade-not-here':
    case 'nobody':
      return 'Tady se neobchoduje.';
    case 'war':
    case 'at-war':
      return 'Rod vsi je s vámi ve válce.';
    case 'price':
      return 'Cena mezitím vzrostla.';
    case 'no-coins':
      return 'Rod na to nemá mince.';
    case 'no-room':
      return 'Skupina to neunese.';
  }
}

/**
 * Souhrn provedeného obchodu z pohledu skupiny: co prodala (`sold`), co koupila (`bought`) a mince
 * rodu – zaplatil `pay`, nebo dostal `receive` (jedna ze dvou; zboží za zboží bez mincí je dovolené).
 */
export function groupTradedText(
  sold: TradeGoods,
  bought: TradeGoods,
  pay: number,
  receive: number,
): string {
  const has = (goods: TradeGoods): boolean => Object.values(goods).some((n) => (n ?? 0) > 0);
  const parts = [
    ...(has(sold) ? [`prodala ${goodsText(sold)}`] : []),
    ...(has(bought) ? [`koupila ${goodsText(bought)}`] : []),
  ];
  const coins =
    pay > 0
      ? [`rod zaplatil ${coinsText(pay)}`]
      : receive > 0
        ? [`rod dostal ${coinsText(receive)}`]
        : [];
  return `Skupina obchodovala – ${parts.join(', ')}${
    coins.length > 0 ? (parts.length > 0 ? '; ' : '') + coins[0] : ''
  }.`;
}

/** Důvod, proč výprava pro věci nevyrazila (`FetchSent`); odešla – null. */
export function fetchSentText(sent: FetchSent): string | null {
  switch (sent) {
    case 'sent':
      return null;
    case 'nobody':
      return 'Ves nemá dost volných lidí.';
    case 'not-at-war':
      return 'Rod vsi s vámi není ve válce.';
    case 'bad':
      return 'Tohle nejde.';
    case 'unreachable':
      return 'Tam se nedá dojít.';
  }
}
