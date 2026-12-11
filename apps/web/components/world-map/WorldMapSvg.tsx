'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  dateOfDayIndex,
  milliDayAt,
  type DevWorldMap,
  type SettlementRelation,
  type HeardRaid,
  type WorldClock,
} from '@bohemia/game';
import { useRouter } from 'next/navigation';
import { Tooltip } from '@/components/game/hud/Tooltip';
import { formatGameDate } from '@/lib/game-date';
import { caravanPosition } from '@/lib/caravan-position';
import type { WorldMapDrawing } from '@/lib/world-map';

// Vývojová mapa celého světa (world-description.md – Rozhodnutí plánu 14): SVG v souřadnicích
// políček (1 mapa = 1 jednotka, sever nahoře), vrstvy se zapínají zaškrtávátky. Titulek každého
// políčka s vědomostí a sídla nese popisek v `title`. Přepadení karavan, o kterých rod ví (news.md –
// Co hráč vidí), jsou ikony nad mapou s popiskem `Tooltip` (den přepadení) jako v 0 A.D.

type Layer =
  | 'relief'
  | 'grid'
  | 'mountains'
  | 'border'
  | 'rivers'
  | 'riverNames'
  | 'trails'
  | 'flow'
  | 'settlements'
  | 'caravans'
  | 'knowledge'
  | 'raids';

const LAYERS: readonly { key: Layer; label: string }[] = [
  { key: 'relief', label: 'Reliéf' },
  { key: 'grid', label: 'Mapy' },
  { key: 'mountains', label: 'Hory' },
  { key: 'border', label: 'Hranice' },
  { key: 'rivers', label: 'Řeky' },
  { key: 'riverNames', label: 'Jména řek' },
  { key: 'trails', label: 'Stezky' },
  { key: 'flow', label: 'Tok karavan' },
  { key: 'settlements', label: 'Sídla' },
  { key: 'caravans', label: 'Karavany' },
  { key: 'knowledge', label: 'Znalost rodu' },
  { key: 'raids', label: 'Přepadení' },
];

/** Ikona přepadení karavany – kupci (`public/icons/resources/merchants.png`, zdroj v LICENSES.md). */
const RAID_ICON = '/icons/resources/merchants.png';
/** Strana ikony přepadení v px. */
const RAID_ICON_PX = 22;

const SOURCE_FILL = { near: '#16a34a', travel: '#2563eb', merchants: '#ea580c' } as const;
const SOURCE_NAME = { near: 'okolí', travel: 'vlastní cesta', merchants: 'kupci' } as const;

/** Barvy sídel podle vztahu k vybranému rodu (world-description.md – Vztah k rodu) a legenda. */
export const RELATIONS: Readonly<
  Record<SettlementRelation, { label: string; fill: string; text: string; icon: string }>
> = {
  own: { label: 'vlastní rod', fill: '#7c3aed', text: '#4c1d95', icon: '/icons/house/banner.png' },
  vassal: { label: 'vazal', fill: '#0ea5e9', text: '#075985', icon: '/icons/house/hands.png' },
  lord: { label: 'pán', fill: '#eab308', text: '#854d0e', icon: '/icons/house/throne.png' },
  enemy: { label: 'nepřítel', fill: '#dc2626', text: '#7f1d1d', icon: '/icons/house/sword.png' },
  player: {
    label: 'ostatní hráči',
    fill: '#f472b6',
    text: '#9d174d',
    icon: '/icons/newcomer/banner-free.png',
  },
  npc: { label: 'NPC', fill: '#6b7280', text: '#374151', icon: '/icons/house/lodge.png' },
};

/** Barva sídla bez rodu (bez zprávy) – šedá jako NPC. */
function relationOf(s: { relation: SettlementRelation | null }): { fill: string; text: string } {
  return RELATIONS[s.relation ?? 'npc'];
}

export interface WorldMapView {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

const toPoints = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y]) => `${x},${-y}`).join(' ');

/** Nejmenší a největší výřez v mapách (přiblížení kolečkem). */
const MIN_SIZE = 8;
const MAX_SIZE = 1000;
/** Jeden krok kolečka přiblíží nebo oddálí o tolik. */
const ZOOM_STEP = 1.25;
/** Pohyb karavan – snímků za sekundu a jak často si stránka znovu načte data (ms). */
const CARAVAN_FPS = 10;
const CARAVAN_REFRESH_MS = 15_000;

/**
 * Herní čas pro pohyb karavan (tisíciny dne): přepočítá se ~10× za sekundu a při skryté záložce
 * stojí; jednou za ~15 s si stránka obnoví data, ať karavana po vjezdu dostane další krok.
 */
function useCaravanClock(world: WorldClock | undefined, active: boolean): number | null {
  const router = useRouter();
  const [milli, setMilli] = useState<number | null>(null);
  const has = world !== undefined;
  const { startMs, endMs } = world ?? { startMs: 0, endMs: 0 };
  useEffect(() => {
    if (!has || !active) return;
    const clock = { startMs, endMs };
    const tick = (): void => {
      if (document.visibilityState === 'visible') setMilli(milliDayAt(Date.now(), clock));
    };
    tick();
    const frames = setInterval(tick, 1000 / CARAVAN_FPS);
    const refresh = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, CARAVAN_REFRESH_MS);
    return () => {
      clearInterval(frames);
      clearInterval(refresh);
    };
  }, [has, active, startMs, endMs, router]);
  return milli;
}

export function WorldMapSvg({
  drawing,
  map,
  view: initialView,
  raids = [],
  world,
}: {
  drawing: WorldMapDrawing;
  map: DevWorldMap;
  /** Výchozí výřez (z adresy) – kolečko přibližuje ke kurzoru, tažení posouvá. */
  view: WorldMapView;
  /** Přepadení karavan, o kterých rod ví (`knownRaidsOf`) – jen platná. */
  raids?: readonly HeardRaid[];
  /** Hodiny světa – karavany se podle nich plynule posouvají; bez nich stojí na políčku kroku. */
  world?: WorldClock;
}): ReactElement {
  const [on, setOn] = useState<ReadonlySet<Layer>>(
    new Set<Layer>([
      'relief',
      'grid',
      'mountains',
      'border',
      'rivers',
      'riverNames',
      'trails',
      'settlements',
      'caravans',
      'knowledge',
      'raids',
    ]),
  );
  const toggle = (layer: Layer): void =>
    setOn((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  const caravanMilli = useCaravanClock(world, on.has('caravans'));
  const [view, setView] = useState<WorldMapView>(initialView);
  // plátno má stálou velikost, přiblížení mění jen výřez
  const [px] = useState(() => Math.min(1100, Math.max(400, initialView.size * 6)));
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; view: WorldMapView } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // kolečko přiblíží ke kurzoru: bod pod kurzorem zůstane na místě (posluchač není pasivní,
    // aby kolečko neposouvalo stránku)
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = (e.clientX - rect.left) / px;
      const my = (e.clientY - rect.top) / px;
      setView((v) => {
        const size = Math.min(
          MAX_SIZE,
          Math.max(MIN_SIZE, e.deltaY < 0 ? v.size / ZOOM_STEP : v.size * ZOOM_STEP),
        );
        const wx = v.x - v.size / 2 + mx * v.size;
        const top = -v.y - v.size / 2 + my * v.size;
        return { x: wx - mx * size + size / 2, y: -(top - my * size + size / 2), size };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [px]);
  const half = view.size / 2;
  // čáry a značky drží na obrazovce stejnou tloušťku jako ve výchozím výřezu (t), mřížka má
  // stálou tloušťku v px (u = map na px); značky bodů při přiblížení nejméně 0,2 mapy
  const t = view.size / initialView.size;
  const u = view.size / px;
  const dot = (r: number): number => Math.max(r * t, 0.2);
  const maxFlow = Math.max(1, ...drawing.trails.map((trail) => trail.caravansPerYear));
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-sm">
        {LAYERS.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-1">
            <input
              type="checkbox"
              data-testid={`world-map-layer-${key}`}
              checked={on.has(key)}
              onChange={() => toggle(key)}
            />
            {label}
          </label>
        ))}
      </div>
      <div
        ref={box}
        data-testid="world-map-box"
        className="relative cursor-grab touch-none overflow-hidden active:cursor-grabbing"
        style={{ width: px, height: px }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, view };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const k = d.view.size / px;
          setView({
            x: d.view.x - (e.clientX - d.x) * k,
            y: d.view.y + (e.clientY - d.y) * k,
            size: d.view.size,
          });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <svg
          data-testid="world-map"
          data-rivers={drawing.rivers.length}
          data-trails={drawing.trails.length}
          data-settlements={map.settlements.length}
          width={px}
          height={px}
          viewBox={`${view.x - half} ${-view.y - half} ${view.size} ${view.size}`}
          role="img"
          aria-label="Mapa světa"
          className="border border-gray-300 bg-stone-100"
        >
          {on.has('relief') ? (
            // výšková barva a stínování (world-relief.ts) – jeden obrázek pod ostatními vrstvami,
            // políčko = pixel, prohlížeč ho zvětší s vyhlazením
            <image
              data-layer="relief"
              href={drawing.relief.href}
              x={drawing.relief.x}
              y={drawing.relief.y}
              width={drawing.relief.width}
              height={drawing.relief.height}
              preserveAspectRatio="none"
            />
          ) : null}
          {on.has('knowledge') && map.knowledge ? (
            <g data-layer="knowledge" opacity={0.55}>
              {map.knowledge.reports.map((r) => (
                <rect
                  key={`${r.cell.x},${r.cell.y}`}
                  x={r.cell.x - 0.5}
                  y={-r.cell.y - 0.5}
                  width={1}
                  height={1}
                  fill={SOURCE_FILL[r.source]}
                >
                  <title>
                    {`(${r.cell.x}, ${r.cell.y}) ${SOURCE_NAME[r.source]}, den ${r.day}` +
                      (r.settlement
                        ? `, ves ${r.settlement.villages.map((v) => v.name).join(', ')}`
                        : '')}
                  </title>
                </rect>
              ))}
            </g>
          ) : null}
          {on.has('grid') ? (
            // čtverce herních map – políčko (x, y) je čtverec x ± 0,5, y ± 0,5
            <g data-layer="grid">
              <defs>
                <pattern
                  id="world-map-grid"
                  x={-0.5}
                  y={-0.5}
                  width={1}
                  height={1}
                  patternUnits="userSpaceOnUse"
                >
                  <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#a8a29e" strokeWidth={0.8 * u} />
                </pattern>
              </defs>
              <rect
                x={view.x - half}
                y={-view.y - half}
                width={view.size}
                height={view.size}
                fill="url(#world-map-grid)"
              />
            </g>
          ) : null}
          {on.has('mountains') ? (
            // pás hor kolem kotliny (world-skeleton.md – Hranice po horách) – řádky horských map
            <g data-layer="mountains" fill="#57534e" fillOpacity={0.35}>
              {drawing.mountains.map(([y, fromX, toX]) => (
                <rect
                  key={`${y},${fromX}`}
                  x={fromX - 0.5}
                  y={-y - 0.5}
                  width={toX - fromX + 1}
                  height={1}
                />
              ))}
            </g>
          ) : null}
          {on.has('border') ? (
            <g data-layer="border">
              {/* obrys kotliny – hranice světa po hranách map vnitřku */}
              <polyline
                data-testid="world-map-border"
                points={toPoints(drawing.border)}
                fill="none"
                stroke="#7c3aed"
                strokeWidth={0.4 * t}
                strokeLinejoin="miter"
              />
              {drawing.gates.map((g) => (
                <rect
                  key={g.index}
                  x={g.cell.x - 1}
                  y={-g.cell.y - 1}
                  width={2}
                  height={2}
                  fill="#7c3aed"
                >
                  <title>{`brána ${g.index} (${g.cell.x}, ${g.cell.y})`}</title>
                </rect>
              ))}
              {/* průlomy – kudy řeka odtéká z kotliny přes hory ven (kosočtverec) */}
              {drawing.outlets.map((o) => (
                <rect
                  key={`o${o.cell.x},${o.cell.y}`}
                  data-testid="world-map-outlet"
                  x={o.cell.x - 1}
                  y={-o.cell.y - 1}
                  width={2}
                  height={2}
                  transform={`rotate(45 ${o.cell.x} ${-o.cell.y})`}
                  fill="#1d4ed8"
                  stroke="#f5f5f4"
                  strokeWidth={0.25 * t}
                >
                  <title>
                    {(o.river ? `Průlom – řeka ${o.river}` : 'Průlom') +
                      ` (${o.cell.x}, ${o.cell.y})`}
                  </title>
                </rect>
              ))}
            </g>
          ) : null}
          {on.has('rivers') ? (
            <g data-layer="rivers" stroke="#2563eb" strokeLinecap="round">
              {drawing.rivers.map((r) => (
                <line
                  key={`${r.from[0]},${r.from[1]}`}
                  x1={r.from[0]}
                  y1={-r.from[1]}
                  x2={r.to[0]}
                  y2={-r.to[1]}
                  strokeWidth={(r.widthM / 80) * t}
                />
              ))}
            </g>
          ) : null}
          {on.has('trails') ? (
            <g data-layer="trails">
              <g fill="none" stroke="#92400e" strokeWidth={0.3 * t} strokeLinejoin="round">
                {drawing.trails.map((trail, i) => (
                  <polyline key={i} points={toPoints(trail.points)} />
                ))}
              </g>
              {drawing.nodes.map((n) => (
                <circle key={`${n.x},${n.y}`} cx={n.x} cy={-n.y} r={dot(0.7)} fill="#78350f" />
              ))}
              {drawing.fords.map((f) => (
                <circle
                  key={`f${f.x},${f.y}`}
                  cx={f.x}
                  cy={-f.y}
                  r={dot(0.5)}
                  fill="#fbbf24"
                  stroke="#78350f"
                  strokeWidth={0.1 * t}
                >
                  <title>{`brod (${f.x}, ${f.y})`}</title>
                </circle>
              ))}
            </g>
          ) : null}
          {on.has('flow') ? (
            <g
              data-layer="flow"
              fill="none"
              stroke="#f97316"
              strokeOpacity={0.6}
              strokeLinejoin="round"
            >
              {drawing.trails.map((trail, i) =>
                trail.caravansPerYear > 0 ? (
                  <polyline
                    key={i}
                    points={toPoints(trail.points)}
                    strokeWidth={(0.3 + (trail.caravansPerYear / maxFlow) * 2) * t}
                  >
                    <title>{`${trail.caravansPerYear.toFixed(1)} karavan za rok`}</title>
                  </polyline>
                ) : null,
              )}
            </g>
          ) : null}
          {on.has('caravans') ? (
            // karavany pod nápisy a sídly – malá značka v px obrazovky (u = map na px), ne celé
            // políčko mapy (Martin 10. 12. 2026: „Nápisy by měly být vždy nahoře a karavany by měly
            // být výrazně menší“)
            <g data-layer="caravans">
              {map.caravans.map((c) => {
                const pos = c.cell
                  ? caravanMilli === null
                    ? c.cell
                    : caravanPosition(c, caravanMilli)
                  : null;
                return c.cell && pos ? (
                  <circle
                    key={c.key}
                    data-testid="world-map-caravan"
                    cx={pos.x}
                    cy={-pos.y}
                    r={3 * u}
                    fill="#facc15"
                    stroke="#111827"
                    strokeWidth={1 * u}
                  >
                    <title>{`${c.key} (${c.cell.x}, ${c.cell.y})`}</title>
                  </circle>
                ) : null;
              })}
            </g>
          ) : null}
          {on.has('riverNames') ? (
            <g data-layer="riverNames" className="pointer-events-none select-none">
              {/* jméno podél toku – písmo drží velikost na obrazovce (u = map na px) */}
              {drawing.riverNames.map((r) => (
                <text
                  key={r.name}
                  data-testid="world-map-river-name"
                  transform={`translate(${r.at[0]} ${-r.at[1]}) rotate(${r.angle})`}
                  y={-3 * u}
                  textAnchor="middle"
                  fontSize={10 * u}
                  fontStyle="italic"
                  fill="#1e3a8a"
                  stroke="#f5f5f4"
                  strokeWidth={2.5 * u}
                  paintOrder="stroke"
                >
                  {r.name}
                </text>
              ))}
            </g>
          ) : null}
          {on.has('settlements') ? (
            <g data-layer="settlements">
              {map.settlements.map((s) => (
                <circle
                  key={`dot-${s.cell.x},${s.cell.y}`}
                  cx={s.cell.x}
                  cy={-s.cell.y}
                  r={dot(s.tollCoins > 0 ? 1 : 0.7)}
                  fill={relationOf(s).fill}
                  stroke="#111827"
                  strokeWidth={0.15 * t}
                >
                  <title>
                    {`(${s.cell.x}, ${s.cell.y}) ${s.villages.map((v) => v.name).join(', ')}` +
                      (s.lordName ? ` – pán ${s.lordName}` : '') +
                      (s.relation === null ? '' : ` – ${RELATIONS[s.relation].label}`) +
                      (s.tollCoins > 0 ? `, mýto ${s.tollCoins}` : '')}
                  </title>
                </circle>
              ))}
              {/* názvy vsí vedle tečky – písmo drží velikost na obrazovce (u = map na px) */}
              {map.settlements.map((s) => (
                <text
                  key={`name-${s.cell.x},${s.cell.y}`}
                  data-testid="world-map-settlement-name"
                  x={s.cell.x + dot(1) + 3 * u}
                  y={-s.cell.y + 4 * u}
                  fontSize={11 * u}
                  fill={relationOf(s).text}
                  stroke="#f5f5f4"
                  strokeWidth={3 * u}
                  paintOrder="stroke"
                  className="pointer-events-none select-none"
                >
                  {s.villages.map((v) => v.name).join(', ')}
                </text>
              ))}
            </g>
          ) : null}
        </svg>
        {on.has('raids')
          ? raids.map((raid) => {
              // políčko v px plátna – viewBox začíná v (x − půl, −y − půl), sever nahoře
              const left = ((raid.cell.x - (view.x - half)) / view.size) * px;
              const top = ((-raid.cell.y - (-view.y - half)) / view.size) * px;
              if (left < 0 || top < 0 || left > px || top > px) return null;
              return (
                <div
                  key={raid.key}
                  data-testid="world-map-raid"
                  data-cell={`${raid.cell.x},${raid.cell.y}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left, top }}
                >
                  <Tooltip
                    content={`Přepadení karavany – ${formatGameDate(dateOfDayIndex(raid.day))}`}
                    placement="above"
                  >
                    <img
                      src={RAID_ICON}
                      alt="Přepadení karavany"
                      width={RAID_ICON_PX}
                      height={RAID_ICON_PX}
                      className="rounded-full bg-red-50 ring-2 ring-red-700"
                    />
                  </Tooltip>
                </div>
              );
            })
          : null}
      </div>
    </div>
  );
}
