import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import { devWorldMap, knownRaidsOf } from '@bohemia/game';
import { worldSeed } from '@bohemia/server';
import { WorldMapSvg } from '@/components/world-map/WorldMapSvg';
import { gameDeps, playerToday } from '@/lib/game';
import { getSession } from '@/lib/session';
import { worldMapDrawing } from '@/lib/world-map';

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
  if (!session || session.user.devMode !== true) notFound();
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
  const view = {
    x: intParam(params.x, 0, -100_000, 100_000),
    y: intParam(params.y, 0, -100_000, 100_000),
    size: intParam(params.size, drawing.radiusMaps * 2 + 6, 8, 1000),
  };
  return (
    <main className="p-4">
      <h1 className="mb-2 text-lg font-semibold">
        Mapa světa – seed {seed}, {drawing.radiusMaps * 2} × {drawing.radiusMaps * 2} map
      </h1>
      <p className="mb-2 text-sm text-gray-600">
        Reliéf: nížiny zeleně, vrchoviny žlutě až hnědě, hory tmavě, stín od severozápadu. Řeky
        modře, stezky hnědě, tok karavan oranžově, brány a hranice fialově; sídla červeně (NPC
        šedě), karavany žlutě; znalost rodu zeleně (okolí), modře (vlastní cesta), oranžově (kupci);
        přepadení karavan, o kterých rod ví, ikonou kupců v červeném kruhu. Popisky v title.
      </p>
      <WorldMapSvg drawing={drawing} map={result.map} view={view} raids={raids} />
    </main>
  );
}
