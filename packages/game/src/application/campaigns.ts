import type {
  AlarmOwner,
  CampaignMap,
  CampaignVillage,
  JourneyState,
  ReinforcementOrigin,
} from '../domain/war';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';

// Porty kola výprav: zámek (`CampaignLock` – jméno ze starých tažení, plán 2026-12-06-groups, Úloha
// B12), mapy políček světa a vlastník varované vsi.

/** Zámek tažení – tažení počítá najednou jen jeden proces (worker nikdy nečeká). */
export interface CampaignLock {
  tryRun<T>(
    campaignId: string,
    run: () => Promise<T>,
  ): Promise<{ ran: true; value: T } | { ran: false }>;
}

/** Mapy políček světa pro tažení – krajina (se vsí z uloženého seedu) a vsi na ní. */
export interface CampaignCells {
  mapOf(cell: GridCell): Promise<CampaignMap>;
}

/**
 * Mapy výprav (výjezd, výprava, lov): políčka světa (`mapOf`) a k tomu mapa vsi v místní mřížce
 * rodu – lov odříznutého nováčka (hunting.md – Lov odříznutého nováčka; `JourneyState.localGrid`).
 */
export interface JourneyCells extends CampaignCells {
  /**
   * Mapa sídla, na kterém ves `villageId` stojí: krajina z jeho uloženého seedu a jeho vsi, bez
   * vstupů zemských stezek (místní mřížka sousedy na mapě světa nemá). Hledá se podle vsi, ne podle
   * políčka – místní políčko není políčkem světa (stejná čísla by daly cizí mapu) a sídlo, které
   * mezitím umístili na mapu světa, má krajinu stejnou. Neznámá ves nebo sídlo – chyba.
   */
  villageMapOf(villageId: string): Promise<CampaignMap>;
}

/**
 * Mapy pro výpravu `journey`: ve světě `cells` beze změny; výprava místní mřížky rodu (`localGrid`)
 * má jen domovskou mapu – krajinu domovské vsi (`villageMapOf`), nikdy políčko světa se stejnými
 * čísly. Jiné políčko nemá – lidé mapu vsi neopustí (`leavesLocalMap`), dotaz na ně je chyba.
 */
export function journeyCells(
  cells: JourneyCells,
  journey: Pick<JourneyState, 'localGrid'> & { home: Pick<CampaignVillage, 'villageId' | 'cell'> },
): CampaignCells {
  if (journey.localGrid !== true) return cells;
  const home = journey.home;
  return {
    mapOf: (cell) =>
      sameCell(cell, home.cell)
        ? cells.villageMapOf(home.villageId)
        : Promise.reject(
            new Error(`Výprava místní mřížky nemá mapu políčka (${cell.x}, ${cell.y}).`),
          ),
  };
}

/** Ves s políčkem světa, na kterém stojí. */
export interface VillageCell {
  villageId: string;
  cell: GridCell;
}

/**
 * Kdo za ves při varování rozhoduje a kam se utíká (war.md – Varování, poslové a útěk do hradiště;
 * plán 2026-11-09 – Úloha 6, Otevřené 1, 5, 6). Tažení se ptá synchronně (`CampaignWorld.alarmOf`,
 * `refugeHostsOf`, `domainOf`) – smyčka tažení odpovědi načte, když na ně takt čeká
 * (`computeCampaign`). Rod vsi = živý rod hráče, kterému ves patří (držitel sídla); vsi bez políčka
 * světa, archivované a spící (vymřelé, opuštěné) se nepočítají.
 */
export interface AlarmOwnerPort {
  /**
   * Kdo za ves rozhoduje: držitel vsi (`playerId`) a jeho rod (`houseId`; hráč bez živého rodu
   * null), `npc` – ves spravuje NPC rod (povýšený vesničan – rozhoduje pravidlo správce). Neznámá ves
   * null.
   */
  ownerOf(villageId: string): Promise<AlarmOwner | null>;
  /**
   * Kandidáti hradišť (Otevřené 1): vsi vlastního rodu kromě `villageId` a vsi přímých pánů rodu
   * (jeden stupeň vazalství), od nejbližší (shoda – menší id). Tažení si vybere ty v dosahu.
   */
  refugeHostsOf(villageId: string): Promise<VillageCell[]>;
  /**
   * Doména hradiště (Otevřené 5): vsi rodu `villageId` (i ona) a jeho přímých vazalů – vazal vazala
   * ne; od nejbližší (shoda – menší id).
   */
  domainOf(villageId: string): Promise<VillageCell[]>;
  /**
   * Odkud do vsi míří posily (plán 2026-12-10-bridge-defence – Rozhodnutí plánu 3;
   * `reinforcementOrigins`). Chybí – svět bez posil (most hodnotu posil nemá).
   */
  reinforcementsOf?(villageId: string): Promise<ReinforcementOrigin[]>;
}

/**
 * Staré vojsko (war.md – Začít znovu během nájezdu): tažení vede rod `houseId` (`CampaignState`)
 * a ten už není živým rodem hráče `living` – hráč dal Začít znovu, nová hra tažení nevede
 * (upozornění vůdci). Bod bez rodu (starší než Úloha 11) patří živému rodu hráče.
 */
export function ledByEndedHouse(
  houseId: string | undefined,
  living: { id: string } | null,
): boolean {
  return houseId !== undefined && houseId !== living?.id;
}
