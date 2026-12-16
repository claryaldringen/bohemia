import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import { devWorldMap, knownRaidsOf } from '@bohemia/game';
import { worldSeed } from '@bohemia/server';
import { WorldMapSvg } from '@/components/world-map/WorldMapSvg';
import { RELATIONS } from '@/lib/world-map-relations';
import { gameDeps, playerToday } from '@/lib/game';
import { getSession } from '@/lib/session';
import { sessionDevMode } from '@/lib/dev-tools';
import { currentWorld } from '@/lib/world';
import { fullWorldView, worldMapDrawing } from '@/lib/world-map';

interface Props {
  searchParams: Promise<{ x?: string; y?: string; size?: string; house?: string }>;
}

function intParam(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/**
 * Grafická mapa celého světa – jen pro účet s vývojovým režimem (jinak 404; world-description.md –
 * Rozhodnutí plánu 14). `?x=0&y=0&size=210` výřez v mapách, `?house=<id>` znalost cizího rodu.
 */
export default async function WorldMapPage({ searchParams }: Props): Promise<ReactElement> {
  const session = await getSession();
  if (!session || !sessionDevMode(session.user)) notFound();
  const params = await searchParams;
  const seed = worldSeed();
  const drawing = worldMapDrawing(seed);
  const today = await playerToday(session.user.id);
  const result = await devWorldMap(gameDeps(), {
    devMode: true,
    playerId: session.user.id,
    houseId: params.house,
    worldSeed: seed,
    today: today.ok ? today.day : 0,
  });
  if (!result.ok) notFound();
  // přepadení karavan, o kterých rod ví (news.md – Co hráč vidí – značka na mapě světa)
  const houseId = result.map.knowledge?.houseId;
  const raids = houseId
    ? await knownRaidsOf(gameDeps(), { houseId, day: today.ok ? today.day : 0 })
    : [];
  // výchozí výřez = celý svět i s pásem hor (obdélník masky)
  const full = fullWorldView(drawing.bounds);
  const view = {
    x: intParam(params.x, full.x, -100_000, 100_000),
    y: intParam(params.y, full.y, -100_000, 100_000),
    size: intParam(params.size, full.size, 8, 1000),
  };
  const width = drawing.bounds.maxX - drawing.bounds.minX + 1;
  const height = drawing.bounds.maxY - drawing.bounds.minY + 1;
  return (
    <main className="p-4">
      <h1 className="mb-2 text-lg font-semibold">
        Mapa světa – seed {seed}, {width} × {height} map
      </h1>
      <p className="mb-2 text-sm text-gray-600">
        Reliéf: nížiny zeleně, vrchoviny žlutě až hnědě, hory tmavě, stín od severozápadu. Pás hor
        kolem kotliny šedě, hranice (obrys kotliny) a brány fialově, průlomy řek přes hory modrým
        kosočtvercem. Řeky modře, stezky hnědě, tok karavan oranžově; sídla podle vztahu k rodu
        (legenda níž), karavany žlutě; znalost rodu zeleně (okolí), modře (vlastní cesta), oranžově
        (kupci); přepadení karavan, o kterých rod ví, ikonou kupců v červeném kruhu. Popisky v
        title.
      </p>
      {/* legenda bez slov – kolečko v barvě sídla s ikonou vztahu, slovo jen v popisku (Martin
          11. 12. 2026: „Mohla by ta legenda na mapě být grafická?“) */}
      <ul className="mb-2 flex flex-wrap gap-2" data-testid="world-map-legend">
        {Object.entries(RELATIONS).map(([key, r]) => (
          <li key={key} data-relation={key} aria-label={r.label} title={r.label}>
            <span
              className="flex h-9 w-9 items-center justify-center rounded-full border-2 shadow"
              style={{ backgroundColor: r.fill, borderColor: r.text }}
            >
              <img src={r.icon} alt="" width={24} height={24} className="h-6 w-6" />
            </span>
          </li>
        ))}
      </ul>
      <WorldMapSvg
        drawing={drawing}
        map={result.map}
        view={view}
        raids={raids}
        world={currentWorld()}
      />
    </main>
  );
}
