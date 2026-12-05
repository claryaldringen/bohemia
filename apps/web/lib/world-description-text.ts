import {
  dateOfDayIndex,
  type CellGist,
  type DescriptionBearing,
  type DescriptionHeading,
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  type ReportSource,
  type WorldClock,
  type WorldDescription,
} from '@bohemia/game';

// Věty popisu světa (world-description.md – Rozhodnutí plánu 7–11): ze struktury po úsecích
// (`describeWorld`) skládá vyprávění, jak by o okolí mluvili vlastní lidé nebo kupci. Každá věta
// o další mapě řekne, jak je daleko – první od nás („Den cesty po stezce …“), další od předchozího
// místa („O dva dny dál …“), totéž místo „Tam …“ / „Hned za vsí …“. Ráz krajiny okolí („Hned za
// námi je kraj hájů a kopců, k severu se terén srovnává …“), rozcestí s větvemi po stranách,
// zastaralá zpráva o vsi s rokem, zprávy kupců „Kupci vyprávějí, že …“ a dál „prý“. Čistá funkce.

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

const TOWARD: Readonly<Record<DescriptionBearing, string>> = {
  N: 'k severu',
  NE: 'k severovýchodu',
  E: 'k východu',
  SE: 'k jihovýchodu',
  S: 'k jihu',
  SW: 'k jihozápadu',
  W: 'k západu',
  NW: 'k severozápadu',
};

const DAY_WORDS = [
  '',
  'den',
  'dva dny',
  'tři dny',
  'čtyři dny',
  'pět dní',
  'šest dní',
  'sedm dní',
  'osm dní',
  'devět dní',
  'deset dní',
] as const;

/** „den“, „dva dny“ … slovy do deseti, dál číslem („14 dní“). */
const daysWord = (days: number): string => DAY_WORDS[days] ?? `${days} dní`;

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

// --- ráz krajiny -----------------------------------------------------------------------------

const FOREST_GEN: Readonly<Record<CellGist['forest'], string>> = {
  dense: 'lesů',
  groves: 'hájů',
  open: 'luk',
};
const RELIEF_GEN: Readonly<Record<CellGist['relief'], string>> = {
  flat: 'rovin',
  hills: 'kopců',
  mountains: 'hor',
};

/** „hájů a kopců“ – druhý pád. */
const gistGen = (gist: CellGist): string =>
  `${FOREST_GEN[gist.forest]} a ${RELIEF_GEN[gist.relief]}`;
/** „kraj hájů a kopců“. */
const landOf = (gist: CellGist): string => `kraj ${gistGen(gist)}`;

type Relief = CellGist['relief'];
type Forest = CellGist['forest'];

/** Jak se mění terén od jedné mapy k sousední (věta navazuje za směrem – „k severu se …“). */
const RELIEF_CHANGE: Readonly<Record<Relief, Partial<Record<Relief, string>>>> = {
  flat: { hills: 'se terén zvedá do kopců', mountains: 'se zvedají hory' },
  hills: { flat: 'se terén srovnává', mountains: 'kopce rostou v hory' },
  mountains: { flat: 'terén klesá do rovin', hills: 'hory přecházejí v kopce' },
};
const FOREST_CHANGE: Readonly<Record<Forest, Partial<Record<Forest, string>>>> = {
  dense: { groves: 'lesy řídnou v háje', open: 'lesy ustupují loukám' },
  groves: { dense: 'háje houstnou v lesy', open: 'háje ustupují loukám' },
  open: { dense: 'louky přecházejí v lesy', groves: 'mezi loukami přibývá hájů' },
};

const sameGist = (a: CellGist, b: CellGist): boolean =>
  a.forest === b.forest && a.relief === b.relief;

/** Změna rázu proti předchozí mapě; kraj, který už byl, „je zase …“. */
function gistChange(prev: CellGist, gist: CellGist, seen: readonly CellGist[]): string {
  if (seen.some((g) => sameGist(g, gist))) return `je zase ${landOf(gist)}`;
  const relief = RELIEF_CHANGE[prev.relief][gist.relief];
  const forest = FOREST_CHANGE[prev.forest][gist.forest];
  if (relief !== undefined && forest !== undefined) return `${relief} a ${forest}`;
  return relief ?? forest ?? `je ${landOf(gist)}`;
}

/**
 * Ráz map okolí vsi krajem (den cesty, po stranách od západu k východu): „Hned za námi je
 * k severozápadu kraj hájů a kopců, k severu se terén srovnává a k severovýchodu háje houstnou
 * v lesy.“ Stejný ráz za sebou se sloučí („k severozápadu i k severu“).
 */
function gistSentence(
  items: readonly DescriptionItem[],
  side: string | null,
  opener: string,
): string {
  const runs: { towards: DescriptionBearing[]; gist: CellGist }[] = [];
  for (const item of items) {
    if (item.place.kind !== 'gist') continue;
    const bearing = item.bearing ?? 'N';
    const last = runs[runs.length - 1];
    if (last !== undefined && sameGist(last.gist, item.place.gist)) last.towards.push(bearing);
    else runs.push({ towards: [bearing], gist: item.place.gist });
  }
  const first = runs[0];
  if (first === undefined) return '';
  const towards = (run: (typeof runs)[number]): string =>
    run.towards.map((b) => TOWARD[b]).join(' i ');
  if (runs.length === 1) {
    const only = first.towards.length === 1 && first.towards[0] !== side;
    return `${opener} ${only ? `${towards(first)} ` : ''}${landOf(first.gist)}.`;
  }
  const parts = [`${opener} ${towards(first)} ${landOf(first.gist)}`];
  let change = '';
  for (let i = 1; i < runs.length; i++) {
    const run = runs[i]!;
    const seen = runs.slice(0, i - 1).map((r) => r.gist);
    change = gistChange(runs[i - 1]!.gist, run.gist, seen);
    parts.push(`${towards(run)} ${change}`);
  }
  const lastPart = parts.pop()!;
  // poslední změna s vlastním „a“ („se terén srovnává a lesy řídnou“) se připojí čárkou
  return `${parts.join(', ')}${change.includes(' a ') && !change.startsWith('je ') ? ',' : ' a'} ${lastPart}.`;
}

// --- vypravěč úseku --------------------------------------------------------------------------

/** Stav vyprávění jednoho úseku – kupci (aby se „Kupci vyprávějí“ neopakovalo) a vsi (střídání). */
interface Narrator {
  merchants: boolean;
  villages: number;
  /** Poslední „O den dál“ – stejné hned znovu zní „Ještě o den dál“. */
  lastStep: string;
}

/** „O dva dny dál“ – vzdálenost od předchozího místa; dvakrát totéž za sebou „Ještě o …“. */
function stepLead(n: Narrator, days: number): string {
  const lead = `O ${daysWord(days)} dál`;
  const again = n.lastStep === lead;
  n.lastStep = lead;
  return again ? `Ještě o ${daysWord(days)} dál` : lead;
}

/**
 * Hned po větě „Hned za námi vede stezka …“ je stezka (řeka) podmětem – věta ji neopakuje
 * („Den cesty od nás přechází řeku brodem.“).
 */
function withoutSubject(body: string, kind: RouteKind): string {
  if (kind === 'trail') return body.replace(' stezka ', ' ');
  const river: Readonly<Record<string, string>> = {
    'přechází řeku stezka brodem': 'ji přechází stezka brodem',
    'se do řeky vlévá přítok': 'se do ní vlévá přítok',
    'se řeka stéká s jinou řekou': 'se stéká s jinou řekou',
    'se u řeky rozbíhají stezky': 'se u ní rozbíhají stezky',
    'odtéká řeka za hranici světa': 'odtéká za hranici světa',
  };
  return river[body] ?? body.replace('u řeky', 'u ní');
}

/** Věta „{odkud} {co}“; zpráva kupců „Kupci vyprávějí, že …“, další za sebou „… prý …“. */
function tell(n: Narrator, source: ReportSource, lead: string, body: string): string {
  const merchants = source === 'merchants';
  let text: string;
  // příklonka („se“, „ji“) jde hned za „že“, „prý“ až za ni
  const clitic = CLITICS.find((c) => body.startsWith(c)) ?? '';
  const rest = body.slice(clitic.length);
  if (merchants && !n.merchants) text = `Kupci vyprávějí, že ${clitic}${lowerFirst(lead)} ${rest}`;
  else if (merchants) text = `${lead} ${clitic}prý ${rest}`;
  else text = `${lead} ${body}`;
  n.merchants = merchants;
  return `${upperFirst(text)}.`;
}

const CLITICS = ['se ', 'ji '] as const;

const VILLAGE_VERBS = ['leží', 'je', 'stojí'] as const;

/** Druhý brod či soutok na téže cestě se jen přidá („O den dál je další brod.“). */
function repeatedBody(kind: Place, seen: Set<Place>): string | null {
  const again = seen.has(kind);
  seen.add(kind);
  if (!again) return null;
  if (kind === 'ford') return 'je další brod';
  if (kind === 'confluence') return 'je další soutok';
  return null;
}

/** „leží ves Hrušov, vládne jí Bořivoj“ – sloveso a pán se střídají; stará zpráva nese rok. */
function villageBody(n: Narrator, item: DescriptionItem, also: boolean): string {
  if (item.place.kind !== 'village') return '';
  const { village, lordName } = item.place;
  const name = `${village.asleep ? 'opuštěná ves' : 'ves'} ${village.name}`;
  let lord = '';
  if (!village.asleep && lordName !== null) {
    lord = n.villages % 2 === 0 ? `, vládne jí ${lordName}` : `, jejím pánem je ${lordName}`;
  }
  const year = item.stale ? ` (tak to bylo roku ${dateOfDayIndex(item.reportDay).year})` : '';
  const verb = VILLAGE_VERBS[n.villages % VILLAGE_VERBS.length]!;
  n.villages += 1;
  return `${verb}${also ? ' i' : ''} ${name}${lord}${year}`;
}

// --- cesty po stezce a po řece ---------------------------------------------------------------

type RouteKind = 'trail' | 'river-up' | 'river-down';

interface RouteCtx {
  readonly kind: RouteKind;
  /** Dny cesty začátku cesty – 0 od nás, u větve dny rozcestí. */
  readonly base: number;
  readonly branch: boolean;
}

type Place = Exclude<DescriptionItem['place']['kind'], 'village' | 'gist'>;

/** Místo bez vsi na cestě – část věty za „odkud“ („O den dál přechází stezka řeku brodem“). */
function routePlaceBody(kind: Place, ctx: RouteCtx, leaves: boolean): string {
  const trail = ctx.kind === 'trail';
  switch (kind) {
    case 'ford':
      return trail ? 'přechází stezka řeku brodem' : 'přechází řeku stezka brodem';
    case 'confluence':
      if (trail) return 'se u stezky stékají dvě řeky';
      return ctx.kind === 'river-up' ? 'se do řeky vlévá přítok' : 'se řeka stéká s jinou řekou';
    case 'junction':
      return trail ? 'se stezka dělí' : 'se u řeky rozbíhají stezky';
    case 'gate':
      return trail
        ? 'vede stezka k průsmyku na hranici – za ním jsou cizí země'
        : 'je u řeky průsmyk na hranici – za ním jsou cizí země';
    case 'border':
      // jen konec cesty `border` říká, kdo odchází; jinak je to jen místo u hranice
      if (!leaves || ctx.kind === 'river-up') return 'je hranice světa';
      return trail ? 'odchází stezka za hranici světa' : 'odtéká řeka za hranici světa';
  }
}

/** „Den cesty po stezce“ / „Dva dny cesty od nás“ – první místo cesty, dny od začátku cesty. */
function firstLead(item: DescriptionItem, ctx: RouteCtx, named: boolean): string {
  const days = `${upperFirst(daysWord(item.days - ctx.base))} cesty`;
  if (item.place.kind !== 'village') return `${days} ${ctx.branch ? 'od rozcestí' : 'od nás'}`;
  if (named || ctx.branch) return `${days} po ní`;
  return `${days} ${ctx.kind === 'trail' ? 'po stezce' : 'po řece'}`;
}

/** Věty o místech jedné cesty a o jejím konci (bez větví). */
function routeSentences(path: DescriptionPath, ctx: RouteCtx, n: Narrator): string[] {
  const out: string[] = [];
  n.lastStep = ''; // „Ještě o …“ jen v rámci jedné cesty
  // ráz krajiny – u větve ho říká už úvod větve („Jedna větev vede k severu krajem …“)
  const gist = path.items.find((i) => i.place.kind === 'gist');
  if (gist !== undefined && gist.place.kind === 'gist' && !ctx.branch) {
    const what = ctx.kind === 'trail' ? 'vede stezka' : 'teče řeka';
    out.push(`Hned za námi ${what} krajem ${gistGen(gist.place.gist)}.`);
  }
  const items = path.items.filter((i) => i.place.kind !== 'gist');
  const seen = new Set<Place>();
  let prev: DescriptionItem | undefined;
  items.forEach((item, index) => {
    const sameMap = prev !== undefined && prev.days === item.days;
    const afterVillage = prev?.place.kind === 'village';
    let lead: string;
    if (sameMap) lead = afterVillage ? 'Hned za vsí' : 'Tam';
    else if (prev !== undefined) lead = stepLead(n, item.days - prev.days);
    else lead = firstLead(item, ctx, gist !== undefined);
    const kind = item.place.kind;
    let body = '';
    if (kind === 'village') {
      const also = sameMap && afterVillage;
      if (also) lead = 'Hned vedle';
      body = villageBody(n, item, also);
    } else if (kind !== 'gist') {
      const leaves = index === items.length - 1 && path.end === 'border';
      body = repeatedBody(kind, seen) ?? routePlaceBody(kind, ctx, leaves);
      // u zprávy kupců („Kupci vyprávějí, že …“) podmět zůstane – jinak by nebylo jasné, co
      if (index === 0 && gist !== undefined && item.source !== 'merchants') {
        body = withoutSubject(body, ctx.kind);
      }
    }
    out.push(tell(n, item.source, lead, body));
    prev = item;
  });
  out.push(...routeEnd(path, ctx, n, items[items.length - 1], gist));
  return out;
}

/** Konec cesty – kam až ji známe, pramen, konec stezky; hranici ani průsmyk podruhé neříká. */
function routeEnd(
  path: DescriptionPath,
  ctx: RouteCtx,
  n: Narrator,
  last: DescriptionItem | undefined,
  gist: DescriptionItem | undefined,
): string[] {
  const end = routeEndSentence(path, ctx, n, last, gist);
  if (end === null) return [];
  const notFurther =
    path.end === 'unknown' && end.startsWith('Stezku pak') ? 'Dál jsme nebyli.' : null;
  return notFurther === null ? [end] : [end, notFurther];
}

function routeEndSentence(
  path: DescriptionPath,
  ctx: RouteCtx,
  n: Narrator,
  last: DescriptionItem | undefined,
  gist: DescriptionItem | undefined,
): string | null {
  const trail = ctx.kind === 'trail';
  const lastDays = last?.days ?? gist?.days ?? ctx.base;
  const extra = path.reach - lastDays;
  const said = last !== undefined || gist !== undefined;
  const at =
    extra > 0 ? stepLead(n, extra) : last?.place.kind === 'village' ? 'Kousek za vsí' : 'Tam';
  const what = trail ? 'Stezku' : 'Řeku';
  switch (path.end) {
    case 'unknown':
    case 'land':
      if (!said) {
        if (extra <= 0) return null;
        return `${what} známe ${daysWord(extra)} cesty daleko, nic pozoruhodného ${trail ? 'na ní' : 'u ní'} není.`;
      }
      // cesta po stezce – „Dál jsme nebyli.“ zvlášť, aby ho místa krajem za ní neopakovala
      if (extra > 0 && ctx.branch) {
        return `Pak ji známe ještě ${daysWord(extra)} cesty, dál jsme nebyli.`;
      }
      if (extra > 0 && trail) return `Stezku pak známe ještě ${daysWord(extra)} cesty.`;
      if (extra > 0) {
        const way = ctx.kind === 'river-up' ? 'proti proudu' : 'po proudu';
        return `Řeku pak známe ještě ${daysWord(extra)} cesty, dál ${way} jsme nebyli.`;
      }
      if (ctx.branch) return 'Dál po ní jsme nebyli.';
      if (ctx.kind === 'river-up') return 'Dál proti proudu jsme nebyli.';
      if (ctx.kind === 'river-down') return 'Dál po proudu jsme nebyli.';
      return 'Dál jsme nebyli.';
    case 'trail-end':
      return said ? `${at} stezka končí.` : `Stezka končí ${daysWord(path.reach)} cesty od nás.`;
    case 'source':
      if (said) {
        // proti proudu je „za vsí“ nad ní
        return `${at === 'Kousek za vsí' ? 'Kousek nad vsí' : at} řeka pramení.`;
      }
      return path.reach === 0
        ? 'Řeka pramení u nás.'
        : `Řeka pramení ${daysWord(path.reach)} cesty od nás.`;
    case 'joined': {
      const join = trail
        ? 'se napojí na cestu, o které už byla řeč'
        : 'se stéká s cestou, o které už byla řeč';
      if (extra > 0) {
        return `${trail ? 'Stezka' : 'Řeka'} vede ještě ${daysWord(extra)} cesty a pak ${join}.`;
      }
      return `Pak ${trail ? 'se stezka' : 'se řeka'} ${join.slice('se '.length)}.`;
    }
    case 'gate':
      if (last?.place.kind === 'gate') return null;
      return `Stezka ${said ? 'pak' : 'tu'} vede k průsmyku na hranici – za ním jsou cizí země.`;
    case 'border':
      if (last?.place.kind === 'border') return null;
      if (!said) {
        return trail
          ? 'Stezka odchází za hranici světa hned od nás.'
          : 'Řeka od nás odtéká rovnou za hranici světa.';
      }
      return `${at} ${trail ? 'odchází stezka' : 'odtéká řeka'} za hranici světa.`;
    case 'junction':
      if (last?.place.kind === 'junction') return null;
      return `${at} se stezka dělí.`;
  }
}

const BRANCH_NAMES = ['Jedna větev', 'Druhá', 'Třetí', 'Čtvrtá'] as const;

/** Cesta po stezce s větvemi za rozcestím: „Jedna větev vede k severu – den cesty po ní …“. */
function trailSentences(path: DescriptionPath, ctx: RouteCtx, n: Narrator): string[] {
  const out = routeSentences(path, ctx, n);
  path.branches.forEach((branch, index) => {
    const name = BRANCH_NAMES[index] ?? 'Další';
    const toward = branch.toward === null ? '' : ` ${TOWARD[branch.toward]}`;
    const gist = branch.items.find((i) => i.place.kind === 'gist')?.place;
    const land = gist?.kind === 'gist' ? ` krajem ${gistGen(gist.gist)}` : '';
    const intro = `${name} vede${toward}${land}`;
    const branchCtx: RouteCtx = { kind: 'trail', base: path.reach, branch: true };
    const places = branch.items.some((i) => i.place.kind !== 'gist');
    const inner = places ? trailSentences(branch, branchCtx, n) : [];
    const first = inner[0];
    if (first !== undefined) {
      out.push(`${intro} – ${lowerFirst(first)}`, ...inner.slice(1));
      return;
    }
    out.push(emptyBranch(branch, intro, branch.reach - path.reach));
  });
  return out;
}

/** Větev, na které nic nejmenujeme – jen kam vede a kde končí. */
function emptyBranch(branch: DescriptionPath, intro: string, extra: number): string {
  const days = daysWord(extra);
  switch (branch.end) {
    case 'trail-end':
      return `${intro} a končí ${days} cesty za rozcestím.`;
    case 'joined':
      return extra > 0
        ? `${intro} a ${days} cesty za rozcestím se napojí na cestu, o které už byla řeč.`
        : `${intro} a napojí se na cestu, o které už byla řeč.`;
    case 'gate':
      return `${intro} k průsmyku na hranici – za ním jsou cizí země.`;
    case 'border':
      return `${intro} za hranici světa.`;
    default:
      return extra > 0
        ? `${intro} – ${days} cesty po ní není nic pozoruhodného a dál jsme nebyli.`
        : `${intro}, tou jsme nešli.`;
  }
}

// --- místa krajem ----------------------------------------------------------------------------

/** Místo bez vsi krajem – část věty za „odkud“ („Tři dny cesty k severu je brod přes řeku“). */
function landPlaceBody(kind: Place): string {
  switch (kind) {
    case 'ford':
      return 'je brod přes řeku';
    case 'confluence':
      return 'se stékají dvě řeky';
    case 'junction':
      return 'se kříží stezky';
    case 'gate':
      return 'je průsmyk na hranici – za ním jsou cizí země';
    case 'border':
      return 'je hranice světa';
  }
}

/** Místa krajem: ráz okolí, pak vsi a místa dál se směrem („Tři dny cesty k severovýchodu …“). */
function landSentences(
  path: DescriptionPath,
  side: string | null,
  n: Narrator,
  afterTrail: boolean,
): string[] {
  const out: string[] = [];
  const gists = path.items.filter((i) => i.place.kind === 'gist');
  if (gists.length > 0) {
    out.push(gistSentence(gists, side, afterTrail ? 'Stranou od stezky je' : 'Hned za námi je'));
  }
  // místa krajem za cestou po stezce bez věty o rázu začnou „Mimo stezku …“
  let aside = afterTrail && gists.length === 0;
  const seen = new Set<Place>();
  let prev: DescriptionItem | undefined;
  for (const item of path.items) {
    if (item.place.kind === 'gist') continue;
    const toward = TOWARD[item.bearing ?? 'N'];
    const sameSpot = prev !== undefined && prev.days === item.days && prev.bearing === item.bearing;
    const afterVillage = prev?.place.kind === 'village';
    let lead: string;
    if (sameSpot) lead = afterVillage ? 'Hned za vsí' : 'Tam';
    else if (prev !== undefined && prev.days === item.days) lead = `Stejně daleko ${toward}`;
    else lead = `${upperFirst(daysWord(item.days))} cesty ${toward}`;
    if (aside) lead = `Mimo stezku ${lowerFirst(lead)}`;
    aside = false;
    let body: string;
    if (item.place.kind === 'village') {
      const also = sameSpot && afterVillage;
      if (also) lead = 'Hned vedle';
      body = villageBody(n, item, also);
    } else {
      body = repeatedBody(item.place.kind, seen) ?? landPlaceBody(item.place.kind);
    }
    out.push(tell(n, item.source, lead, body));
    prev = item;
  }
  out.push('Dál jsme nebyli.');
  return out;
}

// --- úseky -----------------------------------------------------------------------------------

function headingText(heading: DescriptionHeading): string {
  if (heading.kind === 'side') return SIDE_HEADING[heading.side];
  return heading.way === 'up' ? 'Proti proudu řeky:' : 'Po proudu řeky:';
}

function sectionText(section: DescriptionSection): string {
  const n: Narrator = { merchants: false, villages: 0, lastStep: '' };
  const heading = section.heading;
  const side = heading.kind === 'side' ? heading.side : null;
  const sentences: string[] = [];
  let afterTrail = false;
  for (const path of section.paths) {
    if (path.via === 'land') {
      // „Dál jsme nebyli.“ jen jednou – na konci úseku
      const repeated = sentences.lastIndexOf('Dál jsme nebyli.');
      if (repeated >= 0) sentences.splice(repeated, 1);
      sentences.push(...landSentences(path, side, n, afterTrail));
      continue;
    }
    const kind: RouteKind =
      path.via === 'trail'
        ? 'trail'
        : heading.kind === 'river' && heading.way === 'up'
          ? 'river-up'
          : 'river-down';
    const route = trailSentences(path, { kind, base: 0, branch: false }, n);
    if (route.length > 0 && kind === 'trail') afterTrail = true;
    sentences.push(...route);
  }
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
