'use client';

import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  dateOfDayIndex,
  getWorldState,
  type ComputeProgress,
  type HappinessParts,
  type TimeSkip,
  type WorldClock,
} from '@bohemia/game';
import { useDismiss } from '@/hooks/use-dismiss';
import { useSkipProgress } from '@/hooks/use-skip-progress';
import {
  clockHandAngle,
  dateRefreshDelay,
  formatGameDate,
  formatGameDuration,
  formatWorldState,
} from '@/lib/game-date';
import { dayHourAt } from '@/lib/scene/day-light';
import { MENU_HOTKEY } from '@/lib/game-menu';
import { PANEL_HOTKEYS } from '@/lib/panel-keys';
import { formatDecimal, formatInteger, formatPercent } from '@/lib/village-format';
import type { VillageListItem } from '@/lib/village-list';
import type { VillageView } from '@/lib/village-view';
import { FaithCross } from './BaptizeButton';
import { Tooltip } from './Tooltip';
import { LordAwayBadge } from './LordAwayBadge';
import { VillageSwitcher } from './VillageSwitcher';
import { seedName } from './selection/fields';

/**
 * Stav jídla pro barvu ikony nasycení: syto / hlad / velký hlad. Řídí ho energie (hlad –
 * diet.md: hladem se umírá z energie), ne nasycení – ves jen s obilím má nasycení ≈ 80 %
 * natrvalo, a přesto nehladoví.
 */
export function satiationState(
  view: Pick<VillageView, 'hungry' | 'starving'> & { diet: Pick<VillageView['diet'], 'energy'> },
): 'fed' | 'hungry' | 'starving' {
  if (view.starving || view.diet.energy < 0.6) return 'starving';
  if (view.hungry || view.diet.energy < 0.995) return 'hungry';
  return 'fed';
}

const SATIATION_GLOW: Record<ReturnType<typeof satiationState>, string> = {
  fed: 'drop-shadow(0 0 3px rgb(120 210 110 / 0.9))',
  hungry: 'drop-shadow(0 0 3px rgb(240 180 60 / 0.95))',
  starving: 'drop-shadow(0 0 4px rgb(235 70 50 / 1)) saturate(0.6)',
};

/** Popisek snopů v liště (production-chains.md – Humno): nevymlácené zrno. */
export function sheavesName(): string {
  return 'Snopy – nevymláceno (kg zrna)';
}

function Resource({
  icon,
  name,
  testId,
  children,
  filter,
  tooltipOff = false,
  iconNode,
}: {
  icon: string;
  /** Vlastní ikona (např. ciferník) místo obrázku. */
  iconNode?: ReactNode;
  /** Popisek – název, případně řádky s ikonami a čísly. */
  name: ReactNode;
  /** Popisek se neukáže (rozpis zásob je otevřený a číslo by překryl). */
  tooltipOff?: boolean;
  testId: string;
  children?: ReactNode;
  filter?: string;
}): ReactElement {
  return (
    <Tooltip content={name} off={tooltipOff}>
      <span data-hud-block className="flex h-8 items-center gap-1 px-1.5" tabIndex={0}>
        {iconNode ?? (
          <img
            src={`/icons/resources/${icon.includes('.') ? icon : `${icon}.png`}`}
            alt=""
            width={26}
            height={26}
            className="h-[26px] w-[26px]"
            style={filter ? { filter } : undefined}
          />
        )}
        {children !== undefined && (
          <span data-testid={testId} className="text-sm font-semibold tabular-nums">
            {children}
          </span>
        )}
      </span>
    </Tooltip>
  );
}

/** Řádek rozpisu zásob v panelu u ikony lišty – ikona, popisek (v `Tooltip`) a číslo. */
export interface StockRow {
  key: string;
  icon: string;
  name: string;
  amount: number;
}

/**
 * Rozpis zásob plodin (kg): obilí bez hromady osiva, osivo (jen když ho ves drží – popisek jako
 * v panelu pole), luštěniny a jablka – snopy jsou mezistupeň zpracování, nepočítají se. Hromadu
 * osiva (okna setí i zimní) ves nejí (diet.md – Co hráč vidí; Martin 18. 11. 2026 – volba E z D95).
 */
export function grainStockRows(
  view: Pick<VillageView, 'storesKg' | 'legumesKg' | 'applesKg' | 'sowingSeed'>,
): StockRow[] {
  const seed = view.sowingSeed;
  const seedKg = seed ? Math.min(Math.max(0, seed.kg), Math.max(0, view.storesKg)) : 0;
  return [
    { key: 'grain', icon: 'food', name: 'Obilí (kg)', amount: view.storesKg - seedKg },
    ...(seed ? [{ key: 'seed', icon: 'food', name: seedName(seed), amount: seedKg }] : []),
    { key: 'legumes', icon: 'legumes', name: 'Luštěniny (kg)', amount: view.legumesKg },
    { key: 'apples', icon: 'apples', name: 'Jablka (kg)', amount: view.applesKg },
  ];
}

/** Součet kg plodin v zásobě (obilí bez osiva, luštěniny, jablka) – číslo u ikony obilí v liště. */
export function grainStockTotal(
  view: Pick<VillageView, 'storesKg' | 'legumesKg' | 'applesKg' | 'sowingSeed'>,
): number {
  return grainStockRows(view)
    .filter((row) => row.key !== 'seed')
    .reduce((sum, row) => sum + row.amount, 0);
}

/** Rozpis domácích zvířat vsi podle druhů (skot, voli, ovce, kozy, prasata, koně), jen druhy, které ves má. */
export function livestockRows(view: Pick<VillageView, 'livestock' | 'horses'>): StockRow[] {
  const all: StockRow[] = [
    { key: 'cow', icon: 'cow', name: 'Skot', amount: view.livestock.herds.cow },
    { key: 'ox', icon: 'ox', name: 'Voli', amount: view.livestock.oxen },
    { key: 'sheep', icon: 'sheep', name: 'Ovce', amount: view.livestock.herds.sheep },
    { key: 'goat', icon: 'goat', name: 'Kozy', amount: view.livestock.herds.goat },
    { key: 'pig', icon: 'pig', name: 'Prasata', amount: view.livestock.herds.pig },
    {
      key: 'horse',
      icon: 'horse',
      name: 'Koně',
      amount: (view.horses?.count ?? 0) + (view.livestock.looseHorses ?? 0),
    },
  ];
  return all.filter((row) => row.amount > 0);
}

/** Součet kusů domácích zvířat vsi – číslo u ikony dobytka v liště. */
export function livestockTotal(view: Pick<VillageView, 'livestock' | 'horses'>): number {
  return livestockRows(view).reduce((sum, row) => sum + row.amount, 0);
}

/**
 * Ikona zásob v liště s číslem celku; klik otevře u ní malý panel s rozpisem (ikony s čísly, slova
 * v popiscích), další klik, Esc nebo stisk mimo ho zavře – jako panel u data.
 */
export function StockBreakdown({
  icon,
  name,
  tooltip,
  total,
  rows = [],
  panel,
  testId,
  footer = null,
  format = formatInteger,
  filter,
}: {
  icon: string;
  name: string;
  /** Popisek ikony, když nestačí název (štěstí – řádky víry); výchozí `name`. */
  tooltip?: ReactNode;
  total: number;
  rows?: readonly StockRow[];
  /** Vlastní obsah panelu místo řádků `rows` (rozpis štěstí – slova jen v popiscích řádků). */
  panel?: ReactNode;
  /** Číslo celku má `testId`, tlačítko `<testId>-toggle`, panel `<testId>-panel`. */
  testId: string;
  /** Řádek pod rozpisem (u plodin na jak dlouho vystačí zásoby – `FoodLastsRow`). */
  footer?: ReactNode;
  /** Zápis čísla celku i řádků – kusy a kg celým číslem, nasycení v procentech. */
  format?: (amount: number) => string;
  /** CSS filtr ikony (nasycení – barva podle hladu). */
  filter?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useDismiss(open, ref, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);
  return (
    <span ref={ref} className="relative flex items-center">
      <button
        type="button"
        data-testid={`${testId}-toggle`}
        aria-label={name}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="cursor-pointer rounded hover:bg-white/5 aria-expanded:bg-white/10"
      >
        <Resource
          icon={icon}
          name={tooltip ?? name}
          testId={testId}
          tooltipOff={open}
          filter={filter}
        >
          {format(total)}
        </Resource>
      </button>
      {open && (
        <span
          data-hud-block
          data-testid={`${testId}-panel`}
          className="hud-panel absolute top-full left-0 z-30 mt-1 flex w-max flex-col gap-0.5 p-1.5 text-sm whitespace-nowrap"
        >
          {panel}
          {rows.map((row) => (
            <span key={row.key} className="flex items-center gap-2 px-1">
              <img
                src={`/icons/resources/${row.icon}.png`}
                alt=""
                width={22}
                height={22}
                className="h-[22px] w-[22px] shrink-0"
              />
              <span className="text-[#bfa77a]">{row.name}</span>
              <span
                data-testid={`${testId}-${row.key}`}
                className="ml-auto min-w-10 pl-3 text-right font-semibold tabular-nums"
              >
                {format(row.amount)}
              </span>
            </span>
          ))}
          {footer}
        </span>
      )}
    </span>
  );
}

/**
 * Popisek řádku zásob (D56): do kdy zásoby vystačí – poslední den plného přídělu (`dayIndex` +
 * `days`) z herního kalendáře.
 */
export function foodLastsTooltip(dayIndex: number, days: number): string {
  if (days <= 0) return 'Zásoby nevystačí ani na den – bez sklizně, při plném přídělu.';
  const until = formatGameDate(dateOfDayIndex(dayIndex + days));
  return `Zásoby vystačí do ${until} – bez sklizně, při plném přídělu.`;
}

/**
 * Řádek pod rozpisem plodin (Martin 15. 11. 2026: „dolů do panelu s plodinami napiš, na jak
 * dlouho vystačí zásoby“): přesýpací hodiny a doba („1 rok 3 měsíce“), slova jen v popisku.
 */
export function FoodLastsRow({ dayIndex, days }: { dayIndex: number; days: number }): ReactElement {
  return (
    <Tooltip content={foodLastsTooltip(dayIndex, days)} placement="below-right" block>
      <span
        tabIndex={0}
        className="mt-0.5 flex w-full items-center gap-2 border-t border-[#5c4526] px-1 pt-1"
      >
        <img
          src="/icons/resources/hourglass.png"
          alt=""
          width={22}
          height={22}
          className="h-[22px] w-[22px] shrink-0"
        />
        <span
          data-testid="village-stores-last"
          className="ml-auto min-w-10 pl-3 text-right font-semibold tabular-nums"
        >
          {formatGameDuration(dayIndex, dayIndex + days)}
        </span>
      </span>
    </Tooltip>
  );
}

/** Lidí ve vsi – děti, dospělí a starší. */
function villagePeople(view: Pick<VillageView, 'people'>): number {
  return view.people.children + view.people.adults + view.people.elders;
}

/** Je ve vsi víc lidí, než kolik uživí pole (fields.md – Co hráč vidí, Pole uživí)? */
export function fieldCapacityShort(view: Pick<VillageView, 'people' | 'fieldCapacity'>): boolean {
  const capacity = view.fieldCapacity;
  return !!capacity && villagePeople(view) > Math.round(capacity.people);
}

/**
 * Lidé v liště: „31“ a u vsi s poli „31 / ≈ 22“ – kolik lidí je a kolik jich uživí pole
 * (Martin 24. 10. 2026: počet lidí a kolik ves uživí v jedné ikoně).
 */
export function peopleLabel(view: Pick<VillageView, 'people' | 'fieldCapacity'>): string {
  const people = formatInteger(villagePeople(view));
  return view.fieldCapacity ? `${people} / ≈ ${formatInteger(view.fieldCapacity.people)}` : people;
}

/**
 * Ubytování lidí (D80, Martin 15. 11. 2026): `full` = lidé právě zaplnili místa (žádné volné),
 * `over` = lidí je víc než míst, jinak `ok` (nebo `unknown` bez údaje o místech).
 */
export function housingState(
  view: Pick<VillageView, 'people' | 'housingPlaces'>,
): 'ok' | 'full' | 'over' | 'unknown' {
  const places = view.housingPlaces;
  if (places === undefined) return 'unknown';
  const people = villagePeople(view);
  return people > places ? 'over' : people === places ? 'full' : 'ok';
}

/** Barva čísla lidí podle ubytování: plno žlutooranžově, přeplněno červeně. */
export function housingClass(
  view: Pick<VillageView, 'people' | 'housingPlaces'>,
): string | undefined {
  const state = housingState(view);
  return state === 'over' ? 'text-red-400' : state === 'full' ? 'text-amber-300' : undefined;
}

/** Řádek tooltipu „Bydlení 31 / 32 míst“ (ikona lidí, barva jako číslo v liště). */
function HousingLine({ view }: { view: VillageView }): ReactElement | null {
  if (view.housingPlaces === undefined) return null;
  const cls = housingClass(view);
  return (
    <span
      data-testid="housing-places"
      className={`mt-0.5 flex items-center gap-1 tabular-nums ${cls ? `font-semibold ${cls}` : 'text-[#bfa77a]'}`}
    >
      <img src="/icons/resources/people.png" alt="Bydlení" width={16} height={16} />
      Bydlení {formatInteger(villagePeople(view))} / {formatInteger(view.housingPlaces)} míst
    </span>
  );
}

/**
 * Počet lidí v liště: číslo lidí podle ubytování (plno žlutooranžově, přeplněno červeně), část
 * „/ ≈ N“ podle polí – barvy se nemíchají.
 */
export function PeopleCount({ view }: { view: VillageView }): ReactElement {
  const label = peopleLabel(view);
  const head = formatInteger(villagePeople(view));
  return (
    <>
      <span data-testid="people-count" className={housingClass(view)}>
        {head}
      </span>
      <span className={fieldCapacityShort(view) ? 'text-red-400' : undefined}>
        {label.slice(head.length)}
      </span>
    </>
  );
}

/** Tooltip lidí: kolik jich je, kolik míst k bydlení a kolik jich uživí pole (`FieldCapacityTooltip`). */
export function PeopleTooltip({ view }: { view: VillageView }): ReactElement {
  if (!view.fieldCapacity) {
    return (
      <span className="block">
        <span className="font-semibold">Lidé</span>
        <HousingLine view={view} />
      </span>
    );
  }
  return <FieldCapacityTooltip view={view} />;
}

/**
 * Tooltip pole uživí (fields.md – Co hráč vidí): kolik lidí uživí pole v ustáleném oběhu a kolik
 * jich ve vsi je (červeně, když je lidí víc), pod tím pole v oběhu a úrodnost.
 */
export function FieldCapacityTooltip({ view }: { view: VillageView }): ReactElement {
  const capacity = view.fieldCapacity;
  if (!capacity) return <span>Pole</span>;
  return (
    <span className="block" data-testid="field-capacity-tooltip">
      <span className="font-semibold">Pole uživí ≈ {formatInteger(capacity.people)} lidí</span>
      <span
        data-testid="field-capacity-people"
        className={`mt-0.5 flex items-center gap-1 tabular-nums ${fieldCapacityShort(view) ? 'font-semibold text-red-400' : 'text-[#bfa77a]'}`}
      >
        <img src="/icons/resources/people.png" alt="Lidé" width={16} height={16} />
        {villagePeople(view)}
      </span>
      <span className="mt-0.5 block text-[#bfa77a] tabular-nums">
        pole v oběhu {formatDecimal(capacity.rotationHa, 1)} ha · úrodnost{' '}
        {formatInteger(capacity.fertility)}
      </span>
      <HousingLine view={view} />
      <span
        data-testid="field-capacity-soil"
        className="mt-0.5 flex items-center gap-1 text-[#bfa77a] tabular-nums"
      >
        <img src="/icons/resources/fields.png" alt="Půda" width={16} height={16} />
        {Math.floor(capacity.soil * 100)} %
      </span>
    </span>
  );
}

/** Potraviny v rozpisu nasycení – pořadí řádků, ikona a název (diet.md – Co hráč vidí). */
const SATIATION_SOURCES: readonly {
  key: keyof VillageView['diet']['parts'];
  icon: string;
  name: string;
}[] = [
  { key: 'grain', icon: 'food', name: 'Obilí' },
  { key: 'legumes', icon: 'legumes', name: 'Luštěniny' },
  // ikona zvěřiny zatím nejbližší existující (jelen); čerstvé maso a mléko mají vlastní
  // (Martin 7. 12. 2026)
  { key: 'freshMeat', icon: 'fresh-meat', name: 'Čerstvé maso' },
  { key: 'smokedMeat', icon: 'meat', name: 'Uzené maso' },
  { key: 'fish', icon: 'fish', name: 'Ryby' },
  { key: 'game', icon: 'deer', name: 'Zvěřina' },
  { key: 'milk', icon: 'milk', name: 'Mléko' },
  { key: 'cheese', icon: 'cheese', name: 'Sýr' },
  { key: 'eggs', icon: 'eggs', name: 'Vejce' },
  { key: 'fruit', icon: 'apples', name: 'Ovoce' },
  { key: 'honey', icon: 'honey', name: 'Med' },
  { key: 'wine', icon: 'wine', name: 'Víno' },
];

type SatiationViewInput = Pick<VillageView, 'satiation'> & {
  diet: Pick<VillageView['diet'], 'parts'>;
};

/** Nasycení v celých procentech jako u mističky v liště (`formatPercent`). */
function satiationPoints(satiation: number): number {
  return Math.round(Math.min(1, Math.max(0, satiation)) * 100);
}

/** Procenta nasycení – číslo u mističky i řádky rozpisu. */
function formatPoints(points: number): string {
  return `${formatInteger(points)} %`;
}

/**
 * Rozpis nasycení po potravinách (Martin 6. 12. 2026; diet.md – Co hráč vidí): kolik procentních
 * bodů nasycení tvoří která potravina (`view.diet.parts` – `satiationParts` jádra; maso po původu,
 * mléko a sýr zvlášť). Body se zaokrouhlí největšími zbytky, aby součet řádků byl číslo u mističky;
 * potravina, která nedá ani bod (nejedla se), se nevypíše.
 */
export function satiationRows(view: SatiationViewInput): StockRow[] {
  const target = satiationPoints(view.satiation);
  const exact = SATIATION_SOURCES.map(({ key }) => Math.max(0, view.diet.parts[key]) * 100);
  const points = exact.map((value) => Math.floor(value));
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .filter(({ index }) => (exact[index] ?? 0) > 0)
    .sort((a, b) => b.remainder - a.remainder);
  let left = target - points.reduce((total, value) => total + value, 0);
  for (let i = 0; left > 0 && byRemainder.length > 0; i = (i + 1) % byRemainder.length, left--) {
    const index = byRemainder[i]!.index;
    points[index] = (points[index] ?? 0) + 1;
  }
  for (let i = byRemainder.length - 1; left < 0 && i >= 0; i--) {
    const index = byRemainder[i]!.index;
    if ((points[index] ?? 0) > 0) {
      points[index] = (points[index] ?? 0) - 1;
      left++;
    }
  }
  return SATIATION_SOURCES.map(({ key, icon, name }, index) => ({
    key,
    icon,
    name,
    amount: points[index] ?? 0,
  })).filter((row) => row.amount > 0);
}

/**
 * Mistička nasycení v liště (Martin 6. 12. 2026: „z nasycení vynech energii a bílkoviny. Porcenta
 * dej na panel hned vedle té mističky“): procenta vedle ikony, barva ikony podle energie
 * (`satiationState`), popisek jen „Nasycení“, klik otevře rozpis po potravinách (`satiationRows`).
 */
export function SatiationBreakdown({
  view,
  filter,
}: {
  view: SatiationViewInput;
  filter?: string;
}): ReactElement {
  return (
    <StockBreakdown
      icon="satiation"
      name="Nasycení"
      total={satiationPoints(view.satiation)}
      rows={satiationRows(view)}
      testId="village-satiation-value"
      format={formatPoints}
      filter={filter}
    />
  );
}

/**
 * Popisek volné práce (lord.md – Co hráč vidí): u cvičící vojvodovy rodiny řádek s ikonou dvorce
 * a číslem – kolik jich cvičí, při hladu a osevu kolik je jich na poli.
 */
export function LaborTooltip({
  lord,
}: {
  lord: { training: number; field: number; household: number } | null | undefined;
}): ReactElement {
  const family = lord && lord.training + lord.field + lord.household > 0;
  return (
    <span className="flex flex-col gap-0.5">
      <span>Volná práce</span>
      {family && (
        <span data-testid="village-labor-lord" className="flex items-center gap-1 tabular-nums">
          <img src="/icons/resources/manor.png" alt="" width={16} height={16} />
          Vojvodova rodina:{' '}
          {[
            lord.training > 0 ? `${lord.training} cvičí` : null,
            lord.field > 0 ? `${lord.field} na poli` : null,
          ]
            .filter((t) => t !== null)
            .join(', ') || `${lord.household} vede domácnost`}
        </span>
      )}
    </span>
  );
}

/**
 * Popisek štěstí (happiness.md; christianity.md – Štěstí): pod názvem podíl křesťanů (kříž víry)
 * a nespokojenost pohanů se zničenými posvátnými místy (háj) – každý řádek jen, když je nad nulou.
 */
export function HappinessTooltip({
  happiness,
}: {
  happiness: Pick<VillageView['happiness'], 'christianShare' | 'desecration'>;
}): ReactElement {
  const christians = happiness.christianShare ?? 0;
  const desecration = Math.round(happiness.desecration ?? 0);
  return (
    <span className="flex flex-col gap-0.5" data-testid="happiness-tooltip">
      <span>Štěstí</span>
      {christians > 0 && (
        <span data-testid="happiness-christians" className="flex items-center gap-1 tabular-nums">
          <FaithCross size={16} className="h-4 w-4" />
          Křesťané {formatPercent(christians)}
        </span>
      )}
      {desecration > 0 && (
        <span data-testid="happiness-desecration" className="flex items-center gap-1 tabular-nums">
          <img src="/icons/build/haj.png" alt="" width={16} height={16} className="h-4 w-4" />
          Pohané – zničená posvátná místa −{desecration}
        </span>
      )}
    </span>
  );
}

/** Složka rozpisu štěstí, jen pro koho platí – pohané (posvátná místa), křesťané (kostel). */
const HAPPINESS_SOURCES: readonly {
  key: Exclude<keyof HappinessParts, 'clamp'>;
  icon: string;
  name: string;
  group?: 'pagans' | 'christians';
}[] = [
  { key: 'base', icon: 'resources/happiness', name: 'Základ' },
  { key: 'stores', icon: 'resources/food', name: 'Zásoby obilí a luštěnin na víc než rok' },
  { key: 'fruit', icon: 'resources/apples', name: 'Ovoce' },
  { key: 'meat', icon: 'resources/meat', name: 'Maso' },
  { key: 'honey', icon: 'resources/honey', name: 'Med' },
  { key: 'wine', icon: 'resources/wine', name: 'Víno' },
  { key: 'sacred', icon: 'build/haj', name: 'Posvátná místa', group: 'pagans' },
  { key: 'church', icon: 'build/kostel-rotunda', name: 'Kostel s knězem', group: 'christians' },
  // nasycení se stravou (energie × pestrost) – „Strava“, ne „Hlad“: ves sytá jednotvárnou stravou
  // by jinak „hladověla“ při zásobách na roky (Martin 8. 12. 2026: „Napiš tam jen strava“)
  { key: 'hunger', icon: 'house/hunger', name: 'Strava' },
  // ikony přeplněnosti a znesvěcení zatím nejbližší existující; úmrtí a dřina mají vlastní
  // (Martin 7. 12. 2026)
  { key: 'deaths', icon: 'resources/death', name: 'Úmrtí za poslední rok' },
  { key: 'crowding', icon: 'resources/family', name: 'Přeplněná obydlí' },
  { key: 'toil', icon: 'resources/toil', name: 'Dřina – ves nestíhá polní práce' },
  { key: 'wool', icon: 'resources/sheep', name: 'Chybí vlna na oděv' },
  { key: 'linen', icon: 'resources/flax', name: 'Chybí len na oděv' },
  {
    key: 'desecration',
    icon: 'resources/demolish',
    name: 'Zničená posvátná místa',
    group: 'pagans',
  },
];

/** Řádek rozpisu štěstí – ikona (cesta pod `/icons/` bez přípony), popisek a body se znaménkem. */
export interface HappinessRow {
  key: Exclude<keyof HappinessParts, 'clamp'>;
  icon: string;
  name: string;
  amount: number;
}

/** Celá čísla se stejným součtem (zaokrouhleným) – největší zbytky dostanou bod navíc. */
function roundKeepingSum(exact: readonly number[]): number[] {
  const points = exact.map((value) => Math.floor(value));
  const total = Math.round(exact.reduce((sum, value) => sum + value, 0));
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .filter(({ remainder }) => remainder > 0)
    .sort((a, b) => b.remainder - a.remainder);
  let left = total - points.reduce((sum, value) => sum + value, 0);
  for (let i = 0; left > 0 && i < byRemainder.length; i++, left--) {
    const index = byRemainder[i]!.index;
    points[index] = (points[index] ?? 0) + 1;
  }
  return points;
}

/**
 * Rozpis cíle štěstí (Martin 7. 12. 2026; happiness.md – Co hráč vidí): základ, co přidává a co
 * ubírá – body se znaménkem z `VillageHappiness.parts` (`happinessParts` jádra; posvátná místa
 * a znesvěcení × podíl pohanů, kostel × podíl křesťanů), zaokrouhlené největšími zbytky, aby součet
 * řádků byl cíl před ořezem; řádek, který po zaokrouhlení nedá ani bod, se nevypíše. Ve vsi
 * s křesťany popisek řádku pohanů a křesťanů řekne, jaký díl lidí se ho týká. Chybí-li vosk na
 * svíčky (`candlesMissing` – `VillageView.candles.missing`), řádek kostela zůstane i s nulou
 * a popiskem „bez svíček neslouží“ (hides-honey.md – Spotřeba vosku).
 */
export function happinessRows(
  happiness: Pick<VillageView['happiness'], 'parts' | 'christianShare'>,
  candlesMissing = false,
): HappinessRow[] {
  const christians = happiness.christianShare ?? 0;
  const groupName = (group: 'pagans' | 'christians' | undefined): string => {
    if (group === undefined || christians <= 0) return '';
    return group === 'pagans'
      ? ` – pohané (${formatPercent(1 - christians)} lidí)`
      : ` – křesťané (${formatPercent(christians)} lidí)`;
  };
  const points = roundKeepingSum(HAPPINESS_SOURCES.map(({ key }) => happiness.parts[key]));
  const unlit = candlesMissing && christians > 0;
  return HAPPINESS_SOURCES.map(({ key, icon, name, group }, index) => ({
    key,
    icon,
    name:
      unlit && key === 'church' ? `${name} – bez svíček neslouží` : `${name}${groupName(group)}`,
    amount: points[index] ?? 0,
  })).filter((row) => row.amount !== 0 || (unlit && row.key === 'church'));
}

/** Body řádku rozpisu štěstí – základ bez znaménka, ostatní s „+“ / „−“. */
function formatHappinessRow(row: HappinessRow): string {
  if (row.key === 'base' || row.amount === 0) return formatInteger(row.amount);
  return row.amount > 0 ? `+${row.amount}` : `−${-row.amount}`;
}

/** Řádek panýlku štěstí – ikona a číslo, slovo jen v popisku vlevo (jako v 0 A.D.). */
function HappinessLine({
  icon,
  name,
  testId,
  className = '',
  children,
}: {
  icon: string | null;
  name: string;
  testId: string;
  className?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <Tooltip content={name} placement="left" block>
      <span className="flex w-full items-center gap-2 px-1">
        {icon === null ? (
          <span className="h-[22px] w-[22px] shrink-0" />
        ) : (
          <img
            src={`/icons/${icon}.png`}
            alt=""
            width={22}
            height={22}
            className="h-[22px] w-[22px] shrink-0"
          />
        )}
        <span
          data-testid={testId}
          className={`ml-auto min-w-10 pl-3 text-right font-semibold tabular-nums ${className}`}
        >
          {children}
        </span>
      </span>
    </Tooltip>
  );
}

/**
 * Štěstí v liště s rozpisem (Martin 7. 12. 2026: „Když v panelu rozkliknu ikonku štěstí, chtěl bych
 * vidět panýlek, ve kterém bude nějaký přehled co štěstí přidává a co ubírá“): číslo vedle ikony,
 * popisek `HappinessTooltip`; klik otevře řádky `happinessRows`, pod nimi cíl (ořez na 0–100 jen
 * v popisku, když se uplatní) a dnešní štěstí se šipkou, kam se k cíli posouvá.
 */
export function HappinessBreakdown({
  happiness,
  candlesMissing = false,
}: {
  happiness: VillageView['happiness'];
  /** Kostelům chybí vosk na svíčky (`VillageView.candles.missing`) – řádek kostela to řekne. */
  candlesMissing?: boolean;
}): ReactElement {
  const value = Math.round(happiness.value);
  const target = Math.round(happiness.target);
  const trend = target > value ? 'up' : target < value ? 'down' : 'steady';
  const clamp = happiness.parts.clamp;
  const targetName = `Cíl – k němu se štěstí pomalu posouvá${
    clamp < 0 ? '; víc než 100 nejde' : clamp > 0 ? '; méně než 0 nejde' : ''
  }`;
  const todayName = {
    up: 'Štěstí dnes – roste k cíli',
    down: 'Štěstí dnes – klesá k cíli',
    steady: 'Štěstí dnes – drží se cíle',
  }[trend];
  return (
    <StockBreakdown
      icon="happiness"
      name="Štěstí"
      tooltip={<HappinessTooltip happiness={happiness} />}
      total={value}
      testId="village-happiness"
      panel={
        <>
          {happinessRows(happiness, candlesMissing).map((row) => (
            <HappinessLine
              key={row.key}
              icon={row.icon}
              name={row.name}
              testId={`village-happiness-${row.key}`}
              className={
                row.key === 'base' || row.amount === 0
                  ? ''
                  : row.amount > 0
                    ? 'text-[#a9d48c]'
                    : 'text-[#e8907a]'
              }
            >
              {formatHappinessRow(row)}
            </HappinessLine>
          ))}
          <span className="mx-1 my-0.5 border-t border-white/15" />
          <HappinessLine icon={null} name={targetName} testId="village-happiness-target">
            = {target}
          </HappinessLine>
          <HappinessLine icon="resources/date" name={todayName} testId="village-happiness-today">
            {value}
            {trend === 'up' && <span className="text-[#a9d48c]"> ▲</span>}
            {trend === 'down' && <span className="text-[#e8907a]"> ▼</span>}
          </HappinessLine>
        </>
      }
    />
  );
}

/**
 * Víno v horní liště – když je v zásobě nebo ves pěstuje révu či má kostel s knězem, který na
 * přijímání víno potřebuje (wine.md – Co hráč vidí); ves bez vína a bez vinice ikonu nemá.
 */
export function showsWine(view: Pick<VillageView, 'wineL' | 'wine' | 'vineyards'>): boolean {
  return view.wineL >= 1 || view.vineyards.length > 0 || view.wine?.communionMissing === true;
}

/**
 * Popisek vína (wine.md – Co hráč vidí): zásoba v litrech a pod ní jen ikony s čísly – kolik lidé
 * příští den vypijí (sud) a kolik jde na přijímání (kříž víry; při chybějícím víně červeně).
 */
export function WineTooltip({ view }: { view: Pick<VillageView, 'wineL' | 'wine'> }): ReactElement {
  const wine = view.wine;
  const drunk = Math.round(wine?.drunkL ?? 0);
  const communion = Math.round(wine?.communionL ?? 0);
  const missing = wine?.communionMissing === true;
  return (
    <span className="flex flex-col gap-0.5" data-testid="wine-tooltip">
      <span>Víno (l)</span>
      {drunk > 0 && (
        <span data-testid="wine-drunk" className="flex items-center gap-1 tabular-nums">
          <img src="/icons/resources/wine.png" alt="Pití" width={16} height={16} />
          {formatInteger(drunk)} l/den
        </span>
      )}
      {(communion > 0 || missing) && (
        <span
          data-testid="wine-communion"
          className={`flex items-center gap-1 tabular-nums ${missing ? 'text-red-400' : ''}`}
        >
          <FaithCross size={16} className="h-4 w-4" />
          {missing ? 'Víno na přijímání chybí' : `${formatInteger(communion)} l/den`}
        </span>
      )}
    </span>
  );
}

/** Seno v horní liště – když ves má hotovou ohradu nebo seno v zásobě (oxen.md). */
export function showsHay(view: Pick<VillageView, 'hayKg' | 'pens'>): boolean {
  return Math.round(view.hayKg) > 0 || view.pens.some((pen) => pen.built);
}

/**
 * Zásoba výrobků řemeslníků v liště – jen hřivny v kg (crafts.md; Martin 20. 10. 2026: „V liště
 * jenom hřivny“). Uhlí ukazuje panel uhlíře, vozy ohrada s voly a tesař, nástroje panel kovárny;
 * keramiku a dřevěné nářadí si řeší každá domácnost sama a nikde se neukazují (Martin
 * 24. 10. 2026).
 */
function CraftStocks({ crafts }: { crafts: VillageView['crafts'] }): ReactElement {
  return (
    <Resource icon="iron-bars" name="Hřivny (kg)" testId="village-iron-bars">
      {formatInteger(crafts.stocks.ironBarsKg ?? 0)}
    </Resource>
  );
}

function HotkeyTip({ name, hotkey }: { name: string; hotkey: string }): ReactElement {
  return (
    <span className="whitespace-nowrap">
      {name} <span className="text-[#bfa77a]">[{hotkey}]</span>
    </span>
  );
}

function IconButton({
  label,
  tooltip,
  pressed,
  expanded,
  keyshortcuts,
  disabled,
  busy,
  testId,
  onClick,
  children,
}: {
  label: string;
  tooltip: ReactNode;
  pressed?: boolean;
  /** Tlačítko otevírá panel (nabídka) – je otevřený? */
  expanded?: boolean;
  keyshortcuts?: string;
  disabled?: boolean;
  /** Akce tlačítka právě běží (čeká se na server). */
  busy?: boolean;
  testId?: string;
  onClick: () => void;
  children: ReactNode;
}): ReactElement {
  return (
    // otevřená nabídka leží pod tlačítkem – popisek (zůstává i po kliknutí, dokud má tlačítko
    // fokus) by ji zakryl
    <Tooltip content={tooltip} placement="below-left" off={expanded === true}>
      <button
        type="button"
        data-hud-block
        data-testid={testId}
        aria-label={label}
        aria-pressed={pressed}
        aria-haspopup={expanded === undefined ? undefined : 'dialog'}
        aria-expanded={expanded}
        aria-keyshortcuts={keyshortcuts}
        aria-busy={busy}
        disabled={disabled}
        onClick={onClick}
        className="flex h-8 w-8 items-center justify-center rounded text-[#d8c39a] hover:bg-white/5 hover:text-[#ffe9b8] focus-visible:outline-2 focus-visible:outline-[#f3cf86] disabled:cursor-wait disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-[#d8c39a] aria-busy:animate-pulse aria-expanded:bg-white/10 aria-expanded:text-[#ffe9b8]"
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** Přeskoky času v liště: popisek a ikona (▶ měsíc, ⏩ rok, ⏭ 10 let). */
const TIME_SKIP_BUTTONS: readonly { skip: TimeSkip; label: string; icon: string }[] = [
  { skip: 'month', label: '+1 měsíc', icon: 'M8 5.5v13l10-6.5z' },
  { skip: 'year', label: '+1 rok', icon: 'M3.5 6v12l8.5-6zM12 6v12l8.5-6z' },
  { skip: 'decade', label: '+10 let', icon: 'M2.5 6v12l7.5-6zM10 6v12l7.5-6zM18.5 6h2.5v12h-2.5z' },
];

/** Kolik procent přepočtu je hotovo – dolů na celá, 100 % až po posledním dni. */
function skipPercent(progress: ComputeProgress | null): number {
  if (progress === null || progress.totalDays <= 0) return 0;
  return Math.floor((progress.doneDays / progress.totalDays) * 100);
}

/**
 * Vývojový režim: tři šipky vedle data – ▶ přeskočí měsíc (30 herních dní), ⏩ rok, ⏭ 10 let.
 * Dokud server přeskočení nedokončí (`pending`), všechna tlačítka čekají a pod nimi běží tenký
 * ukazatel přepočtu (průběh se čte z `/api/dev/skip-progress`); popisek průběhu nemá – Martin 5. 12. 2026:
 * „jen zruš ten popisek o těch dnech, je matoucí. Necháme jenom progressbar“.
 */
export function DevTimeButtons({
  pending,
  onSkip,
}: {
  /** Přeskočení, na které se čeká, nebo null. */
  pending: TimeSkip | null;
  onSkip: (skip: TimeSkip) => void;
}): ReactElement {
  const progress = useSkipProgress(pending !== null);
  const percent = skipPercent(progress);
  return (
    <span data-testid="dev-time" className="relative flex items-center">
      {TIME_SKIP_BUTTONS.map(({ skip, label, icon }) => (
        <IconButton
          key={skip}
          label={label}
          tooltip={<span className="whitespace-nowrap">{label}</span>}
          testId={`dev-skip-${skip}`}
          disabled={pending !== null}
          busy={pending === skip}
          onClick={() => onSkip(skip)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
            <path d={icon} />
          </svg>
        </IconButton>
      ))}
      {pending !== null && (
        <span
          role="progressbar"
          aria-label="Přepočet"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          data-testid="dev-skip-progress"
          className="pointer-events-none absolute inset-x-1 bottom-0 h-[3px] overflow-hidden rounded-full bg-black/45"
        >
          <span
            className="block h-full bg-[#f3cf86] transition-[width] duration-300 ease-linear"
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
    </span>
  );
}

/** Ciferník na 24 hodin s jednou ručičkou – poledne nahoře, jedna otáčka za herní den. */
export function DayDial({ hour }: { hour: number }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 26 26"
      width={26}
      height={26}
      className="h-[26px] w-[26px]"
      data-testid="day-dial"
      data-hour={hour.toFixed(2)}
    >
      <circle cx="13" cy="13" r="11" fill="#2b2219" stroke="#d8c39a" strokeWidth="1.5" />
      {[0, 6, 12, 18].map((tick) => (
        <line
          key={tick}
          x1="13"
          y1="3.2"
          x2="13"
          y2={tick % 12 === 0 ? '6.2' : '5'}
          stroke="#d8c39a"
          strokeWidth="1.2"
          transform={`rotate(${tick * 15} 13 13)`}
        />
      ))}
      <line
        data-testid="day-dial-hand"
        x1="13"
        y1="13"
        x2="13"
        y2="5.5"
        stroke="#f3cf86"
        strokeWidth="2"
        strokeLinecap="round"
        transform={`rotate(${clockHandAngle(hour)} 13 13)`}
      />
      <circle cx="13" cy="13" r="1.6" fill="#f3cf86" />
    </svg>
  );
}

/** Hodina dne světa, obnovovaná nejvýš jednou za sekundu; null mimo běžící svět. */
function useDayHour(world: WorldClock | undefined): number | null {
  const [hour, setHour] = useState<number | null>(null);
  const { startMs, endMs } = world ?? { startMs: 0, endMs: 0 };
  useEffect(() => {
    if (!world) return;
    const clock = { startMs, endMs };
    const update = (): void => setHour(dayHourAt(Date.now(), clock));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startMs, endMs, world === undefined]);
  return world ? hour : null;
}

/**
 * Datum v liště. Ve vývojovém režimu (`devTime`) je klikací: klik otevře u data malý panel
 * s tlačítky zrychlení času, další klik, Esc nebo stisk mimo ho zavře. Mimo vývojový režim je
 * datum jen údaj – zrychlení se neukáže a klik nic neotevře.
 */
export function DateWithDevTime({
  date,
  devTime,
  world,
}: {
  date: string;
  /** Hodiny světa – ciferník denní doby u data; bez nich ikona data. */
  world?: WorldClock;
  devTime: { pending: TimeSkip | null; onSkip: (skip: TimeSkip) => void } | null;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const shown = open && devTime !== null;
  useDismiss(shown, ref, () => setOpen(false));
  useEffect(() => {
    if (!shown) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shown]);
  const hour = useDayHour(world);
  const dateResource = (
    <Resource
      icon="date"
      iconNode={hour !== null ? <DayDial hour={hour} /> : undefined}
      name="Herní datum"
      // datum bez bublinové nápovědy – Martin 5. 12. 2026 (překrývala panel zrychlení času)
      tooltipOff
      testId="game-date"
    >
      <span className="font-serif font-normal">{date}</span>
    </Resource>
  );
  if (devTime === null) return dateResource;
  return (
    <span ref={ref} className="relative flex items-center">
      <button
        type="button"
        data-testid="game-date-toggle"
        aria-label="Zrychlení času"
        aria-expanded={shown}
        onClick={() => setOpen((value) => !value)}
        className="cursor-pointer rounded hover:bg-white/5 aria-expanded:bg-white/10"
      >
        {dateResource}
      </button>
      {shown && (
        <span
          data-hud-block
          data-testid="dev-time-panel"
          className="hud-panel absolute top-full right-0 z-30 mt-1 flex items-center p-1"
        >
          <DevTimeButtons pending={devTime.pending} onSkip={devTime.onSkip} />
        </span>
      )}
    </span>
  );
}

/**
 * Horní lišta jako v 0 A.D.: jméno vsi (přepínač vsí hráče – migration.md; dvojklik nebo tužka =
 * přejmenovat), ikony s čísly – lidé, obilí, mince, ovoce
 * (když nějaké je, nebo ves má sad – diet.md), seno (když ves má ohradu nebo seno – oxen.md),
 * pole, klády na hromadě, uhlí, nástroje a keramika (jen ves s řemesly – crafts.md), volná práce,
 * nasycení (barva ikony podle energie, v popisku energie, bílkoviny a podíly stravy),
 * štěstí (happiness.md), herní datum (ve vývojovém režimu se šipkami přeskočení času) – a vpravo
 * zvuk a nabídka hry (F10: Začít znovu, Odhlásit).
 */
export function TopBar({
  view,
  world,
  initialNowMs,
  menuOpen,
  onToggleMenu,
  onRename,
  onSelectVillage,
  onSetSteward,
  devTime,
  house = null,
  war = null,
  lordAway = null,
  chronicle = null,
  worldText = null,
  notices = null,
}: {
  view: VillageView | null;
  /** Hodiny světa hráče – ve vývojovém režimu posunuté o jeho posun času. */
  world: WorldClock;
  /** Čas serveru při renderu – první render v prohlížeči tak sedí s HTML ze serveru. */
  initialNowMs: number;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onRename: (name: string) => Promise<string | null>;
  /** Přepne na jinou ves hráče (přepínač vsí). */
  onSelectVillage?: (village: VillageListItem) => void;
  /** Zapne / vypne správce vsi (přepínač v seznamu vsí). */
  onSetSteward?: (villageId: string, on: boolean) => Promise<unknown>;
  /** Vývojový režim – po kliku na datum panel s tlačítky přeskoku času; bez něj null. */
  devTime: { pending: TimeSkip | null; onSkip: (skip: TimeSkip) => void } | null;
  /** Prapor panelu „Rod a vazalové“: počet vazalů, čekající věci (pečeť) a otevření panelu. */
  house?: { vassals: number; waiting: number; open: boolean; onToggle: () => void } | null;
  /** Zkřížené oštěpy (počet válek). */
  war?: {
    wars: number;
    open: boolean;
    onToggle: () => void;
  } | null;
  /** Kniha panelu Kronika (absence.md – Návrat): otevření panelu; bez vsi null. */
  /** Vojvoda na výjezdu (lord-control.md): portrét s podkovou v liště; klik ho vybere. */
  lordAway?: { name: string | null; selected: boolean; onSelect: () => void } | null;
  chronicle?: { open: boolean; onToggle: () => void } | null;
  /** Svitek panelu Svět (world-description.md): vedle Kroniky; `blocked` = důvod, proč je zašedlý (odříznutá krajina). Bez vsi a u cizí vsi null. */
  worldText?: { open: boolean; onToggle: () => void; blocked: string | null } | null;
  /** Zvonek panelu Upozornění: počet nových (mezi nejnovějšími načtenými) a otevření panelu. */
  notices?: { unread: number; open: boolean; onToggle: () => void } | null;
}): ReactElement {
  const [nowMs, setNowMs] = useState(initialNowMs);
  // Datum se obnoví na začátku dalšího herního dne (ostrý svět ≈ 86 s), ne každou sekundu –
  // lišta se jinak zbytečně překresluje. Po změně hodin (přeskočení času) hned.
  const { startMs, endMs } = world;
  useEffect(() => {
    const clock = { startMs, endMs };
    let timer = setTimeout(function tick(): void {
      const now = Date.now();
      setNowMs(now);
      const delay = dateRefreshDelay(now, clock);
      if (delay !== null) timer = setTimeout(tick, delay);
    }, 0);
    return () => clearTimeout(timer);
  }, [startMs, endMs]);

  const satiation = view ? satiationState(view) : 'fed';

  return (
    <header
      data-testid="top-bar"
      className="hud-panel fixed inset-x-0 top-0 z-20 flex h-11 items-center gap-1 rounded-none border-x-0 border-t-0 px-2"
    >
      {view && (
        <VillageSwitcher
          name={view.name}
          currentId={view.id}
          villages={view.villages}
          onSelect={(village) => onSelectVillage?.(village)}
          onRename={onRename}
          steward={view.steward.on}
          onSetSteward={onSetSteward}
        />
      )}
      {view && (
        <div className="ml-2 flex items-center gap-1 border-l border-[#5c4526] pl-2">
          <Resource icon="people" name={<PeopleTooltip view={view} />} testId="village-people">
            <PeopleCount view={view} />
          </Resource>
          <StockBreakdown
            icon="food"
            name="Obilí bez osiva, luštěniny a jablka (kg)"
            total={grainStockTotal(view)}
            rows={grainStockRows(view)}
            testId="village-stores"
            footer={
              view.foodLastsDays !== undefined && (
                <FoodLastsRow dayIndex={view.dayIndex} days={view.foodLastsDays} />
              )
            }
          />
          {view.threshing?.sheavesKg !== undefined && (
            <Resource icon="sheaves" name={sheavesName()} testId="village-sheaves">
              {formatInteger(view.threshing.sheavesKg)}
            </Resource>
          )}
          <StockBreakdown
            icon="cow"
            name="Dobytek"
            total={livestockTotal(view)}
            rows={livestockRows(view)}
            testId="village-livestock"
          />
          <Resource icon="coin" name="Mince" testId="village-coins">
            {formatInteger(view.coins)}
          </Resource>
          {showsWine(view) && (
            <Resource icon="wine" name={<WineTooltip view={view} />} testId="village-wine">
              <span className={view.wine?.communionMissing ? 'text-red-400' : undefined}>
                {formatInteger(view.wineL)}
              </span>
            </Resource>
          )}
          {showsHay(view) && (
            <Resource icon="hay" name="Seno" testId="village-hay">
              {formatInteger(view.hayKg)}
            </Resource>
          )}
          <Resource icon="wood" name="Klády na hromadách" testId="village-wood">
            {formatInteger(view.woodLogs)}
          </Resource>
          {view.stoneSupply && (view.stoneSupply.m3 >= 0.5 || view.stoneSupply.quarry) && (
            <Resource icon="stone" name="Kámen na hromadách (m³)" testId="village-stone">
              {formatInteger(view.stoneSupply.m3)}
            </Resource>
          )}
          {view.crafts.present && <CraftStocks crafts={view.crafts} />}
          <Resource icon="labor" name={<LaborTooltip lord={view.lord} />} testId="village-labor">
            {formatDecimal(Math.max(0, view.commonLaborPerDay), 1)}
          </Resource>
          <span data-testid="village-satiation" data-state={satiation} className="contents">
            <SatiationBreakdown view={view} filter={SATIATION_GLOW[satiation]} />
          </span>
          <HappinessBreakdown
            happiness={view.happiness}
            candlesMissing={view.candles?.missing === true}
          />
        </div>
      )}
      <div className="ml-auto flex items-center gap-1">
        {lordAway && <LordAwayBadge {...lordAway} />}
        <DateWithDevTime
          date={formatWorldState(getWorldState(nowMs, world), world)}
          devTime={devTime}
          world={world}
        />
        <span className="mx-1 h-6 border-l border-[#5c4526]" aria-hidden />
        {chronicle && (
          <IconButton
            label="Kronika"
            tooltip={<HotkeyTip name="Kronika" hotkey={PANEL_HOTKEYS.chronicle.label} />}
            keyshortcuts={PANEL_HOTKEYS.chronicle.label}
            testId="chronicle-toggle"
            expanded={chronicle.open}
            onClick={chronicle.onToggle}
          >
            <img
              src="/icons/resources/chronicle.png"
              alt=""
              width={22}
              height={22}
              className="h-[22px] w-[22px]"
            />
          </IconButton>
        )}
        {worldText && (
          <IconButton
            label="Svět"
            tooltip={worldText.blocked ?? 'Svět'}
            testId="world-toggle"
            expanded={worldText.open}
            disabled={worldText.blocked !== null}
            onClick={worldText.onToggle}
          >
            <img
              src="/icons/resources/world.png"
              alt=""
              width={22}
              height={22}
              className="h-[22px] w-[22px]"
            />
          </IconButton>
        )}
        {notices && (
          <IconButton
            label="Upozornění"
            tooltip={<HotkeyTip name="Upozornění" hotkey={PANEL_HOTKEYS.notices.label} />}
            keyshortcuts={PANEL_HOTKEYS.notices.label}
            testId="notices-toggle"
            expanded={notices.open}
            onClick={notices.onToggle}
          >
            <span className="relative flex h-6 items-center">
              <img
                src="/icons/resources/bell.png"
                alt=""
                width={22}
                height={22}
                className="h-[22px] w-[22px]"
              />
              {notices.unread > 0 && (
                <span
                  data-testid="notices-unread"
                  className="absolute -top-1.5 -right-2.5 min-w-[14px] rounded-full bg-[#f3cf86] px-1 text-center text-[10px] leading-[14px] font-bold text-[#2b2219] tabular-nums"
                >
                  {notices.unread}
                </span>
              )}
            </span>
          </IconButton>
        )}
        {house && (
          <IconButton
            label="Rod a vazalové"
            tooltip="Rod a vazalové"
            testId="house-toggle"
            expanded={house.open}
            onClick={house.onToggle}
          >
            <span className="relative flex h-6 items-center gap-0.5">
              <img
                src="/icons/house/banner.png"
                alt=""
                width={22}
                height={22}
                className="h-[22px] w-[22px]"
              />
              <span data-testid="house-vassal-count" className="text-xs font-semibold tabular-nums">
                {house.vassals}
              </span>
              {house.waiting > 0 && (
                <span
                  data-testid="house-waiting"
                  className="absolute -top-2 -right-3 flex items-center"
                >
                  <img src="/icons/house/seal.png" alt="" width={14} height={14} />
                  <span className="text-[10px] font-bold tabular-nums">{house.waiting}</span>
                </span>
              )}
            </span>
          </IconButton>
        )}
        {war && (
          <IconButton
            label="Válka"
            tooltip="Válka"
            testId="war-toggle"
            expanded={war.open}
            onClick={war.onToggle}
          >
            <span
              data-testid="war-count"
              data-wars={war.wars}
              className={`relative flex h-6 items-center gap-0.5 ${war.wars === 0 ? 'opacity-40' : ''}`}
            >
              <img
                src="/icons/house/spears.png"
                alt=""
                width={22}
                height={22}
                className="h-[22px] w-[22px]"
              />
              <span className="text-xs font-semibold tabular-nums">{war.wars}</span>
            </span>
          </IconButton>
        )}
        <IconButton
          label="Nabídka"
          tooltip={<HotkeyTip name="Nabídka" hotkey={MENU_HOTKEY} />}
          expanded={menuOpen}
          keyshortcuts={MENU_HOTKEY}
          onClick={onToggleMenu}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
          >
            <path d="M5 7h14M5 12h14M5 17h14" />
          </svg>
        </IconButton>
      </div>
    </header>
  );
}
