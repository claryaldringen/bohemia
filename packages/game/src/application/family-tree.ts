import { dateOfDayIndex } from '../domain/calendar';
import {
  ageYears,
  familyTreeOf,
  lordHistoryFromStates,
  stewardDepartureMother,
} from '../domain/village';
import type {
  FamilyLinks,
  FamilyRelative,
  FamilyVillage,
  FoundedFrom,
  Sex,
  VillageState,
} from '../domain/village';
import type { House, HouseLordRecord, HouseRepository, PersonRef } from './houses';
import type { SettlementRepository } from './settlements';
import type { VillageRecord, VillageRepository } from './villages';

// Rodokmen rodu hráče (family-tree.md – Rod – rodokmen, Historie hlav rodu; plán
// 2026-12-12-family-tree – Rozhodnutí plánu 3–5, 9, 10): převod historie hlav pro rody, které hrají
// už před rodokmenem, a strom rodu pro záložku Rod v knize. Načte se jen při otevření záložky.

/** Závislosti převodu historie hlav. */
export interface LordHistoryDeps {
  houses: Pick<HouseRepository, 'lordHistory' | 'fillLordHistory'>;
  villages: Pick<VillageRepository, 'find'>;
}

/** Závislosti rodokmenu. */
export interface FamilyTreeDeps {
  houses: Pick<HouseRepository, 'activeOf' | 'lordHistory' | 'fillLordHistory'>;
  settlements: Pick<SettlementRepository, 'listActive'>;
  villages: Pick<VillageRepository, 'find' | 'listBySettlement'>;
}

/** Roky vlády hlavy rodu; `toYear` null – vládne dnes. */
export interface FamilyReign {
  fromYear: number;
  toYear: number | null;
}

/**
 * Žijící člověk rodokmenu – jméno (null – bez jména), pohlaví (null – stav vsi z doby před
 * příbuzenstvím, kinship.md) a věk v celých letech.
 */
export interface FamilyPerson {
  name: string | null;
  sex: Sex | null;
  age: number;
}

/** Řádek stromu rodu v pořadí stromu (do hloubky, děti pod otcem od nejstaršího). */
export interface FamilyMember {
  /** Patro – kořen 0. */
  depth: number;
  /** Řádek otce; kořen null. */
  fatherIndex: number | null;
  /** Žijící člen rodu; null – zemřelý (spojka nebo hlava rodu). */
  living: FamilyPerson | null;
  /** Jméno zemřelého, zná-li ho hra; u žijících null (jméno je v `living`). */
  name: string | null;
  /** Roky vlády, byl-li hlavou rodu; jinak null. */
  reign: FamilyReign | null;
  /** Senior rodu (stolec – seniorate.md), naposledy zapsaný. */
  senior: boolean;
  /** Manželky žijícího muže rodu – hlavní první. */
  wives: FamilyPerson[];
}

/**
 * Rodokmen: strom rodu (`tree`) a hlavy z historie, které strom nezná (`unknownHeads` – osoba mimo
 * vsi rodu; řada nad stromem, od nejstarší). Prázdný – rod bez vsí nebo hlava na cestě.
 */
export interface FamilyTreeData {
  unknownHeads: { name: string | null; reign: FamilyReign }[];
  tree: FamilyMember[];
}

const EMPTY: FamilyTreeData = { unknownHeads: [], tree: [] };

/**
 * Historie hlav rodu; rod, který ji ještě nemá (hraje už před rodokmenem), ji dostane převodem ze
 * stavů vsí (`lordHistoryFromStates`): ves hlavy (`house.lord`) a její mateřská ves
 * (`foundedFrom`, u vsi syna ze schránky správce klíč založení). Převod se zapíše jednou
 * (`fillLordHistory` – ze souběžných volání uspěje jedno). Stavy, které volající už má, předá
 * v `loaded` (bez dalšího čtení). Rod bez hlavy nebo s nenačitatelnou vsí hlavy – prázdná historie.
 */
export async function ensureLordHistory(
  deps: LordHistoryDeps,
  house: Pick<House, 'id' | 'lord' | 'successionDay'>,
  loaded: ReadonlyMap<string, VillageState> = new Map(),
): Promise<HouseLordRecord[]> {
  const history = await deps.houses.lordHistory(house.id);
  if (history.length > 0 || house.lord === null) return history;
  const stateOf = async (villageId: string): Promise<VillageState | undefined> =>
    loaded.get(villageId) ?? (await deps.villages.find(villageId))?.state;
  const head = await stateOf(house.lord.villageId);
  if (head === undefined) return history;
  const motherId = head.foundedFrom?.villageId ?? stewardDepartureMother(head.origin);
  const mother = motherId === null ? undefined : await stateOf(motherId);
  const rows = lordHistoryFromStates({
    headVillage: { villageId: house.lord.villageId, state: head },
    motherVillage:
      motherId === null || mother === undefined ? null : { villageId: motherId, state: mother },
    head: house.lord.personId,
    successionDay: house.successionDay,
  });
  await deps.houses.fillLordHistory(house.id, rows);
  return deps.houses.lordHistory(house.id);
}

const sameRef = (ref: PersonRef | null, living: FamilyRelative): boolean =>
  ref !== null && ref.villageId === living.villageId && ref.personId === living.person.id;

function personOf(relative: FamilyRelative, today: number): FamilyPerson {
  const p = relative.person;
  return { name: p.name ?? null, sex: p.sex ?? null, age: ageYears(p.bornDay, today) };
}

function reignOf(record: HouseLordRecord): FamilyReign {
  return {
    fromYear: dateOfDayIndex(record.fromDay).year,
    toYear: record.toDay === null ? null : dateOfDayIndex(record.toDay).year,
  };
}

/**
 * Rodokmen rodu hráče (family-tree.md – Rod – rodokmen): načte stavy všech vsí rodu (jen při
 * otevření záložky Rod – pokryje i dcery zemřelých mužů rodu ve vsi bez muže rodu), převede historii
 * hlav, nemá-li ji rod, a složí strom rodu (`familyTreeOf`), kde kmen – hlavy rodu s roky vlády – je
 * osou stromu. Roky a věky počítá tady, pohled je jen skládá do popisků. Vsi se ve výstupu
 * neukazují (Martin 12. 12. 2026: „sídla můžeš vynechat“).
 */
export async function familyTree(
  deps: FamilyTreeDeps,
  input: { playerId: string; today: number },
): Promise<FamilyTreeData> {
  const house = await deps.houses.activeOf(input.playerId);
  const lord = house?.lord;
  if (!house || !lord) return EMPTY;
  const records: VillageRecord[] = [];
  for (const settlement of await deps.settlements.listActive(input.playerId)) {
    records.push(...(await deps.villages.listBySettlement(settlement.id)));
  }
  const villages: FamilyVillage[] = records.map((v) => ({ villageId: v.id, state: v.state }));
  const loaded = new Map(records.map((v) => [v.id, v.state]));
  // hlava na cestě (ve své vsi není) – strom by ji ukázal jako zemřelou
  if (!loaded.get(lord.villageId)?.people.some((p) => p.id === lord.personId)) return EMPTY;
  const history = await ensureLordHistory(deps, house, loaded);
  const links: FamilyLinks = new Map(
    [...loaded].flatMap(([id, state]): [string, FoundedFrom][] =>
      state.foundedFrom ? [[id, state.foundedFrom]] : [],
    ),
  );
  const nodes = familyTreeOf(villages, links, history);
  const placed = new Set(nodes.flatMap((n) => (n.reign === null ? [] : [n.reign])));
  return {
    unknownHeads: history
      .filter((_, i) => !placed.has(i))
      .map((r) => ({ name: r.name, reign: reignOf(r) })),
    tree: nodes.map((n) => {
      const record = n.reign === null ? undefined : history[n.reign];
      return {
        depth: n.depth,
        fatherIndex: n.fatherIndex,
        living: n.living ? personOf(n.living, input.today) : null,
        name: n.name,
        reign: record ? reignOf(record) : null,
        senior: n.living !== null && sameRef(house.senior, n.living),
        wives: n.wives.map((w) => personOf(w, input.today)),
      };
    }),
  };
}
