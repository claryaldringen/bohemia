'use client';

import { useRouter } from 'next/navigation';
import type { ChangeEvent, ReactElement } from 'react';
import Link from 'next/link';

/** Jedna volba selectu – hodnota je část adresy (`premium`, `skeleton`, `assets`). */
export interface ControlOption {
  value: string;
  label: string;
}

interface Props {
  seed: number;
  /** Adresa se seedem o jedna zpět / dopředu a náhodným seedem (náhodu losuje server). */
  prevHref: string;
  nextHref: string;
  randomHref: string;
  premium: string;
  skeleton: string;
  /** Assety průměrné mapy čárkami (`?assets=`); prázdné = žádný. */
  asset: string;
  premiumOptions: readonly ControlOption[];
  skeletonOptions: readonly ControlOption[];
  assetOptions: readonly ControlOption[];
  promontorySeeds: readonly number[];
  /** Adresa po výběru `seed` ostrožny (bez prémie). */
  promontoryHrefs: Readonly<Record<number, string>>;
  /** Adresy pro změnu jednoho selectu: klíč `premium|skeleton|asset`, pak hodnota. */
  hrefs: Readonly<Record<SelectKind, Readonly<Record<string, string>>>>;
}

type SelectKind = 'premium' | 'skeleton' | 'asset';

const selectClass =
  'rounded border border-stone-400 bg-white px-1 py-0.5 dark:border-stone-600 dark:bg-stone-900';
const linkClass = 'underline hover:text-stone-900 dark:hover:text-stone-100';

/**
 * Výběr krajiny ve vývojovém panelu `/dev/landscape`: seed s ← / → / náhodnou, typ krajiny,
 * kostra světa, asset na průměrné mapě a seedy ostrožny. Každá změna selectu přejde na novou
 * adresu (stejné parametry `seed`, `premium`, `skeleton`, `assets`), adresy skládá server.
 */
export function LandscapeControls(props: Props): ReactElement {
  const router = useRouter();
  const go =
    (kind: SelectKind) =>
    (event: ChangeEvent<HTMLSelectElement>): void => {
      const href = props.hrefs[kind][event.target.value];
      if (href) router.push(href);
    };
  return (
    <section className="rounded border border-stone-400/60 px-1.5 py-1" data-testid="dev-landscape">
      <h2 className="font-semibold text-stone-900 dark:text-stone-100">
        Krajina · seed {props.seed}
      </h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={props.prevHref} className={linkClass}>
          ← předchozí
        </Link>
        <Link href={props.nextHref} className={linkClass}>
          další →
        </Link>
        <Link href={props.randomHref} className={linkClass}>
          náhodná
        </Link>
      </div>
      <div className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
        <label htmlFor="dev-select-premium">Typ krajiny</label>
        <select
          id="dev-select-premium"
          className={selectClass}
          data-testid="dev-premium-types"
          value={props.premium}
          onChange={go('premium')}
        >
          {props.premiumOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label htmlFor="dev-select-skeleton">Kostra</label>
        <select
          id="dev-select-skeleton"
          className={selectClass}
          data-testid="dev-skeleton-slices"
          value={props.skeleton}
          onChange={go('skeleton')}
        >
          {props.skeletonOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label htmlFor="dev-select-asset">Asset</label>
        <select
          id="dev-select-asset"
          className={selectClass}
          data-testid="dev-premium-assets"
          value={props.asset}
          onChange={go('asset')}
        >
          {props.assetOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label htmlFor="dev-select-promontory">Ostrožna</label>
        <select
          id="dev-select-promontory"
          className={selectClass}
          value=""
          onChange={(event) => {
            const href = props.promontoryHrefs[Number(event.target.value)];
            if (href) router.push(href);
          }}
        >
          <option value="">seed s ostrožnou…</option>
          {props.promontorySeeds.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
