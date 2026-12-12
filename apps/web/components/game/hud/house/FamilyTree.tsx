'use client';

import type { ReactElement, ReactNode } from 'react';
import type { FamilyGuide, FamilyRowView, FamilyView, FamilyWifeView } from '@/lib/family-view';
import type { PersonPortraitIcon } from '@/lib/person-view';
import { Tooltip } from '../Tooltip';
import { Portrait } from './parts';

// Rodokmen v záložce Rod (family-tree.md – Rod – rodokmen, Rozhraní; plán 2026-12-12-family-tree –
// Rozhodnutí plánu 16): strom rodu po otcích, jehož osou je kmen – hlavy rodu s roky vlády. Žijící
// portrét podle věku a pohlaví a věk, manželky vedle muže, zemřelí zašedlí; hlavy, které strom
// nezná, v řadě nad stromem. Jako v 0 A.D. jen portréty a čísla, jména v popiscích. Klik nikam
// nepřepíná a ves se neukazuje (Martin 12. 12. 2026: „sídla můžeš vynechat“).

const ICON = '/icons/house';
const LINE = 'bg-[#7a5c32]';

/** Sloupec odsazení s čarou stromu přes celou výšku řádku. */
function Guide({ guide }: { guide: FamilyGuide }): ReactElement {
  return (
    <span data-guide={guide} aria-hidden className="relative w-5 shrink-0 self-stretch">
      {guide !== 'blank' && (
        <span
          className={`absolute top-0 left-1/2 w-px ${LINE} ${guide === 'last' ? 'h-1/2' : 'bottom-0'}`}
        />
      )}
      {guide !== 'blank' && guide !== 'pipe' && (
        <span className={`absolute top-1/2 right-0 left-1/2 h-px ${LINE}`} />
      )}
    </span>
  );
}

/** Portrét s věkem vpravo dole; zemřelý zašedlý a bez věku. Značky (stolec, praporec) v `children`. */
function Face({
  icon,
  age,
  size = 32,
  children,
}: {
  icon: PersonPortraitIcon;
  age: number | null;
  size?: number;
  children?: ReactNode;
}): ReactElement {
  return (
    <span className="relative inline-flex shrink-0">
      <span className={age === null ? 'inline-flex opacity-50 grayscale' : 'inline-flex'}>
        <Portrait icon={icon} size={size} />
      </span>
      {age !== null && (
        <span
          data-testid="family-age"
          className="absolute -right-1.5 -bottom-1 rounded-sm bg-[#15100b]/90 px-0.5 text-[11px] leading-tight font-bold tabular-nums"
        >
          {age}
        </span>
      )}
      {children}
    </span>
  );
}

/** Roky vlády jako čísla. */
function Reign({ years }: { years: string }): ReactElement {
  return (
    <span data-testid="family-reign" className="text-xs font-semibold tabular-nums opacity-90">
      {years}
    </span>
  );
}

/** Obsah s popiskem jménem; bez jména bez popisku (spojka, člověk bez jména). */
function Named({ label, children }: { label: string | null; children: ReactNode }): ReactElement {
  if (label === null) return <span className="inline-flex items-center gap-1.5">{children}</span>;
  return (
    <Tooltip content={label}>
      <span tabIndex={0} className="inline-flex items-center gap-1.5 rounded-sm">
        {children}
      </span>
    </Tooltip>
  );
}

function Wife({ wife }: { wife: FamilyWifeView }): ReactElement {
  const face = (
    <span
      data-testid="family-wife"
      aria-label={wife.label ?? undefined}
      tabIndex={wife.label === null ? undefined : 0}
      className="inline-flex"
    >
      <Face icon={wife.icon} age={wife.age} size={28} />
    </span>
  );
  return wife.label === null ? face : <Tooltip content={wife.label}>{face}</Tooltip>;
}

const TEST_IDS = {
  living: 'family-member',
  head: 'family-head',
  connector: 'family-connector',
} as const;

function TreeRow({ row }: { row: FamilyRowView }): ReactElement {
  const dead = row.person === null;
  return (
    <li
      data-testid={TEST_IDS[row.kind]}
      data-depth={row.depth}
      data-dead={dead || undefined}
      aria-label={row.label ?? undefined}
      className="flex min-h-9 items-stretch"
    >
      {row.guides.map((g, i) => (
        <Guide key={i} guide={g} />
      ))}
      <div className="flex items-center gap-2 py-0.5">
        <Named label={row.label}>
          <Face icon={row.person?.icon ?? 'man'} age={row.person?.age ?? null}>
            {row.senior && (
              <img
                src={`${ICON}/throne.png`}
                alt=""
                data-testid="family-senior-mark"
                width={16}
                height={16}
                className="absolute -top-1.5 -right-1.5 h-4 w-4"
              />
            )}
            {row.lord && (
              <img
                src={`${ICON}/banner.png`}
                alt=""
                data-testid="family-lord-mark"
                width={16}
                height={16}
                className="absolute -bottom-1.5 -left-1.5 h-4 w-4"
              />
            )}
          </Face>
          {row.reign !== null && <Reign years={row.reign} />}
        </Named>
        {row.wives.length > 0 && (
          <span className="flex items-center gap-1.5 pl-1">
            {row.wives.map((w, i) => (
              <Wife key={i} wife={w} />
            ))}
          </span>
        )}
      </div>
    </li>
  );
}

/** Rodokmen; `view` null – načítá se. */
export function FamilyTree({ view }: { view: FamilyView | null }): ReactElement {
  if (!view) {
    return (
      <div data-testid="family-tree" aria-busy className="py-2 text-sm opacity-70">
        …
      </div>
    );
  }
  return (
    <div data-testid="family-tree" className="flex min-w-0 flex-col">
      {view.unknownHeads.length > 0 && (
        <div className="mb-1 flex flex-wrap items-center gap-2">
          {view.unknownHeads.map((h, i) => (
            <Tooltip key={i} content={h.label}>
              <span
                tabIndex={0}
                aria-label={h.label}
                data-testid="family-unknown-head"
                className="inline-flex items-center gap-1 rounded-sm"
              >
                <Face icon="man" age={null} size={24} />
                <Reign years={h.reign} />
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      <ul>
        {view.rows.map((row, i) => (
          <TreeRow key={i} row={row} />
        ))}
      </ul>
    </div>
  );
}
