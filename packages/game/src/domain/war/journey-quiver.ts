import { quiverOf } from './arrows';
import type { BattleAttacker, Fighter } from './battle';
import type { JourneyMember, JourneyState, LootArms, PartyArcher } from './journey-types';
import { WAR } from './rules-war';

// Luk a toulec lidí výpravy (docs/design/archery.md – Pravidla 1, 4, 5; plán luku – Úloha 5a):
// toulec nese člověk výpravy (`JourneyMember.quiver`), ves ho po dobu pryč nemění. V boji ubývá
// výstřelem a přibývá sbíráním (`battle.ts`), po boji strana, která bojiště udrží, doplní toulce
// a zbytek šípů a luky padlých nese domů (`lootArms`). Čisté funkce, pevné pořadí lidí.

const FULL = WAR.archery.quiver;

/** Má člověk výpravy luk? `hasBow`; chybí (bod před toulcem) – luk má muž rodu (`line`). */
export function memberHasBow(m: Pick<JourneyMember, 'hasBow' | 'line'>): boolean {
  return m.hasBow ?? m.line === true;
}

/** Šípy v toulci člověka výpravy: bez luku 0, chybí `quiver` – plný toulec. */
export function memberQuiver(m: Pick<JourneyMember, 'hasBow' | 'line' | 'quiver'>): number {
  return memberHasBow(m) ? (m.quiver ?? FULL) : 0;
}

/** Zapíše toulec člověka výpravy (plný – pole zmizí). Mutuje `m`. */
export function setMemberQuiver(m: JourneyMember, quiver: number): void {
  if (quiver >= FULL) delete m.quiver;
  else m.quiver = Math.max(0, quiver);
}

/** Luk a toulec člověka výpravy do útočníka boje – jen co se liší od výchozího (luk = muž rodu, plný). */
export function attackerBow(
  m: Pick<JourneyMember, 'hasBow' | 'line' | 'quiver' | 'disarmed'>,
): Pick<BattleAttacker, 'bow' | 'quiver'> {
  // odzbrojený luk nese, ale nestřílí
  if (m.disarmed === true) return {};
  const bow = memberHasBow(m);
  return {
    ...(bow !== (m.line === true) ? { bow } : {}),
    ...(bow && m.quiver !== undefined ? { quiver: m.quiver } : {}),
  };
}

/**
 * Lidé `men` hloučku s lukem a toulcem do fakt skupiny (`PartyPresence` – `archers`): jen liší-li se
 * hlouček od výchozího stavu (luk má právě muž rodu, toulec plný), jinak null.
 */
export function archersOfMembers(men: readonly JourneyMember[]): PartyArcher[] | null {
  const plain = men.every(
    (m) => m.hasBow === undefined && m.quiver === undefined && m.disarmed === undefined,
  );
  if (plain) return null;
  return men
    .filter((m) => memberHasBow(m) && m.disarmed !== true)
    .map((m) => ({ personId: m.ref.personId, quiver: memberQuiver(m) }));
}

/** Toulce bojovníků `men` s lukem, kteří nepadli (`army-losses.quivers` – id osoby → šípy). */
export function quiversOf(men: readonly Fighter[]): Record<string, number> | null {
  const out: Record<string, number> = {};
  let any = false;
  for (const f of men) {
    if (!f.bow || (f.state === 'down' && f.killed)) continue;
    out[String(f.ref)] = quiverOf(f);
    any = true;
  }
  return any ? out : null;
}

/**
 * Toulce lidí `men`, kteří jdou domů (`away-ends.quivers`): jen s lukem a neplným toulcem – chybí =
 * plný. Null – všichni plní nebo bez luku.
 */
export function quiversHome(men: readonly JourneyMember[]): Record<string, number> | null {
  const out: Record<string, number> = {};
  let any = false;
  for (const m of men) {
    const q = memberQuiver(m);
    if (!memberHasBow(m) || q >= FULL) continue;
    out[String(m.ref.personId)] = q;
    any = true;
  }
  return any ? out : null;
}

/**
 * Toulce `quivers` (id osoby → šípy) lidem skupiny `party` výpravy (`army-losses`); kdo v mapě není,
 * beze změny. Mutuje stav.
 */
export function applyQuivers(
  s: JourneyState,
  party: number,
  quivers: Readonly<Record<string, number>>,
): void {
  const groups = new Set(s.groups.filter((g) => g.party === party).map((g) => g.id));
  for (const m of s.members) {
    if (m.status !== 'active' || m.captive !== undefined || !groups.has(m.group)) continue;
    const q = quivers[String(m.ref.personId)];
    if (q !== undefined && memberHasBow(m)) setMemberQuiver(m, q);
  }
}

/** Kořist bojiště `add` (šípy a luky) do výpravy (`lootArms`). Mutuje stav. */
export function addLootArms(s: JourneyState, add: LootArms): void {
  if (add.arrows <= 0 && add.bows <= 0) return;
  const loot = (s.lootArms ??= { arrows: 0, bows: 0 });
  loot.arrows += Math.max(0, add.arrows);
  loot.bows += Math.max(0, add.bows);
}

/**
 * Díl kořisti bojiště, který nese domů hlouček s `living` živými lidmi z `active` živých lidí výpravy
 * (`lootHome`): podle počtu lidí, celá čísla dolů – poslední hlouček vezme zbytek. Zmenší `lootArms`
 * (mutuje stav); nic – null.
 */
export function takeLootArms(s: JourneyState, living: number, active: number): LootArms | null {
  const loot = s.lootArms;
  if (!loot || living <= 0 || active <= 0) return null;
  const all = living >= active;
  const arrows = all ? loot.arrows : Math.floor((loot.arrows * living) / active);
  const bows = all ? loot.bows : Math.floor((loot.bows * living) / active);
  loot.arrows -= arrows;
  loot.bows -= bows;
  if (loot.arrows <= 0 && loot.bows <= 0) delete s.lootArms;
  return arrows > 0 || bows > 0 ? { arrows, bows } : null;
}
