'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { GridCell, SeenCell, WorldClock } from '@bohemia/game';
import { setE2EHook } from '@/lib/e2e-hooks';
import { seenSceneKey, seenVillageOf } from '@/lib/journey-scene-view';
import {
  caravanRaidsKey,
  expeditionsKey,
  sceneFightOf,
  sceneFightSeatsOf,
  sceneJourneysOf,
  type ExpeditionView,
  type JourneyView,
  type KnownMapResponse,
} from '@/lib/journey-view';
import { decodeLandscape, type LandscapeTransfer } from '@/lib/landscape-transfer';
import type { ForeignMap } from '@/lib/foreign-map';
import { forestBadgesOf } from '@/lib/scene/forest-garrison';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { axesKey, withTrailContinuations } from '@/lib/trail-view';
import { useForeignTrails } from '@/hooks/use-foreign-trails';
import { useCellVisitors } from '@/hooks/use-journey-visitors';
import { useMapCaravans } from '@/hooks/use-travellers';
import type { SceneVillage } from '@/lib/village-view-scene-types';
import { fightWarOf, type ForeignMapResponse } from '@/lib/war-scene-view';
import { GameView } from './GameView';
import { LordAwayBadge } from './hud/LordAwayBadge';
import { ExpeditionButtons } from './hud/ExpeditionButtons';
import { JourneyCursorNote } from './hud/JourneyCursorNote';
import { ForeignBuildingPanel } from './hud/selection/foreign';
import { Tooltip } from './hud/Tooltip';
import { journeySceneHook } from './village-game/use-journey-scene';
import type { ExpeditionOrders } from './village-game/use-expedition-orders';
import { useSceneFocus, type FocusRequest } from './village-game/use-panel-focus';

// Cizí mapa za vojvodou (lord-control.md – Co vojvoda vidí, Co hráč vidí, Ve scéně; journey.md –
// Scéna cizí mapy): krajina z `GET /api/journey?map=x,y` (404 = zpět na ves), jezdci vlastního
// výjezdu s praporkem a přesýpacími hodinami, závoj mlhy jako při tažení (odkryté ze stopy rodu
// šeré, okolí jezdců jasné) a stavby, jak je muži naposled viděli (`seenVillageOf`). Odjezd ani
// příjezd se tu nekreslí – dvorec tu není. Pravé tlačítko dává vojvodovi rozkazy jako doma
// (`useExpeditionOrders`); ⌂ vrátí pohled na ves, výjezd běží dál.
//
// Známý režim (`known`, Úloha 12a – journey.md – Známá mapa): táž scéna bez jezdců a bez rozkazů,
// otevřená z domova okem u rodu. Krajina i znalost jdou z `GET /api/journey?known=x,y`: odkryté
// místo ze stopy je šeré (nikde není nikdo v dohledu), stavby jsou naposled viděné.

const noop = (): void => undefined;
const NO_EXPEDITIONS: readonly ExpeditionView[] = [];

const E2E_KEYS = [
  'projectToScreen',
  'moveCameraTo',
  'armyStats',
  'journeyScene',
  'journeyFog',
  'foreignVillage',
  'churchAt',
  'targetAt',
  'travellerSpots',
] as const;

export function ForeignJourneyScene({
  cell,
  journey,
  expeditions = NO_EXPEDITIONS,
  villageId = null,
  clock,
  orders,
  known,
  focus = null,
}: {
  cell: GridCell;
  /** Poslední pohled na výjezd ze serveru (bez interpolace – muže posouvá scéna). */
  journey: JourneyView | null;
  /** Poslední pohledy na všechny výpravy hráče – hloučky na této mapě se kreslí všechny. */
  expeditions?: readonly ExpeditionView[];
  /** Ves, jejíž výběr se drží (ves scény hry) – skupiny jiných vsí nesou ve scéně svou ves. */
  villageId?: string | null;
  /** Hodiny hráče (vývojový posun) – roční období a den ve scéně. */
  clock: WorldClock;
  /** Rozkazy vybraným lidem; ve známém režimu null. */
  orders: ExpeditionOrders | null;
  /** Známý režim: mapa, jak ji zná rod; `onBack` vrátí ves. */
  known?: { onBack: () => void };
  /** Výběr z panelu (odznak vojvody) – pohled jde na vybrané lidi (web-ui.md – Výběr z panelu). */
  focus?: FocusRequest | null;
}): ReactElement {
  const at = `${cell.x},${cell.y}`;
  const [landscape, setLandscape] = useState<LandscapeTransfer | null>(null);
  // osy pokračování zemských stezek sousedů (trade.md) – nakreslí se i na mapě bez staveb
  const [axes, setAxes] = useState<ForeignMap['trailContinuations'] | null>(null);
  // mapa rodu nebo vazala: pokračování stezky je nad mlhou celé (scéna.setFriendlyMap)
  const [friendly, setFriendly] = useState(false);
  // ves mapy a válka s jejím rodem – cíl Útoku na ves (plán 2026-12-06-groups – Úloha B4b)
  const [mapVillage, setMapVillage] = useState<ForeignMap['village'] | null>(null);
  const [knownSeen, setKnownSeen] = useState<SeenCell | null>(null);
  const [scene, setScene] = useState<LandscapeScene | null>(null);
  const isKnown = known !== undefined;
  const back = known ? known.onBack : (orders?.back ?? noop);
  const bindForeign = orders?.bindForeign;
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  }, [back]);

  // krajina mapy – jen políčko skupiny a jeho sousedé (jinak 404 → zpět na ves)
  useEffect(() => {
    let live = true;
    const url = isKnown ? `/api/journey?known=${at}` : `/api/journey?map=${at}`;
    void fetch(url, { cache: 'no-store' })
      .then((response) => response.json() as Promise<ForeignMapResponse | KnownMapResponse>)
      .then((body) => {
        if (!live) return;
        if ('error' in body) backRef.current();
        else {
          setLandscape(body.map.landscape);
          setAxes('trailContinuations' in body.map ? (body.map.trailContinuations ?? null) : null);
          setFriendly('friendly' in body.map && body.map.friendly === true);
          setMapVillage('village' in body.map ? (body.map.village ?? null) : null);
          if ('seen' in body) setKnownSeen(body.seen);
        }
      })
      .catch(() => {
        if (live) backRef.current();
      });
    return () => {
      live = false;
    };
  }, [at, isKnown]);
  const decoded = useMemo(() => (landscape ? decodeLandscape(landscape) : null), [landscape]);

  // pravé tlačítko dává rozkazy i tady (okrajový pás podle strany této mapy)
  const mapSizeM = landscape ? landscape.size * landscape.cellSizeM : 0;
  useEffect(() => {
    if (!scene || mapSizeM <= 0 || !bindForeign) return;
    bindForeign({ scene, mapSizeM, village: mapVillage });
    return () => bindForeign(null);
  }, [scene, mapSizeM, bindForeign, mapVillage]);

  // jen výjezd na této mapě – jezdci a praporek v cíli
  const here = journey && journey.cell.x === cell.x && journey.cell.y === cell.y ? journey : null;
  // cizí skupiny v dohledu hloučků hráče (plán 2026-12-06-groups – Úloha A4) – s takty vlastních
  // výprav; známý režim bez skupin
  const visitors = useCellVisitors(isKnown ? null : cell, expeditionsKey(expeditions));
  const journeys = useMemo(
    () => sceneJourneysOf({ own: expeditions, visitors, cell, villageId }),
    [expeditions, visitors, cell, villageId],
  );
  // boj skupin na této mapě – vlastní útok, nebo cizí skupina proti našim lidem
  const fight = useMemo(
    () => sceneFightOf({ own: expeditions, visitors, cell }),
    [expeditions, visitors, cell],
  );
  // kdo je který bojovník – výběr a Útok ve scéně boje (Úloha B6)
  const seats = useMemo(
    () => sceneFightSeatsOf({ own: expeditions, visitors, cell, villageId }),
    [expeditions, visitors, cell, villageId],
  );
  useEffect(() => {
    scene?.setJourneyFight(fightWarOf(fight), seats);
  }, [scene, fight, seats]);
  // karavany kupců na mapě hloučku (přepadení – plán 2026-12-06-groups, Úloha B14); začátek a konec
  // přepadení je načte hned; známý režim bez nich
  const caravans = useMapCaravans(
    isKnown ? null : cell,
    scene !== null,
    caravanRaidsKey(expeditions, cell),
  );
  const { x: cx, y: cy } = cell;
  useEffect(() => {
    scene?.setTravellers(caravans, { x: cx, y: cy }, null);
  }, [scene, caravans, cx, cy]);
  useEffect(() => {
    scene?.setWorldClock(clock);
  }, [scene, clock]);
  useEffect(() => {
    scene?.setJourneys(journeys);
  }, [scene, journeys]);
  // lidé ukrytí v hustém lese na této mapě – odznak s počtem u dveří (Úloha 11 plánu
  // 2026-12-08-captives-forest-herds)
  const badges = useMemo(
    () => forestBadgesOf(expeditions, cell, villageId),
    [expeditions, cell, villageId],
  );
  useEffect(() => {
    scene?.setForestBadges(badges);
  }, [scene, badges]);
  useEffect(() => {
    scene?.setFriendlyMap(friendly);
  }, [scene, friendly]);
  // mlha jako při tažení – stopa rodu odkryje (šeré), v dohledu je okolí jezdců
  const seen = isKnown ? knownSeen : (here?.seen ?? null);
  const trail = seen?.trail ?? null;
  useEffect(() => {
    scene?.setJourneyFog(trail ?? []);
  }, [scene, trail]);
  // mimo mapu rodu a vazala jen objevené části pokračování stezek – s novou stopou se dočtou
  useForeignTrails(
    isKnown || friendly ? null : `/api/journey?map=${at}&trails`,
    landscape !== null,
    trail?.length ?? 0,
    (trails) => {
      setAxes(trails.trailContinuations ?? null);
      setFriendly(trails.friendly === true);
      if (trails.village) setMapVillage(trails.village);
    },
  );

  // stavby, jak je muži naposled viděli – scéna se přestaví jen při změně znalosti; bez znalosti
  // prázdná ves (bez vsi scéna výběr klikem – muže výjezdu – nehledá)
  const seenKey = useMemo(() => `${seenSceneKey(seen)}#${axesKey(axes)}`, [seen, axes]);
  const shown = useRef<{ scene: LandscapeScene; key: string; village: SceneVillage } | null>(null);
  useEffect(() => {
    if (!scene || !decoded) return;
    if (shown.current?.scene === scene && shown.current.key === seenKey) return;
    const village = withTrailContinuations(seenVillageOf(seen, decoded), axes) ?? {
      dwellings: [],
      fields: [],
    };
    shown.current = { scene, key: seenKey, village };
    scene.setVillage(village);
  }, [scene, decoded, seen, seenKey, axes]);

  // výběr z panelu na této mapě – pohled na vybrané lidi (stavby tu patří cizí vsi)
  useSceneFocus(scene, focus, 'people');
  // poprvé pohled na skupinu (R se k ní vrací)
  const focused = useRef(false);
  useEffect(() => {
    if (!scene || !here || focused.current) return;
    focused.current = true;
    scene.setCameraHome(here.group.pos.x, here.group.pos.z);
    scene.moveCameraTo(here.group.pos.x, here.group.pos.z);
  }, [scene, here]);
  // známá mapa: pohled na naposled viděnou ves (první stavba), bez ní na první bod stopy
  useEffect(() => {
    if (!scene || !isKnown || !seen || focused.current) return;
    const at =
      seen.parts[0]?.pos ?? (seen.trail[0] ? { x: seen.trail[0][0], z: seen.trail[0][1] } : null);
    if (!at) return;
    focused.current = true;
    scene.setCameraHome(at.x, at.z);
    scene.moveCameraTo(at.x, at.z);
  }, [scene, isKnown, seen]);

  useEffect(() => {
    if (!scene) return;
    setE2EHook('projectToScreen', (x, z) => scene.projectToScreen(x, z));
    setE2EHook('moveCameraTo', (x, z, radiusM, alpha) => scene.moveCameraTo(x, z, radiusM, alpha));
    setE2EHook('armyStats', () => scene.armyStats());
    setE2EHook('journeyScene', journeySceneHook(scene));
    setE2EHook('journeyFog', (x, z) => scene.fogAt(x, z));
    setE2EHook('travellerSpots', () => scene.travellerSpots());
    setE2EHook('churchAt', (x, y) => scene.churchAt(x, y));
    setE2EHook('targetAt', (x, y) => scene.villageTargetAt(x, y));
    setE2EHook('foreignVillage', () => ({
      dwellings: (shown.current?.village.dwellings ?? []).map((d) => ({
        id: d.id,
        built: d.built,
        x: d.position.x,
        z: d.position.z,
      })),
      bridges: (shown.current?.village.bridges ?? []).map((b) => ({
        id: b.id,
        gone: b.gone ?? null,
      })),
      churches: (shown.current?.village.churches ?? [])
        .filter((c) => c.built)
        .map((c) => ({ id: c.id, fire: c.roofFire !== undefined, burned: c.roofBurned === true })),
      forts: (shown.current?.village.forts ?? []).map((f) => ({
        id: f.id,
        breached: f.segments.filter((x) => x.breachedDay !== undefined).map((x) => x.index),
        standing: f.segments.filter((x) => x.builtDay !== null && x.breachedDay === undefined)
          .length,
      })),
      pens: (shown.current?.village.pens ?? [])
        .filter((p) => p.built)
        .map((p) => ({ id: p.id, fire: p.burning !== undefined })),
      sacred: (shown.current?.village.sacred?.buildings ?? []).map((b) => ({
        id: b.id,
        type: b.kind,
      })),
      sacredRuins: shown.current?.village.sacred?.ruins?.length ?? 0,
    }));
    return () => {
      for (const key of E2E_KEYS) setE2EHook(key, undefined);
    };
  }, [scene]);

  return (
    <div
      data-testid={isKnown ? 'known-scene' : 'foreign-scene'}
      data-cell={at}
      data-journey={here?.journeyId ?? ''}
    >
      {landscape ? (
        <GameView landscape={landscape} onSceneReady={setScene} overlays={false} />
      ) : (
        <div className="fixed inset-0 bg-[#a1bfd9]" />
      )}
      <div className="fixed top-2 left-2 z-30 flex items-center gap-1" data-hud-block>
        <Tooltip content="Zpět na ves" placement="below-right">
          <button
            type="button"
            data-testid="foreign-back"
            aria-label="Zpět na ves"
            onClick={back}
            className="hud-panel rounded px-2 py-1"
          >
            ⌂
          </button>
        </Tooltip>
        {orders?.away && <LordAwayBadge {...orders.away} placement="below-right" />}
        {/* rozcestník Stráž stojící skupiny i na cizí mapě (patrols.md – Rozhraní hlídky) */}
        {orders && (
          <ExpeditionButtons
            people={orders.buttons}
            command={orders.command}
            patrol={orders.patrol}
            attack={orders.attack}
            placement="below"
          />
        )}
      </div>
      {/* vybraná cizí budova k dispozici výpravě (building-capture.md – Zapálit): scéna vsi se při
          sledování vojvody odpojí i s panelem výběru – panel cizí budovy patří sem */}
      {orders?.foreignBuilding && (
        <ForeignBuildingPanel
          foreign={{
            villageId: orders.foreignBuilding.villageId,
            atHand: true,
            onCommand: orders.command,
          }}
          building={orders.foreignBuilding.building}
          inside={orders.foreignBuilding.inside}
        />
      )}
      {orders && <JourneyCursorNote note={orders.note} />}
    </div>
  );
}
