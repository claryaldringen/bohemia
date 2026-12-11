'use client';

import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { dateOfDayIndex, type SummonsWait } from '@bohemia/game';
import { formatGameDate } from '@/lib/game-date';
import type { HouseView } from '@/lib/house-view';
import type { SummonsPanelView } from '@/lib/summons';
import { plural } from '@/lib/village-format';
import { Tooltip } from './Tooltip';

// Svolání u pána ve válce (vassalage.md – Svolání; groups.md – 12f, 12i, 12j, 12l a bod 29): přímí
// vazalové s odhadem mužů schopných služby (do roku 1350 jezdců), volbou počtu nebo maxima a rohem
// ke svolání; pod svolaným vazalem sídla, odkud se na muže ještě čeká. Nad nimi muži ze služby,
// kteří už jsou hosty zobrazené vsi – pán je vezme do výpravy.

type ActionResult = { ok: true } | { error: string };

/** Kolik mužů pán chce po vazalovi: počet, nebo `'max'` – všechny, kdo můžou (12j). */
export type SummonsChoice = number | 'max';

const ICON = '/icons/house';

function Icon({ src, size = 14 }: { src: string; size?: number }): ReactElement {
  return <img src={src} alt="" width={size} height={size} draggable={false} />;
}

const dateOf = (day: number): string => formatGameDate(dateOfDayIndex(day));

/** „Svolat 2 jezdce / 5 mužů“ – čtvrtý pád. */
const menWord = (n: number, riders: boolean): string =>
  riders ? plural(n, 'jezdce', 'jezdce', 'jezdců') : plural(n, 'muže', 'muže', 'mužů');

/** Ikona a věta u kurzoru k sídlu, odkud se na muže čeká. */
function waitInfo(w: SummonsWait): { icon: string; tip: string } {
  switch (w.stage) {
    case 'messenger':
      return {
        icon: '/icons/war/alarm-messenger.png',
        tip: `Posel nese svolání do vsi ${w.name}.`,
      };
    case 'answer':
      return { icon: `${ICON}/seal.png`, tip: `Z vsi ${w.name} ještě nepřišla odpověď.` };
    case 'road': {
      const men = w.men ?? 0;
      const when = w.arrivesDay === undefined ? '' : ` – dorazí ${dateOf(w.arrivesDay)}`;
      return {
        icon: '/icons/resources/walk.png',
        tip: `Z vsi ${w.name} ${plural(men, 'jde', 'jdou', 'jde')} ${men} ${plural(men, 'muž', 'muži', 'mužů')}${when}.`,
      };
    }
    case 'march': {
      const men = w.men ?? 0;
      return {
        icon: `${ICON}/banner.png`,
        tip: `Z vsi ${w.name} vede vazal ${men} ${plural(men, 'muže', 'muže', 'mužů')} na sraz.`,
      };
    }
  }
}

function Waits({ waits }: { waits: readonly SummonsWait[] }): ReactElement {
  if (waits.length === 0) {
    return (
      <Tooltip content="Na nikoho se nečeká.">
        <span tabIndex={0} data-testid="war-summon-done" className="inline-flex items-center">
          <Icon src="/icons/war/alarm-done.png" />
        </span>
      </Tooltip>
    );
  }
  return (
    <>
      {waits.map((w) => {
        const { icon, tip } = waitInfo(w);
        return (
          <Tooltip key={`${w.villageId}:${w.stage}`} content={tip}>
            <span
              tabIndex={0}
              data-testid="war-summon-wait"
              data-stage={w.stage}
              className="inline-flex items-center gap-0.5"
            >
              <Icon src={icon} size={12} />
              <span className="max-w-[6rem] truncate">{w.name}</span>
              {w.men !== undefined && <span className="tabular-nums">{w.men}</span>}
            </span>
          </Tooltip>
        );
      })}
    </>
  );
}

/** Muži ze služby ve vsi (hosté) – pán je vezme do své výpravy (`leadServiceMen`). */
function ServiceGuests({
  guests,
  onLead,
}: {
  guests: NonNullable<SummonsPanelView['serviceGuests']>;
  onLead?: () => Promise<ActionResult>;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lead = async (): Promise<void> => {
    if (!onLead) return;
    setBusy(true);
    const result = await onLead();
    setBusy(false);
    setError('error' in result ? result.error : null);
  };
  return (
    <div data-testid="war-service-guests" className="flex items-center gap-1.5 text-xs">
      <Tooltip content="Muži ze služby ve vsi">
        <span tabIndex={0} className="inline-flex items-center gap-0.5">
          <Icon src={`${ICON}/guard-send.png`} />
          <span data-testid="war-service-guests-men" className="tabular-nums">
            {guests.men}
          </span>
        </span>
      </Tooltip>
      <Tooltip content={`Služba trvá do ${dateOf(guests.untilDay)}.`}>
        <span
          tabIndex={0}
          data-testid="war-service-guests-until"
          className="inline-flex items-center gap-0.5"
        >
          <Icon src="/icons/resources/hourglass.png" />
          {dateOf(guests.untilDay)}
        </span>
      </Tooltip>
      {onLead && (
        <Tooltip content={error ?? 'Vzít muže ze služby do výpravy'}>
          <button
            type="button"
            aria-label="Vzít muže ze služby do výpravy"
            data-testid="war-service-lead"
            disabled={busy}
            className="hud-icon-button ml-auto flex h-6 w-6 items-center justify-center disabled:opacity-40"
            onClick={() => void lead()}
          >
            <Icon src="/icons/expedition/saddle.png" />
          </button>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * Přímí vazalové pána ve válce `warId`: odhad mužů schopných služby (do roku 1350 jezdců – štít
 * s koněm), volba počtu nebo maxima, roh Svolat a pod svolaným vazalem, na koho se čeká. Stav
 * svolání (`load`) se načte při otevření, po každé akci a s novými daty zobrazené vsi (`refreshKey`).
 */
export function SummonList({
  view,
  warId,
  onSummon,
  load,
  onLeadServiceMen,
  refreshKey = null,
}: {
  view: HouseView;
  warId: string;
  onSummon: (
    warId: string,
    vassalageIds: string[],
    men?: Record<string, SummonsChoice>,
  ) => Promise<ActionResult>;
  load?: (warId: string) => Promise<SummonsPanelView | null>;
  onLeadServiceMen?: () => Promise<ActionResult>;
  refreshKey?: string | null;
}): ReactElement {
  const [status, setStatus] = useState<string | null>(null);
  const [panel, setPanel] = useState<SummonsPanelView | null>(null);
  const [choice, setChoice] = useState<Record<string, SummonsChoice>>({});
  const reload = useCallback(async (): Promise<void> => {
    if (!load) return;
    const next = await load(warId);
    if (next) setPanel(next);
  }, [load, warId]);
  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);
  const vassals = view.tree.filter((n) => n.depth === 1);
  if (vassals.length === 0) {
    return <p className="pt-1 text-xs opacity-70">Nemáš vazaly.</p>;
  }
  const riders = panel?.riders ?? false;
  const summon = async (vassalageId: string, men: SummonsChoice): Promise<void> => {
    const result = await onSummon(warId, [vassalageId], { [vassalageId]: men });
    setStatus('error' in result ? result.error : null);
    void reload();
  };
  const lead = onLeadServiceMen
    ? async (): Promise<ActionResult> => {
        const result = await onLeadServiceMen();
        void reload();
        return result;
      }
    : undefined;
  return (
    <div data-testid="war-summon-list" className="flex flex-col gap-1 pt-1">
      {panel?.serviceGuests && <ServiceGuests guests={panel.serviceGuests} onLead={lead} />}
      {vassals.map((node) => {
        const service = node.terms.service;
        const men = choice[node.vassalageId] ?? service?.men ?? 1;
        const max = men === 'max';
        const waits = panel?.waits.find((w) => w.vassalageId === node.vassalageId)?.waits;
        const shield =
          node.shield.low === node.shield.high
            ? `${node.shield.low}`
            : `${node.shield.low}–${node.shield.high}`;
        const set = (value: SummonsChoice): void =>
          setChoice((c) => ({ ...c, [node.vassalageId]: value }));
        return (
          <div
            key={node.vassalageId}
            data-testid="war-summon-row"
            data-vassalage-id={node.vassalageId}
            className="flex flex-col gap-0.5 text-xs"
          >
            <div className="flex items-center gap-1.5">
              <span className="min-w-0 flex-1 truncate">
                {node.house.lordName ?? 'Rod bez jména'}
              </span>
              <Tooltip
                content={riders ? 'Jezdci schopní služby – odhad' : 'Muži schopní služby – odhad'}
              >
                <span
                  tabIndex={0}
                  data-testid="war-vassal-shield"
                  data-riders={riders ? 'true' : undefined}
                  className="inline-flex items-center gap-0.5 tabular-nums"
                >
                  <Icon src={riders ? '/icons/resources/horse.png' : `${ICON}/shield.png`} />
                  {shield}
                </span>
              </Tooltip>
              {/* při maximu pole není – maximum ukazuje stisknutý přepínač ∞ */}
              {!max && (
                <Tooltip
                  content={
                    service
                      ? `Kolik ${riders ? 'jezdců' : 'mužů'} chceš – domluveno ${service.men}`
                      : 'Vazal službu nedomluvil.'
                  }
                >
                  <input
                    type="number"
                    min={1}
                    max={999}
                    aria-label={riders ? 'Jezdci' : 'Muži'}
                    data-testid="war-summon-count"
                    disabled={!service}
                    value={men}
                    onChange={(event) =>
                      set(Math.min(999, Math.max(1, Math.floor(Number(event.target.value)) || 1)))
                    }
                    className="hud-inset w-10 rounded-sm px-1 text-right tabular-nums disabled:opacity-50"
                  />
                </Tooltip>
              )}
              <Tooltip content={riders ? 'Všechny jezdce' : 'Všechny muže'}>
                <button
                  type="button"
                  aria-label={riders ? 'Všechny jezdce' : 'Všechny muže'}
                  aria-pressed={max}
                  data-testid="war-summon-max"
                  disabled={!service}
                  className={`hud-icon-button flex h-6 w-6 items-center justify-center text-base leading-none disabled:opacity-40 ${
                    max ? 'ring-1 ring-[#f3cf86]' : 'opacity-70'
                  }`}
                  onClick={() => set(max ? (service?.men ?? 1) : 'max')}
                >
                  ∞
                </button>
              </Tooltip>
              <Tooltip
                content={
                  service
                    ? `Svolat – ${max ? `všechny ${riders ? 'jezdce' : 'muže'}` : `${men} ${menWord(men, riders)}`} na ${service.days} dní`
                    : 'Vazal službu nedomluvil.'
                }
              >
                <button
                  type="button"
                  aria-label="Svolat"
                  data-testid="war-summon-vassal"
                  data-vassalage-id={node.vassalageId}
                  disabled={!service}
                  className="hud-icon-button flex h-6 w-6 items-center justify-center disabled:opacity-40"
                  onClick={() => void summon(node.vassalageId, men)}
                >
                  <Icon src={`${ICON}/horn.png`} />
                </button>
              </Tooltip>
            </div>
            {waits && (
              <div
                data-testid="war-summon-waits"
                className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-2 opacity-90"
              >
                <Waits waits={waits} />
              </div>
            )}
          </div>
        );
      })}
      {status && (
        <span data-testid="war-summon-error" className="text-xs text-[#e0a090]">
          {status}
        </span>
      )}
    </div>
  );
}
