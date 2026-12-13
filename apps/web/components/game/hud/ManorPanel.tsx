import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { MERCHANTS, type Direction8, type TrailOption } from '@bohemia/game';
import { usePanelOptions } from '@/hooks/use-panel-options';
import { useDismiss } from '@/hooks/use-dismiss';
import type { StoneManorView, VillageManor } from '@/lib/manor-view';
import { DIRECTION_NAMES, goodsNames } from '@/lib/trade-names';
import { formatDecimal, formatInteger, plural } from '@/lib/village-format';
import { useRightDenied } from './rights';
import { logsText } from './StructureUseButtons';
import { Tooltip } from './Tooltip';
import { PrisonersPanel, type PrisonerAction } from './PrisonersPanel';
import { Stat } from './selection/parts';

// Dvorec vojvody v panelu výběru (trade.md – Dvorec vojvody): vylepšení celé vsi – zemská stezka
// do jednoho z 8 směrů (růžice šipek) a obchod se sousedy po hotových stezkách. Jako v 0 A.D.:
// ikony, cena v popisku, zašedlé s důvodem červeně.

/** Rozložení růžice 3 × 3 – sever nahoře, uprostřed dvorec. */
const COMPASS: readonly (Direction8 | null)[] = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE'];

const iconButton = (busy: boolean): string =>
  `hud-inset h-10 w-10 overflow-hidden rounded ${busy ? 'disabled:cursor-wait disabled:opacity-60' : 'disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale'}`;

/** Ikona s číslem v popisku (práce, dřevo, dny cesty). */
function Cost({ icon, children }: { icon: string; children: ReactNode }): ReactElement {
  return (
    <span className="flex items-center gap-1">
      <img src={`/icons/resources/${icon}.png`} alt="" width={16} height={16} />
      {children}
    </span>
  );
}

/**
 * Stromy v průseku lesem (roads.md – Průsek lesem) – vykácí se se stavbou, klády na hromadu.
 */
export function SwathTrees({ trees }: { trees: number }): ReactElement {
  return (
    <span className="flex items-center gap-1" data-testid="swath-trees">
      <img src="/icons/build/dub.png" alt="Průsek lesem" width={16} height={16} />
      {trees}
    </span>
  );
}

/**
 * Popisek směru stezky: název, cena (práce, dřevo hatě), stromy v průseku lesem, délka a dny
 * cesty nosičů, důvod červeně.
 */
function TrailTooltip({ option }: { option: TrailOption }): ReactElement {
  const name = DIRECTION_NAMES[option.direction].name;
  return (
    <span className="flex flex-col gap-0.5">
      <span>Zemská stezka – {name}</span>
      {option.status === 'none' && option.lengthM !== null && (
        <span className="flex items-center gap-2 tabular-nums">
          <Cost icon="labor">{formatDecimal(option.laborManDays, 0)}</Cost>
          {option.trees > 0 && <Cost icon="wood">{option.trees}</Cost>}
          {option.swathTrees > 0 && <SwathTrees trees={option.swathTrees} />}
          <span>{formatInteger(option.lengthM)} m</span>
          {option.tripDays !== null && <Cost icon="date">{option.tripDays}</Cost>}
        </span>
      )}
      {option.status === 'building' && (
        <span className="tabular-nums">{Math.round(option.progress * 100)} %</span>
      )}
      {option.status === 'none' && option.blocked && (
        <span data-testid="trail-blocked" className="font-semibold text-red-400">
          {option.blocked}
        </span>
      )}
    </span>
  );
}

/** Šipka růžice, dokud server směry nespočítá – zašedlá, bez popisku. */
const WAITING_ARROW =
  'hud-inset h-10 w-10 overflow-hidden rounded text-xl font-bold text-[#ecdfc4] disabled:cursor-wait disabled:opacity-45 disabled:grayscale';

/**
 * Růžice stezek: 8 šipek kolem dvorce. Hotová stezka zlatě, rozestavěná s průběhem, kam stezka
 * nevede nebo chybí dřevo, zašedlé s důvodem v popisku. Bez směrů (`trails` null – server je ještě
 * počítá) dvorec a 8 zašedlých šipek bez popisku.
 */
export function TrailCompass({
  trails,
  busy = false,
  onBuild,
}: {
  trails: readonly TrailOption[] | null;
  busy?: boolean;
  onBuild?: (direction: Direction8) => void;
}): ReactElement {
  const denied = useRightDenied('build');
  return (
    <div
      data-testid="trail-compass"
      role="group"
      aria-label="Zemská stezka"
      aria-busy={trails === null}
      className="grid grid-cols-3 gap-1"
    >
      {COMPASS.map((direction, i) => {
        if (direction === null) {
          return (
            <img
              key={i}
              src="/icons/build/dvorec.png"
              alt=""
              width={40}
              height={40}
              className="hud-inset h-10 w-10 rounded"
            />
          );
        }
        const { arrow, name } = DIRECTION_NAMES[direction];
        if (trails === null) {
          return (
            <button
              key={i}
              type="button"
              data-testid={`trail-${direction}`}
              aria-label={`Zemská stezka – ${name}`}
              disabled
              className={WAITING_ARROW}
            >
              {arrow}
            </button>
          );
        }
        const option = trails.find((t) => t.direction === direction);
        if (!option) return <span key={i} />;
        const done = option.status === 'built';
        return (
          <Tooltip
            key={i}
            denied={denied}
            placement="above"
            content={<TrailTooltip option={option} />}
          >
            <button
              type="button"
              data-testid={`trail-${direction}`}
              data-status={option.status}
              aria-label={`Zemská stezka – ${name}`}
              disabled={
                option.status !== 'none' ||
                option.blocked !== null ||
                busy ||
                !onBuild ||
                denied !== null
              }
              aria-busy={busy}
              onClick={() => onBuild?.(direction)}
              className={`${iconButton(busy)} relative text-xl font-bold ${done ? 'text-[#f3cf86] ring-2 ring-[#c9a14a]' : 'text-[#ecdfc4]'}`}
            >
              {arrow}
              {option.status === 'building' && (
                <span className="absolute inset-x-1 bottom-1 h-1 rounded bg-black/50">
                  <span
                    className="block h-full rounded bg-[#d8b25c]"
                    style={{ width: `${Math.round(option.progress * 100)}%` }}
                  />
                </span>
              )}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Co cizí kupci kupují a prodávají – do popisku. */
const MERCHANTS_TRADE = `kupují ${goodsNames(MERCHANTS.wants)}, prodávají ${goodsNames(MERCHANTS.goods)}`;

/**
 * Cizí kupci (markets.md – Rozhodnutí plánu 4, bod 12): ikona a za kolik dní přijedou; ves bez stezky
 * (`merchantsDay` null) nic. Den příjezdu je dnešek jen tehdy, když kupci dnes přijeli.
 */
function MerchantsStat({ market }: { market: VillageManor['market'] }): ReactElement | null {
  if (market.merchantsDay === null) return null;
  const days = market.merchantsDay - market.day;
  const when =
    days === 0
      ? 'Kupci jsou dnes ve vsi'
      : `Kupci přijedou za ${formatInteger(days)} ${plural(days, 'den', 'dny', 'dní')}`;
  return (
    <Stat icon="merchants" name={`${when} – ${MERCHANTS_TRADE}`} testId="manor-merchants">
      {formatInteger(days)}
    </Stat>
  );
}

/** Plot dvora během stavby – ikona plotu s postupem práce v procentech (trade.md – Dvůr od prvního dne). */
function FenceStat({ fence }: { fence: { done: number; cost: number } }): ReactElement {
  const percent = fence.cost > 0 ? Math.min(100, Math.floor((fence.done / fence.cost) * 100)) : 0;
  return (
    <Stat icon="fort-fence" name="Plot dvora" testId="manor-fence">
      {percent} %
    </Stat>
  );
}

/** Otroci vsi – ikona s počtem, v popisku pokřtění (prodat je nejde; markets.md – Pravidla 7). */
function SlavesStat({ slaves }: { slaves: { all: number; baptized: number } }): ReactElement {
  const { all, baptized } = slaves;
  const name =
    baptized > 0
      ? `Otroci – ${all}, z toho ${baptized} ${plural(baptized, 'pokřtěný', 'pokřtění', 'pokřtěných')} – prodat ${baptized === 1 ? 'ho' : 'je'} nejde`
      : `Otroci – ${all}`;
  return (
    <Stat icon="slave" name={name} testId="manor-slaves">
      {formatInteger(all)}
    </Stat>
  );
}

/** Ikona kamenného dvorce; dokud soubor nevznikne (úloha 7), nastoupí ikona dvorce. */
const STONE_MANOR_ICON = '/icons/build/dvorec-kamen.png';
const STONE_MANOR_FALLBACK = '/icons/build/dvorec.png';
/** Ikona Postavit střechu – krov a střecha. */
const ROOF_ICON = '/icons/build/tesar.png';

/**
 * Přestavět na kámen, u shořelého kamenného dvorce Postavit střechu (manor.md – Rozhraní): ikona,
 * cena v popisku (čd, vápno, kámen, klády), důvod, proč nejde, u kurzoru. Dokud příkaz běží, stojí.
 */
function StoneManorButton({
  stone,
  onRebuild,
  onRoof,
}: {
  stone: StoneManorView;
  onRebuild?: () => Promise<void>;
  onRoof?: () => Promise<void>;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const rightDenied = useRightDenied('build');
  const roof = stone.roof === true;
  const act = roof ? onRoof : onRebuild;
  const denied = rightDenied ?? stone.blocked;
  const work = `${formatInteger(Math.ceil(stone.laborManDays))} čd`;
  const label = roof
    ? `Postavit střechu – ${work} a ${logsText(stone.logs)}`
    : `Přestavět na kámen – ${work}, ${formatDecimal(stone.limeT, 1)} t vápna, ${formatInteger(Math.ceil(stone.stoneM3))} m³ kamene a ${logsText(stone.logs)}`;
  return (
    <Tooltip placement="above" denied={denied} content={label}>
      <button
        type="button"
        data-testid={roof ? 'manor-roof' : 'manor-stone'}
        aria-label={roof ? 'Postavit střechu' : 'Přestavět na kámen'}
        aria-busy={busy}
        disabled={!act || busy || denied !== null}
        onClick={() => {
          if (!act || busy) return;
          setBusy(true);
          void act().finally(() => setBusy(false));
        }}
        className={iconButton(busy)}
      >
        <img
          src={roof ? ROOF_ICON : STONE_MANOR_ICON}
          alt=""
          width={40}
          height={40}
          className="h-full w-full"
          {...(roof
            ? {}
            : {
                onError: (e) => {
                  if (!e.currentTarget.src.endsWith(STONE_MANOR_FALLBACK)) {
                    e.currentTarget.src = STONE_MANOR_FALLBACK;
                  }
                },
              })}
        />
      </button>
    </Tooltip>
  );
}

/**
 * Vylepšení vsi ve dvorci: tlačítko zemské stezky (otevře růžici směrů), lov a vojsko. Růžice se
 * otevře nad panelem výběru (`hud-popup` – panel se nezvětší) a zavře ji stisk myši mimo ni.
 */
export function ManorUpgrades({
  manor,
  onBuildTrail,
  onDeclareHunt,
  onDecidePrisoner,
  onOpenMarket,
  onRebuildInStone,
  onRoofManor,
}: {
  manor: VillageManor;
  onBuildTrail?: (direction: Direction8) => Promise<void>;
  onDeclareHunt?: () => Promise<string | null | void>;
  /** Rozhodnutí o zajatci (držet, propustit, popravit); vrací důvod odmítnutí. */
  onDecidePrisoner?: (id: string, action: PrisonerAction) => Promise<string | null | void>;
  /** Otevře panel Trh (markets.md – Pravidla 9); bez obsluhy je tlačítko zašedlé. */
  onOpenMarket?: () => void;
  /** Přestavět dvorec na kámen (manor.md – Druhy dvorce). */
  onRebuildInStone?: () => Promise<void>;
  /** Nová střecha shořelého kamenného dvorce. */
  onRoofManor?: () => Promise<void>;
}): ReactElement {
  const [open, setOpen] = useState<'trail' | null>(null);
  const [busy, setBusy] = useState(false);
  const huntDenied = useRightDenied('steward');
  const tradeDenied = useRightDenied('trade');
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(open !== null, rootRef, () => setOpen(null));
  const build = (direction: Direction8): void => {
    if (!onBuildTrail || busy) return;
    setBusy(true);
    void onBuildTrail(direction).finally(() => setBusy(false));
  };
  // stezky do 8 směrů server spočítá až pro otevřený kompas (panel-options.ts)
  const asked = usePanelOptions(open === 'trail' ? { panel: 'trails' } : null);
  const trails = asked?.panel === 'trails' ? asked.trails : null;
  const toggle = (what: 'trail'): void => setOpen((o) => (o === what ? null : what));
  return (
    <div ref={rootRef} data-testid="manor-upgrades" className="flex items-center gap-1.5">
      <Tooltip placement="above" content="Zemská stezka">
        <button
          type="button"
          data-testid="manor-trail"
          aria-label="Zemská stezka"
          aria-expanded={open === 'trail'}
          onClick={() => toggle('trail')}
          className={iconButton(false)}
        >
          <img
            src="/icons/build/stezka.png"
            alt=""
            width={40}
            height={40}
            className="h-full w-full"
          />
        </button>
      </Tooltip>
      <Tooltip
        placement="above"
        denied={huntDenied}
        content={
          <span className="flex flex-col gap-0.5">
            <span>Lov</span>
            {manor.huntDenied !== null && (
              <span data-testid="hunt-blocked" className="font-semibold text-red-400">
                {manor.huntDenied}
              </span>
            )}
          </span>
        }
      >
        <button
          type="button"
          data-testid="manor-hunt"
          aria-label="Lov"
          disabled={manor.huntDenied !== null || !onDeclareHunt || busy || huntDenied !== null}
          onClick={() => {
            if (!onDeclareHunt || busy) return;
            setBusy(true);
            void onDeclareHunt().finally(() => setBusy(false));
          }}
          className={iconButton(busy)}
        >
          <img
            src="/icons/resources/spear.png"
            alt=""
            width={40}
            height={40}
            className="h-full w-full object-contain p-1"
          />
        </button>
      </Tooltip>
      <Tooltip placement="above" denied={tradeDenied} content="Obchod">
        <button
          type="button"
          data-testid="manor-market"
          aria-label="Obchod"
          disabled={!onOpenMarket || tradeDenied !== null}
          onClick={() => onOpenMarket?.()}
          className={iconButton(false)}
        >
          <img
            src="/icons/build/obchod.png"
            alt=""
            width={40}
            height={40}
            className="h-full w-full"
          />
        </button>
      </Tooltip>
      {manor.stone && (
        <StoneManorButton
          stone={manor.stone}
          {...(onRebuildInStone ? { onRebuild: onRebuildInStone } : {})}
          {...(onRoofManor ? { onRoof: onRoofManor } : {})}
        />
      )}
      {manor.fence && <FenceStat fence={manor.fence} />}
      <MerchantsStat market={manor.market} />
      {manor.slaves && <SlavesStat slaves={manor.slaves} />}
      {manor.prisoners && onDecidePrisoner && (
        <PrisonersPanel prisoners={manor.prisoners} onDecide={onDecidePrisoner} />
      )}
      {open === 'trail' && (
        <div className="hud-panel hud-popup p-2" data-hud-block>
          <TrailCompass trails={trails} busy={busy} onBuild={build} />
        </div>
      )}
    </div>
  );
}
