'use client';

import { useState, type ReactElement } from 'react';
import { dateOfDayIndex, type DevWorldMap, type HeardRaid } from '@bohemia/game';
import { Tooltip } from '@/components/game/hud/Tooltip';
import { formatGameDate } from '@/lib/game-date';
import type { WorldMapDrawing } from '@/lib/world-map';

// Vývojová mapa celého světa (world-description.md – Rozhodnutí plánu 14): SVG v souřadnicích
// políček (1 mapa = 1 jednotka, sever nahoře), vrstvy se zapínají zaškrtávátky. Titulek každého
// políčka s vědomostí a sídla nese popisek v `title`. Přepadení karavan, o kterých rod ví (news.md –
// Co hráč vidí), jsou ikony nad mapou s popiskem `Tooltip` (den přepadení) jako v 0 A.D.

type Layer =
  | 'grid'
  | 'border'
  | 'rivers'
  | 'trails'
  | 'flow'
  | 'settlements'
  | 'caravans'
  | 'knowledge'
  | 'raids';

const LAYERS: readonly { key: Layer; label: string }[] = [
  { key: 'grid', label: 'Mapy' },
  { key: 'border', label: 'Hranice' },
  { key: 'rivers', label: 'Řeky' },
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

export interface WorldMapView {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

const toPoints = (points: readonly [number, number][]): string =>
  points.map(([x, y]) => `${x},${-y}`).join(' ');

export function WorldMapSvg({
  drawing,
  map,
  view,
  raids = [],
}: {
  drawing: WorldMapDrawing;
  map: DevWorldMap;
  view: WorldMapView;
  /** Přepadení karavan, o kterých rod ví (`knownRaidsOf`) – jen platná. */
  raids?: readonly HeardRaid[];
}): ReactElement {
  const [on, setOn] = useState<ReadonlySet<Layer>>(
    new Set<Layer>([
      'grid',
      'border',
      'rivers',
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
  const half = view.size / 2;
  const maxFlow = Math.max(1, ...drawing.trails.map((t) => t.caravansPerYear));
  const px = Math.min(1100, Math.max(400, view.size * 6));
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
      <div className="relative" style={{ width: px, height: px }}>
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
                  <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#a8a29e" strokeWidth={0.05} />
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
          {on.has('border') ? (
            <g data-layer="border">
              <circle
                cx={0}
                cy={0}
                r={drawing.radiusMaps}
                fill="none"
                stroke="#7c3aed"
                strokeWidth={0.4}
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
                  strokeWidth={r.widthM / 80}
                />
              ))}
            </g>
          ) : null}
          {on.has('trails') ? (
            <g data-layer="trails">
              <g fill="none" stroke="#92400e" strokeWidth={0.3} strokeLinejoin="round">
                {drawing.trails.map((t, i) => (
                  <polyline key={i} points={toPoints(t.points)} />
                ))}
              </g>
              {drawing.nodes.map((n) => (
                <circle key={`${n.x},${n.y}`} cx={n.x} cy={-n.y} r={0.7} fill="#78350f" />
              ))}
              {drawing.fords.map((f) => (
                <circle
                  key={`f${f.x},${f.y}`}
                  cx={f.x}
                  cy={-f.y}
                  r={0.5}
                  fill="#fbbf24"
                  stroke="#78350f"
                  strokeWidth={0.1}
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
              {drawing.trails.map((t, i) =>
                t.caravansPerYear > 0 ? (
                  <polyline
                    key={i}
                    points={toPoints(t.points)}
                    strokeWidth={0.3 + (t.caravansPerYear / maxFlow) * 2}
                  >
                    <title>{`${t.caravansPerYear.toFixed(1)} karavan za rok`}</title>
                  </polyline>
                ) : null,
              )}
            </g>
          ) : null}
          {on.has('settlements') ? (
            <g data-layer="settlements">
              {map.settlements.map((s) => (
                <circle
                  key={`${s.cell.x},${s.cell.y}`}
                  cx={s.cell.x}
                  cy={-s.cell.y}
                  r={s.tollCoins > 0 ? 1 : 0.7}
                  fill={s.npc ? '#6b7280' : '#dc2626'}
                  stroke="#111827"
                  strokeWidth={0.15}
                >
                  <title>
                    {`(${s.cell.x}, ${s.cell.y}) ${s.villages.map((v) => v.name).join(', ')}` +
                      (s.lordName ? ` – pán ${s.lordName}` : '') +
                      (s.npc ? ' (NPC)' : '') +
                      (s.tollCoins > 0 ? `, mýto ${s.tollCoins}` : '')}
                  </title>
                </circle>
              ))}
            </g>
          ) : null}
          {on.has('caravans') ? (
            <g data-layer="caravans">
              {map.caravans.map((c) =>
                c.cell ? (
                  <rect
                    key={c.key}
                    x={c.cell.x - 0.5}
                    y={-c.cell.y - 0.5}
                    width={1}
                    height={1}
                    fill="#facc15"
                    stroke="#111827"
                    strokeWidth={0.12}
                  >
                    <title>{`${c.key} (${c.cell.x}, ${c.cell.y})`}</title>
                  </rect>
                ) : null,
              )}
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
