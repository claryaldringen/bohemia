import {
  dateOfDayIndex,
  type DescriptionHeading,
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  type CellGist,
  type WorldClock,
  type WorldDescription,
} from '@bohemia/game';

// Věty popisu světa (world-description.md – Rozhodnutí plánu 7–11): ze struktury po úsecích
// (`describeWorld`) skládá přirozenou češtinu, jak by to vyprávěl kupec nebo vlastní lidé –
// dny cesty slovy do deseti, ves a její pán, brod, rozcestí, průsmyk, zastaralá zpráva s rokem,
// zpráva kupců s „Kupci vyprávějí, že …“. Čistá funkce, žádné I/O.

/** Ves v odříznuté krajině nemá políčko světa, ze kterého by se dalo popisovat okolí. */
export const WORLD_ISOLATED = 'Kolem je jen odříznutá krajina.';

export interface WorldTextSection {
  readonly heading: string; // „Na sever:“, „Proti proudu řeky:“, „Po proudu řeky:“
  readonly text: string;
}

const SIDE_HEADING = {
  N: 'Na sever:',
  E: 'Na východ:',
  S: 'Na jih:',
  W: 'Na západ:',
} as const;

const DAY_WORDS = ['', 'Den', 'Dva dny', 'Tři dny', 'Čtyři dny', 'Pět dní', 'Šest dní'] as const;
const DAY_WORDS_MORE = ['Sedm dní', 'Osm dní', 'Devět dní', 'Deset dní'] as const;

/** „Den cesty odtud“, „Dva dny cesty odtud“ … slovy do deseti, dál číslem („14 dní cesty odtud“). */
function dayPhrase(days: number): string {
  if (days >= 1 && days <= 6) return `${DAY_WORDS[days]} cesty odtud`;
  if (days >= 7 && days <= 10) return `${DAY_WORDS_MORE[days - 7]} cesty odtud`;
  return `${days} dní cesty odtud`;
}

const GIST_FOREST: Readonly<Record<CellGist['forest'], string>> = {
  dense: 'lesy',
  groves: 'háje',
  open: 'louky',
};
const GIST_RELIEF: Readonly<Record<CellGist['relief'], string>> = {
  flat: 'roviny',
  hills: 'kopce',
  mountains: 'hory',
};

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Jak věta o místě navazuje na předchozí místo téže cesty. */
type Lead = 'full' | 'behind' | 'there';

function leadOf(item: DescriptionItem, prev: DescriptionItem | undefined): Lead {
  if (prev === undefined) return 'full';
  if (prev.place.kind === 'village') return 'behind';
  return prev.days === item.days ? 'there' : 'full';
}

function villageSentence(item: DescriptionItem, prev: DescriptionItem | undefined): string {
  const place = item.place;
  if (place.kind !== 'village') return '';
  const name = `${place.village.asleep ? 'opuštěná ves' : 'ves'} ${place.village.name}`;
  const lord =
    place.village.asleep || place.lordName === null ? '' : `, vládne jí ${place.lordName}`;
  if (prev !== undefined && prev.place.kind === 'village' && prev.days === item.days) {
    return `Stejně daleko je i ${name}${lord}`;
  }
  const way = item.via === 'trail' ? ' po stezce' : '';
  const verb = item.days === 1 ? 'leží' : 'je';
  return `${dayPhrase(item.days)}${way} ${verb} ${name}${lord}`;
}

/** Věta o místě bez vsi (brod, soutok, rozcestí, průsmyk, hranice, ráz) – bez konce věty. */
function placeSentence(item: DescriptionItem, prev: DescriptionItem | undefined): string {
  const lead = leadOf(item, prev);
  const trail = item.via === 'trail';
  const days = dayPhrase(item.days);
  const lead2 = lead === 'behind' ? 'Za ní' : 'Tam';
  switch (item.place.kind) {
    case 'ford':
      if (lead !== 'full') return `${lead2} ${trail ? 'stezka přechází řeku brodem' : 'je brod'}`;
      return trail ? `${days} po stezce je brod, kde stezka přechází řeku` : `${days} je brod`;
    case 'confluence':
      return lead !== 'full'
        ? `${lead2} se do řeky vlévá jiná řeka`
        : `${days} se do řeky vlévá jiná řeka`;
    case 'junction':
      return lead !== 'full' ? `${lead2} se stezka dělí` : `${days} se stezka dělí`;
    case 'gate':
      return lead !== 'full'
        ? `${lead2 === 'Tam' ? 'Stezka' : 'Za ní stezka'} vede k průsmyku na hranici – za ním jsou cizí země`
        : `${days} vede stezka k průsmyku na hranici – za ním jsou cizí země`;
    case 'border':
      if (trail) {
        return lead !== 'full'
          ? `${lead2 === 'Tam' ? 'Stezka' : 'Za ní stezka'} vede za hranici světa`
          : `${days} vede stezka za hranici světa`;
      }
      return lead !== 'full'
        ? `${lead2 === 'Tam' ? 'Řeka' : 'Za ní řeka'} odtéká za hranici světa`
        : `${days} řeka odtéká za hranici světa`;
    case 'gist': {
      const gist = `${GIST_FOREST[item.place.gist.forest]} a ${GIST_RELIEF[item.place.gist.relief]}`;
      if (item.via === 'land') return upperFirst(gist);
      return `Kolem ${trail ? 'stezky' : 'řeky'} jsou ${gist}`;
    }
    case 'village':
      return villageSentence(item, prev);
  }
}

/** Věta o místě se zdrojem a stářím zprávy; ke každé větě patří konec (tečka, u rozcestí dvojtečka). */
function itemSentence(
  item: DescriptionItem,
  prev: DescriptionItem | undefined,
  lastWithBranches: boolean,
): string {
  let text =
    item.place.kind === 'village' ? villageSentence(item, prev) : placeSentence(item, prev);
  if (item.stale) text += ` (roku ${dateOfDayIndex(item.reportDay).year})`;
  const heardNow = item.source === 'merchants' && prev?.source !== 'merchants';
  if (heardNow) text = `Kupci vyprávějí, že ${lowerFirst(text)}`;
  return text + (item.place.kind === 'junction' && lastWithBranches ? ':' : '.');
}

/** Věty jedné cesty – místa v pořadí, pak konec cesty a větve za rozcestím. */
function pathSentences(path: DescriptionPath): string[] {
  const sentences: string[] = [];
  const items = path.items;
  const last = items[items.length - 1];
  const hasBranches = path.branches.length > 0;
  items.forEach((item, index) => {
    const isLast = index === items.length - 1;
    sentences.push(itemSentence(item, items[index - 1], isLast && hasBranches));
  });
  if (hasBranches) {
    if (last?.place.kind !== 'junction') sentences.push('Tam se stezka dělí:');
    path.branches.forEach((branch, index) => sentences.push(branchSentence(branch, index)));
    return sentences;
  }
  const end = endSentence(path, last);
  if (end !== null) sentences.push(end);
  return sentences;
}

const BRANCH_NAMES = ['Po jedné větvi', 'Po druhé větvi', 'Po třetí větvi', 'Po čtvrté větvi'];

/** Větev za rozcestím – větve jdou v pořadí stran, text je řadí slovy. */
function branchSentence(branch: DescriptionPath, index: number): string {
  const text = pathSentences(branch).join(' ');
  const name = BRANCH_NAMES[index] ?? 'Po další větvi';
  // první větev navazuje na dvojtečku za „stezka se dělí“ – malé písmeno
  const lead = index === 0 ? lowerFirst(name) : name;
  return `${lead}: ${lowerFirst(text.length > 0 ? text : 'Dál jsme nebyli.')}`;
}

/** Konec cesty; hranici ani průsmyk nezmiňuje podruhé, když je už mezi místy. */
function endSentence(path: DescriptionPath, last: DescriptionItem | undefined): string | null {
  const trail = path.via !== 'river';
  switch (path.end) {
    case 'unknown':
    case 'land':
      return path.items.length === 0 ? null : 'Dál jsme nebyli.';
    case 'trail-end':
      return 'Tam stezka končí.';
    case 'source':
      return path.items.length === 0 ? 'Řeka pramení u nás.' : 'Tam řeka pramení.';
    case 'joined':
      return trail
        ? 'Tam se stezka napojuje na cestu, o které už byla řeč.'
        : 'Tam se řeka stéká s cestou, o které už byla řeč.';
    case 'gate':
      return last?.place.kind === 'gate'
        ? null
        : 'Stezka tu vede k průsmyku na hranici – za ním jsou cizí země.';
    case 'border':
      if (last?.place.kind === 'border') return null;
      return trail ? 'Stezka vede dál za hranici světa.' : 'Řeka odtéká za hranici světa.';
    case 'junction':
      return null;
  }
}

function headingText(heading: DescriptionHeading): string {
  if (heading.kind === 'side') return SIDE_HEADING[heading.side];
  return heading.way === 'up' ? 'Proti proudu řeky:' : 'Po proudu řeky:';
}

function sectionText(section: DescriptionSection): string {
  const sentences = section.paths.flatMap(pathSentences);
  if (sentences.length > 0) return sentences.join(' ');
  return section.unknown
    ? 'Nikdo z nás tam nebyl.'
    : 'Něco o těch místech víme, ale nic pozoruhodného.';
}

/** Věty popisu po úsecích; rok zastaralé zprávy se bere z jejího herního dne. */
export function worldDescriptionText(
  description: WorldDescription,
  world: WorldClock,
): WorldTextSection[] {
  // datum zpráv je den hry (nezávisí na hodinách světa) – hodiny drží podpis pro volající
  void world;
  return description.sections.map((section) => ({
    heading: headingText(section.heading),
    text: sectionText(section),
  }));
}
