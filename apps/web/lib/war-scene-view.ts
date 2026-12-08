import {
  BREAKOUT_BLOCKED,
  dateOfDayIndex,
  msOfTick,
  realTimeOf,
  type WarSceneBattle,
  type WarSceneView,
  type WorldClock,
} from '@bohemia/game';
import type { ForeignMap, ForeignMapTrails } from './foreign-map';
import { sceneBattle } from './scene/army';
import type { SceneWar } from './scene/army-renderer';
import type { SceneAlarm } from './scene/refugee-march';
import { planFlight, type FleeWalk } from './scene/villager-plan';

// Válka ve scéně vlastní mapy (war.md – Ve scéně – napojení na hru): odpověď serveru
// (`WarSceneView` – už po mlze války) na snímek pro scénu (`LandscapeScene.setWar`). Jen převod,
// žádná herní logika – co hráč smí vidět, rozhodl server.

export type { WarSceneView };

/** Odpověď `GET /api/war-scene/[sídlo]` – válka na mapě, nebo chyba (401 bez session). */
export type WarSceneResponse = { war: WarSceneView | null } | { error: string };

/** Klíč stavu války ve scéně (`none`, jinak `<tažení>@<takt>`) – server-events.md – Válka. */
export { warSceneKey } from './server-events/protocol';

/** Odpověď `GET /api/journey?map=x,y` – krajina cizí mapy, nebo chyba (404 – mapu nezná). */
export type ForeignMapResponse = { map: ForeignMap } | { error: string };
/** Odpověď `?map=<x>,<y>&trails` – jen pokračování stezek cizí mapy výjezdu. */
export type ForeignTrailsResponse = { trails: ForeignMapTrails } | { error: string };

/**
 * Snímek války pro scénu: boj (hradby z odpovědi), nebo pochod. Na vlastní mapě bez závoje mlhy
 * (návrh Clauda – svou zem hráč zná; cizí muže mimo dohled server neposlal).
 * Padlí leží do konce herního dne boje (server pošle rozhodnutý boj jen s padlými a raněnými).
 * Útěk vsi do lesa (`flightOf`), odehnané stádo s vojskem (`herdOf`), průvod uprchlíků a posel
 * (`alarmOf`) – scéna se zapne i bez vojska na mapě.
 */
export function sceneWarOf(view: WarSceneView | null, world: WorldClock): SceneWar | null {
  const alarm = view ? alarmOf(view) : null;
  if (!view || (!view.battle && !view.march && !alarm)) return null;
  return {
    battle: view.battle ? sceneBattle(view.battle, view.battle.walls) : null,
    march: view.march
      ? {
          members: view.march.members.map((m) => ({ ...m })),
          groups: view.march.groups.map((g) => ({
            ...g,
            pos: { ...g.pos },
            heading: { ...g.heading },
          })),
          // takt snímku – mezi dvěma dotazy jde pochod plynule (army.ts – `marchAt`)
          tick: view.tick,
        }
      : null,
    flight: flightOf(view, world),
    herd: herdOf(view),
    alarm,
    fog: null,
    dayEndMs: realTimeOf(dateOfDayIndex(view.day + 1), world),
  };
}

/**
 * Boj skupin pro scénu (plán 2026-12-06-groups – Úloha A4; `sceneFightOf`): jen boj (u nájezdu na
 * ves s hradbami vsi – Úloha B4c), bez pochodu a útěku vsi; mlhu cizí mapy kreslí výprava (stopa
 * rodu). Žádný boj – null.
 */
export function fightWarOf(battle: WarSceneBattle | null): SceneWar | null {
  if (!battle) return null;
  return {
    battle: sceneBattle(battle, battle.walls),
    march: null,
    flight: null,
    herd: null,
    fog: null,
    dayEndMs: null,
  };
}

/** Nejvýš tolik kusů dobytka kreslí scéna ve stádu (výkon – víc kusů je jen hustší hlouček). */
export const SCENE_HERD_MAX = 24;

/**
 * Útěk vsi do lesa pro scénu (war.md – Napadená ves): každý od svého domu k okraji lesa své skupiny
 * domů (`planFlight` po dveřích lesa), od taktu, kdy ves utekla. Lidé doběhnou a zmizí v lese.
 * Takt neznámý (`startTick` null – starší stav tažení) – už jsou v lese, nic se nekreslí (null).
 */
export function flightOf(view: WarSceneView, world: WorldClock): SceneWar['flight'] {
  const f = view.flight;
  if (!f || f.people.length === 0 || f.startTick === null) return null;
  const walks: FleeWalk[] = f.forests.flatMap((forest, i) =>
    planFlight(
      f.people
        .filter((p) => p.forest === i)
        .map((p) => ({
          id: p.id,
          home: { x: p.home.x, z: p.home.z },
          kind: p.kind,
          child: p.child,
          carries: p.carries,
        })),
      forest,
    ),
  );
  return {
    walks,
    startMs: msOfTick(f.startTick, world),
    herd: Math.min(f.herd, SCENE_HERD_MAX),
  };
}

/** Odehnané stádo za skupinou vojska, se kterou jde (poloha a směr chůze skupiny). */
export function herdOf(view: WarSceneView): SceneWar['herd'] {
  const h = view.march?.herd;
  const g = h ? view.march?.groups.find((x) => x.id === h.group) : undefined;
  if (!h || !g || h.count <= 0) return null;
  return {
    lead: { x: g.pos.x, z: g.pos.z },
    heading: { x: g.heading.x, z: g.heading.z },
    count: Math.min(h.count, SCENE_HERD_MAX),
  };
}

/**
 * Průvody uprchlíků a běžící poslové na mapě pro scénu (war.md – Varování, poslové a útěk do
 * hradiště; Ú14): lidé s nůšemi, stádo za nimi (nejvýš `SCENE_HERD_MAX` kusů), posel; takt snímku
 * pro plynulý posun (`alarmAt`). null – žádné.
 */
export function alarmOf(view: WarSceneView): SceneAlarm | null {
  const refugees = (view.refugeMarch ?? []).map((r) => ({
    key: r.refId,
    mode: r.mode,
    pos: { x: r.pos.x, z: r.pos.z },
    heading: { x: r.heading.x, z: r.heading.z },
    people: r.people.map((p) => ({ kind: p.kind, child: p.child, carries: p.carries })),
    herd: Math.min(r.herd, SCENE_HERD_MAX),
    moving: r.moving,
  }));
  const messengers = (view.messengers ?? []).map((m) => ({
    key: m.refId,
    pos: { x: m.pos.x, z: m.pos.z },
    heading: { x: m.heading.x, z: m.heading.z },
    mounted: m.mounted,
  }));
  if (refugees.length === 0 && messengers.length === 0) return null;
  return { tick: view.tick, refugees, messengers };
}

/**
 * Tlačítko „Probít se“ obránce na mapě své vsi (fortifications.md – Obrana bez násobku 3, Bod zlomu
 * a probíjení): null – ves nemá opevnění s branou nebo se u ní nebojuje (tlačítko chybí); jinak
 * důvod, proč rozkaz nejde (`denied` null – jde). Rozhodl server (`WarSceneView.breakout`).
 */
export function breakoutOf(
  view: WarSceneView | null | undefined,
): { denied: string | null } | null {
  if (!view || view.side !== 'defend' || !view.breakout) return null;
  const blocked = view.breakout.blocked;
  return { denied: blocked === null ? null : BREAKOUT_BLOCKED[blocked] };
}
