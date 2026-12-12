// Pohled na panel „Rod a vazalové“ (docs/design/vassalage.md – Co hráč vidí): z dat use-casu
// `housePanel` složí portréty, štíty a dny pro rozhraní. Čistý modul – smí do prohlížeče. Nese jen
// veřejné údaje o cizích rodech (jména, věky, počty mužů); žádná id účtů, zásoby ani výzbroj.
import {
  formatInviteCode,
  type HousePanelData,
  type HungerLevel,
  type ServiceEstimate,
  type LanguageGroup,
  type PanelAgreement,
  type PanelDispute,
  type Verdict,
  type PanelAboveNode,
  type PanelTreeNode,
  type PanelPlayerActions,
  type PersonRef,
  type PublicHouse,
} from '@bohemia/game';
import { houseNameOf, negotiationView, type NegotiationView } from './negotiation-view';
import { personPortrait, type PersonPortraitIcon } from './person-view';
import { plural } from './village-format';

const DAY_MS = 86_400_000;

/** Muž rodu: portrét podle věku, jméno (pokud ho má) a věk – do popisku. */
export interface PortraitView {
  icon: PersonPortraitIcon;
  name: string | null;
  age: number;
  /** Popisek: „Jan, 34 let“ (a ves, ve které žije). */
  label: string;
  /** Ves muže – klik na portrét přepne na ni. */
  villageId: string;
  /** Senior rodu – stolec. */
  senior: boolean;
  /** Hráčův muž – praporec. */
  lord: boolean;
}

/** Odkaz na cizí rod: hlava rodu (portrét, jméno), počet mužů (štít) a vzdálenost. */
export interface HouseLinkView {
  houseId: string;
  icon: PersonPortraitIcon;
  lordName: string | null;
  men: number;
  distance: number;
  /** Jazyková skupina rodu (ikona jazyka – newcomers.md, Jazyková skupina). */
  language: LanguageGroup;
  /** Popisek: „Boleslav – 3 muži, 12 polí daleko“. */
  label: string;
  /** Akce vůči rodu (jen v seznamu hráčů): důvody zašednutí, null = smí. */
  actions?: PlayerActionsView;
}

/** Tlačítka u cizího hráče; text je důvod, proč tlačítko nejde (null = jde). */
export interface PlayerActionsView {
  offer: string | null;
  request: string | null;
  /** Rod už je zablokovaný. */
  blocked: boolean;
  /** Opovědět válku: důvod zašednutí (ochrana, běžící válka, jednání), null = smí. */
  war: string | null;
}

/** Válka hráčova rodu v panelu války: s kým, od kdy (herní den) a jak začala. */
export interface WarView {
  warId: string;
  other: HouseLinkView;
  startedDay: number;
  how: 'declared' | 'ambush';
  /** Poslední střet (herní den). */
  lastClashDay: number;
  /** Popisek: „Ctibor – opověď“ / „Ctibor – přepadení“. */
  label: string;
  /** Vsi protivníka, které rodokmen zná (kvůli mužům od 16 let); mapu vsi neznáme. */
  otherVillages: { id: string; name: string; settlementId: string; asleep: boolean }[];
}

/** Spor hráčova rodu v panelu (vassalage.md – Mír a spory). */
export interface DisputeView {
  id: string;
  role: PanelDispute['role'];
  lord: HouseLinkView;
  plaintiff: HouseLinkView;
  defendant: HouseLinkView;
  /** Jména hlav rodů do vět („Dalibor žaluje Ctibora“). */
  lordName: string;
  plaintiffName: string;
  defendantName: string;
  message: string;
  statement: string | null;
  status: 'filed' | 'judged';
  verdict: Verdict | null;
  canJudge: boolean;
  canAnswer: boolean;
}

/** Spoluvazal, kterého hráč smí žalovat před společným pánem. */
export interface FellowView {
  house: HouseLinkView;
  name: string;
}

/** Vydaná pozvánka k zobrazení. */
export interface InviteView {
  /** Kód bez pomlčky (do odkazu). */
  code: string;
  /** Kód po čtveřicích (`BH7K-M2QX`). */
  display: string;
  state: 'open' | 'used';
  /** U nevyužité: zbývající dny platnosti (aspoň 1, dokud platí). */
  daysLeft: number | null;
  /** U využité: pozvaný rod (odkaz do seznamu), nebo null. */
  invitee: HouseLinkView | null;
  /** Pozvaný se rozehrál – ikona nástupnictví. */
  played: boolean;
  /** Popisek: „Platí ještě 5 dní“ / „Pozvaný hraje“ … */
  label: string;
}

/** Ves ve správě jiného rodu v panelu (tlačítko Odvolat). */
export interface StewardshipView {
  villageId: string;
  villageName: string;
  /** Správce vsi (vazal rodu), nebo null, když ho panel nezná. */
  steward: HouseLinkView | null;
}

/** Jídlo domény v panelu (hillfort.md – Přehled jídla domény); čísla v kg obilí. */
export interface DomainFoodView {
  villages: {
    villageId: string;
    name: string;
    growsKg: number;
    needsKg: number;
    balanceKg: number;
  }[];
  /** Vazal s domluvenou dávkou; rod nemusí být v seznamu vazalů (pak `house` chybí). */
  vassals: { houseId: string; house: HouseLinkView | null; grainKg: number; cattle: number }[];
  totalKg: number;
}

export interface HouseView {
  /** Hráč má živý rod. */
  hasHouse: boolean;
  /** Id hráčova rodu (strana podmínek jednání); prázdné bez rodu. */
  ownHouseId: string;
  own: PortraitView[];
  /** Nevyužitá nástupnictví bez losu – pečeť s počtem (0 = bez pečeti). */
  successionCredits: number;
  lords: HouseLinkView[];
  vassals: HouseLinkView[];
  others: HouseLinkView[];
  invites: InviteView[];
  freeInviteSlots: number;
  /** Otevřená jednání hráčova rodu, na tahu jsou první. */
  negotiations: NegotiationView[];
  /** Dohody hráčova rodu: podmínky, neplnění (zlomená pečeť) a id pro vypovězení. */
  agreements: PanelAgreement[];
  /** Strom vazalů pod hráčem po patrech (hloubka, pán, podmínky, hlad, štít). */
  tree: PanelTreeNode[];
  /** Strom pánů nad hráčem po patrech (hloubka, vazal o patro níž) – jen veřejné údaje. */
  treeAbove: PanelAboveNode[];
  /**
   * Hlad a štít (muži schopní služby) hráčova rodu a jeho přímých pánů a vazalů podle id rodu – cizí
   * rody jen odhadem (groups.md – 12j), vlastní přesně (`low` = `high`).
   */
  status: Record<string, { hunger: HungerLevel | null; shield: ServiceEstimate }>;
  /** Vsi rodu ve správě jiných rodů (Odvolat): ves a jméno správce. */
  stewardships: StewardshipView[];
  /** Aktivní války rodu (zkřížené oštěpy v liště, panel války). */
  wars: WarView[];
  /** Spory rodu (jako pán, žalobce, obžalovaný), nejnovější první. */
  disputes: DisputeView[];
  /** Spoluvazalové – tlačítko žaloby. */
  fellows: FellowView[];
  /** Jídlo domény; null – řada se neukáže. */
  domainFood: DomainFoodView | null;
  /** Čekající věci (jednání a spory na tahu hráče, Odvody pánům) – pečeť u knihy v liště. */
  waiting: number;
  /** Rod je odříznutý nováček – ještě není na mapě světa (newcomers.md). */
  isolated: boolean;
  /** Důvod, proč teď nejde vydat pozvánku; null – smí. */
  inviteReason: string | null;
}

/** Počet let k popisku („1 rok“, „2 roky“, „5 let“). */
function years(age: number): string {
  return `${age} ${plural(age, 'rok', 'roky', 'let')}`;
}

function portraitOf(
  man: {
    name: string | null;
    age: number;
    villageName: string;
    villageId: string;
    personId: number;
  },
  marks: { senior: PersonRef | null; lord: PersonRef | null },
): PortraitView {
  const icon = personPortrait({ age: man.age, sex: 'male' });
  const is = (ref: PersonRef | null): boolean =>
    ref !== null && ref.villageId === man.villageId && ref.personId === man.personId;
  const who = man.name !== null ? `${man.name}, ${years(man.age)}` : years(man.age);
  return {
    icon,
    name: man.name,
    age: man.age,
    label: `${who} – ${man.villageName}`,
    villageId: man.villageId,
    senior: is(marks.senior),
    lord: is(marks.lord),
  };
}

/** Akce vůči cizímu rodu k tlačítkům (řádek Hráči i klik na rod stromu vazalů). */
export function playerActionsView(actions: PanelPlayerActions): PlayerActionsView {
  return {
    offer: actions.offer,
    request: actions.request,
    blocked: actions.blockedByMe,
    war: actions.war,
  };
}

/** Rod jako odkaz: hlava rodu je muž se jménem `lordName`, jinak nejstarší muž. */
export function houseLinkOf(house: PublicHouse, actions?: PanelPlayerActions): HouseLinkView {
  const lord =
    house.men.find((m) => house.lordName !== null && m.name === house.lordName) ??
    [...house.men].sort((a, b) => b.age - a.age)[0] ??
    null;
  const icon = personPortrait({ age: lord?.age ?? 30, sex: 'male' });
  const men = house.men.length;
  const name = house.lordName ?? 'Rod bez jména';
  return {
    houseId: house.houseId,
    icon,
    lordName: house.lordName,
    men,
    distance: house.distance,
    language: house.language,
    label: `${name} – ${men} ${plural(men, 'muž', 'muži', 'mužů')}`,
    ...(actions ? { actions: playerActionsView(actions) } : {}),
  };
}

/**
 * Strom do pořadí k zobrazení: každý rod hned pod rodem o patro blíž hráči (do hloubky), sourozenci
 * podle pořadí v datech. Do opakovaného výskytu (`repeat`) se nesestupuje – jeho rody patří pod
 * rozvinutý výskyt (family-tree.md – Vazalové). Uzly, jejichž rod o patro blíž chybí, jdou na konec.
 */
function orderBy<T extends { house: PublicHouse; repeat?: true }>(
  tree: readonly T[],
  rootHouseId: string,
  closerOf: (node: T) => string,
): T[] {
  const out: T[] = [];
  const seen = new Set<T>();
  const walk = (closerId: string): void => {
    for (const node of tree) {
      if (closerOf(node) !== closerId || seen.has(node)) continue;
      seen.add(node);
      out.push(node);
      if (!node.repeat) walk(node.house.houseId);
    }
  };
  walk(rootHouseId);
  for (const node of tree) if (!seen.has(node)) out.push(node);
  return out;
}

/** Strom vazalů pod hráčem do pořadí k zobrazení: každý vazal hned pod svým pánem. */
export function orderTree(tree: readonly PanelTreeNode[], rootHouseId: string): PanelTreeNode[] {
  return orderBy(tree, rootHouseId, (node) => node.parentHouseId);
}

/** Strom pánů nad hráčem do pořadí k zobrazení: každý pán hned pod svým vazalem. */
export function orderTreeAbove(
  tree: readonly PanelAboveNode[],
  rootHouseId: string,
): PanelAboveNode[] {
  return orderBy(tree, rootHouseId, (node) => node.childHouseId);
}

/** Pohled na panel; `nowMs` je skutečný čas serveru (dny do konce platnosti pozvánek). */
export function houseView(data: HousePanelData, nowMs: number): HouseView {
  const negotiations = data.negotiations
    .map((n) => negotiationView(n, data.own?.houseId ?? '', houseLinkOf(n.other)))
    .sort((a, b) => Number(b.myTurn) - Number(a.myTurn));
  return {
    hasHouse: data.hasHouse,
    ownHouseId: data.own?.houseId ?? '',
    isolated: data.isolated,
    inviteReason: data.inviteReason,
    // nejstarší první (seniorát je podle věku)
    own: [...(data.own?.men ?? [])]
      .sort((a, b) => b.age - a.age)
      .map((m) =>
        portraitOf(m, { senior: data.own?.senior ?? null, lord: data.own?.lord ?? null }),
      ),
    successionCredits: data.own?.successionCredits ?? 0,
    agreements: data.agreements,
    tree: data.tree,
    treeAbove: data.treeAbove,
    status: {
      ...data.status,
      ...(data.own
        ? {
            [data.own.houseId]: {
              hunger: data.own.hunger,
              shield: { low: data.own.shield, high: data.own.shield },
            },
          }
        : {}),
    },
    lords: data.lords.map((h) => houseLinkOf(h)),
    vassals: data.vassals.map((h) => houseLinkOf(h)),
    others: data.others.map((h) => houseLinkOf(h, data.actions[h.houseId])),
    invites: data.invites.map((invite): InviteView => {
      if (invite.state === 'open') {
        const daysLeft = Math.max(1, Math.ceil((invite.validUntil.getTime() - nowMs) / DAY_MS));
        return {
          code: invite.code,
          display: formatInviteCode(invite.code),
          state: 'open',
          daysLeft,
          invitee: null,
          played: false,
          label: `Platí ještě ${daysLeft} ${plural(daysLeft, 'den', 'dny', 'dní')}`,
        };
      }
      return {
        code: invite.code,
        display: formatInviteCode(invite.code),
        state: 'used',
        daysLeft: null,
        invitee: invite.house ? houseLinkOf(invite.house) : null,
        played: invite.played,
        label: invite.played ? 'Pozvaný se rozehrál' : 'Pozvaný přijal pozvánku',
      };
    }),
    freeInviteSlots: data.freeInviteSlots,
    stewardships: data.stewardships.map((st) => {
      const house = data.vassals.find((h) => h.houseId === st.stewardHouseId);
      return {
        villageId: st.villageId,
        villageName: st.villageName,
        steward: house ? houseLinkOf(house) : null,
      };
    }),
    negotiations,
    wars: data.wars.map((w): WarView => {
      const other = houseLinkOf(w.other);
      return {
        warId: w.warId,
        other,
        startedDay: w.startedDay,
        how: w.how,
        lastClashDay: w.lastClashDay,
        label: `${houseNameOf(w.other)} – ${w.how === 'declared' ? 'opověď' : 'přepadení'}`,
        otherVillages: [
          ...new Map(w.other.men.map((m) => [m.villageId, m.villageName])).entries(),
        ].map(([id, name]) => ({ id, name, settlementId: id, asleep: false })),
      };
    }),
    disputes: data.disputes.map((d): DisputeView => ({
      id: d.id,
      role: d.role,
      lord: houseLinkOf(d.lord),
      plaintiff: houseLinkOf(d.plaintiff),
      defendant: houseLinkOf(d.defendant),
      lordName: houseNameOf(d.lord),
      plaintiffName: houseNameOf(d.plaintiff),
      defendantName: houseNameOf(d.defendant),
      message: d.message,
      statement: d.statement,
      status: d.status,
      verdict: d.verdict,
      canJudge: d.canJudge,
      canAnswer: d.canAnswer,
    })),
    fellows: data.fellows.map((f) => ({ house: houseLinkOf(f.house), name: houseNameOf(f.house) })),
    domainFood: data.domainFood
      ? {
          villages: data.domainFood.villages.map((v) => ({
            ...v,
            balanceKg: v.growsKg - v.needsKg,
          })),
          vassals: data.domainFood.vassals.map((v) => {
            const house = data.vassals.find((h) => h.houseId === v.houseId);
            return { ...v, house: house ? houseLinkOf(house) : null };
          }),
          totalKg: data.domainFood.totalKg,
        }
      : null,
    waiting:
      negotiations.filter((n) => n.myTurn).length +
      data.disputes.filter((d) => d.canJudge || d.canAnswer).length +
      data.agreements.filter((a) => a.other === 'lord' && a.levyYears !== null).length,
  };
}
