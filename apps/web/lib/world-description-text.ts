import {
  dateOfDayIndex,
  type CellGist,
  type DescriptionBearing,
  type DescriptionHeading,
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  type ReportSource,
  riverNameForm,
  type RiverNameForm,
  type WorldClock,
  type WorldDescription,
} from '@bohemia/game';

// Věty popisu světa (world-description.md – Rozhodnutí plánu 7–11): ze struktury po úsecích
// (`describeWorld`) skládá vyprávění, jak by o okolí mluvili vlastní lidé nebo kupci. Každá věta
// o další mapě řekne, jak je daleko – první od nás („Den cesty po stezce …“), další od předchozího
// místa („O dva dny dál …“), totéž místo „Tam …“ / „Hned za vsí …“. Ráz krajiny okolí („Hned za
// námi je kraj hájů a kopců, k severu se terén srovnává …“), rozcestí s větvemi po stranách,
// zastaralá zpráva o vsi s rokem, zprávy kupců „Kupci vyprávějí, že …“ a dál „prý“. Řeky jmenuje
// jménem v pádu (world-skeleton.md – Jména řek: „se do Brodavy vlévá Lipice“); struktura bez jmen
// dá obecné „řeka“. Čistá funkce.

/** Ves v odříznuté krajině nemá políčko světa, ze kterého by se dalo popisovat okolí. */
export const WORLD_ISOLATED = 'Kolem je jen odříznutá krajina.';

export interface WorldTextSection {
  readonly heading: string; // „Na sever:“, „Proti proudu řeky Brodavy:“, „Po proudu řeky:“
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

// --- jména řek -------------------------------------------------------------------------------

const RIVER_WORD: Readonly<Record<RiverNameForm, string>> = {
  nom: 'řeka',
  gen: 'řeky',
  acc: 'řeku',
  ins: 'řekou',
};

/** Řeka ve větě – jméno v pádu („Brodavy“), bez jména obecně „řeka“ v témž pádu. */
const riverIn = (name: string | undefined, form: RiverNameForm): string =>
  name === undefined ? RIVER_WORD[form] : riverNameForm(name, form);

/** „Lipice“, „Dubka a Lipná“, „Brodava, Lipice a Dubka“. */
function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} a ${names[names.length - 1]}`;
}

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
 * Hned po větě „Hned za námi vede stezka …“ je stezka podmětem – věta ji neopakuje („Den cesty od
 * nás přechází řeku brodem.“); řeku místo podmětu zastoupí zájmeno (`riverPlaceBody`).
 */
function withoutSubject(body: string): string {
  return body.replace(' stezka ', ' ');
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

/** Jak se pán vsi jmenuje podle vztahu k rodu hráče (world-description.md – Vztah k rodu). */
const LORD_RELATION = { vassal: 'náš vazal ', lord: 'náš pán ', enemy: 'nepřítel ' } as const;

/**
 * „leží ves Hrušov, vládne jí Bořivoj“ – sloveso a pán se střídají; stará zpráva nese rok. Vztah
 * k rodu hráče (dnešní, ne ze zprávy) přidá „naše ves“, „náš vazal“, „náš pán“, „nepřítel“.
 */
function villageBody(n: Narrator, item: DescriptionItem, also: boolean): string {
  if (item.place.kind !== 'village') return '';
  const { village, lordName, relation } = item.place;
  const own = relation === 'own' ? 'naše ' : '';
  const name = `${own}${village.asleep ? 'opuštěná ves' : 'ves'} ${village.name}`;
  let lord = '';
  if (!village.asleep && lordName !== null) {
    const who = `${relation === undefined || relation === 'own' ? '' : LORD_RELATION[relation]}${lordName}`;
    lord = n.villages % 2 === 0 ? `, vládne jí ${who}` : `, jejím pánem je ${who}`;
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
  /** Cesta po řece: jméno řeky na mapě vsi (nadpis úseku); bez jména „řeka“. */
  readonly river?: string;
}

type Place = Exclude<DescriptionItem['place']['kind'], 'village' | 'gist'>;
type NamedPlace = Extract<DescriptionItem['place'], { kind: Place }>;

/** Soutok dvou a víc jmenovaných řek („Brodava a Lipice“); bez jmen null. */
function meetingNames(place: NamedPlace): string | null {
  const tributaries = place.tributaries ?? [];
  if (place.river === undefined || tributaries.length === 0) return null;
  return nameList([place.river, ...tributaries]);
}

/** Místo bez vsi na cestě po stezce – část věty za „odkud“ („O den dál přechází stezka řeku brodem“). */
function trailPlaceBody(place: NamedPlace, leaves: boolean): string {
  switch (place.kind) {
    case 'ford':
      return `přechází stezka ${riverIn(place.river, 'acc')} brodem`;
    case 'confluence': {
      const names = meetingNames(place);
      return names === null ? 'se u stezky stékají dvě řeky' : `se u stezky stékají ${names}`;
    }
    case 'junction':
      return 'se stezka dělí';
    case 'gate':
      return 'vede stezka k průsmyku na hranici – za ním jsou cizí země';
    case 'border':
      // jen konec cesty `border` říká, kdo odchází; jinak je to jen místo u hranice
      return leaves ? 'odchází stezka za hranici světa' : 'je hranice světa';
  }
}

/**
 * Místo bez vsi na cestě po řece `current` (jméno řeky v tom místě cesty). Bez podmětu (hned po
 * větě „Hned za námi teče …“) řeku zastoupí zájmeno („se do ní vlévá Lipice“). Po proudu se naše
 * řeka na soutoku s větší vlévá do ní („se Lipice vlévá do Brodavy“), jinak se do ní vlévají menší.
 */
function riverPlaceBody(
  place: NamedPlace,
  ctx: RouteCtx,
  leaves: boolean,
  current: string | undefined,
  subject: boolean,
): string {
  const river = place.river ?? current;
  switch (place.kind) {
    case 'ford':
      return subject
        ? `přechází ${riverIn(river, 'acc')} stezka brodem`
        : 'ji přechází stezka brodem';
    case 'confluence': {
      const into = subject ? riverIn(current, 'gen') : 'ní';
      const tributaries = (place.tributaries ?? []).filter((t) => t !== current);
      if (current !== undefined && place.river !== undefined && place.river !== current) {
        // naše řeka tu končí – vlévá se do větší
        const who = subject ? `${current} ` : '';
        return `se ${who}vlévá do ${riverNameForm(place.river, 'gen')}`;
      }
      if (current !== undefined && tributaries.length > 0) {
        const verb = tributaries.length > 1 ? 'vlévají' : 'vlévá';
        return `se do ${into} ${verb} ${nameList(tributaries)}`;
      }
      if (ctx.kind === 'river-up') return `se do ${into} vlévá přítok`;
      return subject ? 'se řeka stéká s jinou řekou' : 'se stéká s jinou řekou';
    }
    case 'junction':
      return `se u ${subject ? riverIn(river, 'gen') : 'ní'} rozbíhají stezky`;
    case 'gate':
      return `je u ${subject ? riverIn(river, 'gen') : 'ní'} průsmyk na hranici – za ním jsou cizí země`;
    case 'border':
      // jen konec cesty `border` říká, kdo odchází; jinak je to jen místo u hranice
      if (!leaves || ctx.kind === 'river-up') return 'je hranice světa';
      return subject
        ? `odtéká ${riverIn(river, 'nom')} za hranici světa`
        : 'odtéká za hranici světa';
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
    const what = ctx.kind === 'trail' ? 'vede stezka' : `teče ${riverIn(ctx.river, 'nom')}`;
    out.push(`Hned za námi ${what} krajem ${gistGen(gist.place.gist)}.`);
  }
  const items = path.items.filter((i) => i.place.kind !== 'gist');
  const seen = new Set<Place>();
  let prev: DescriptionItem | undefined;
  // jméno řeky v místě cesty – po proudu se na soutoku s větším tokem mění
  let current = ctx.river;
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
    } else if (item.place.kind !== 'gist') {
      const place = item.place;
      const leaves = index === items.length - 1 && path.end === 'border';
      // u zprávy kupců („Kupci vyprávějí, že …“) podmět zůstane – jinak by nebylo jasné, co
      const subject = !(index === 0 && gist !== undefined && item.source !== 'merchants');
      const repeated = repeatedBody(place.kind, seen);
      if (ctx.kind === 'trail') {
        body = repeated ?? trailPlaceBody(place, leaves);
        if (!subject) body = withoutSubject(body);
      } else {
        // soutok, kde naše řeka končí, se řekne vždy – ne jen „je další soutok“
        const ends =
          place.kind === 'confluence' && place.river !== undefined && place.river !== current;
        body =
          (ends && current !== undefined ? null : repeated) ??
          riverPlaceBody(place, ctx, leaves, current, subject);
        current = place.river ?? current;
      }
    }
    out.push(tell(n, item.source, lead, body));
    prev = item;
  });
  const end: RouteCtx = ctx.kind === 'trail' ? ctx : { ...ctx, river: path.river ?? current };
  out.push(...routeEnd(path, end, n, items[items.length - 1], gist));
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
  // řeka na konci cesty – jméno na poslední známé mapě (`DescriptionPath.river`)
  const river = upperFirst(riverIn(ctx.river, 'nom'));
  const what = trail ? 'Stezku' : upperFirst(riverIn(ctx.river, 'acc'));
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
        return `${what} pak známe ještě ${daysWord(extra)} cesty, dál ${way} jsme nebyli.`;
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
        return `${at === 'Kousek za vsí' ? 'Kousek nad vsí' : at} ${riverIn(ctx.river, 'nom')} pramení.`;
      }
      return path.reach === 0
        ? `${river} pramení u nás.`
        : `${river} pramení ${daysWord(path.reach)} cesty od nás.`;
    case 'joined': {
      const join = trail
        ? 'se napojí na cestu, o které už byla řeč'
        : 'se stéká s cestou, o které už byla řeč';
      if (extra > 0) {
        return `${trail ? 'Stezka' : river} vede ještě ${daysWord(extra)} cesty a pak ${join}.`;
      }
      return `Pak se ${trail ? 'stezka' : riverIn(ctx.river, 'nom')} ${join.slice('se '.length)}.`;
    }
    case 'gate':
      if (last?.place.kind === 'gate') return null;
      return `Stezka ${said ? 'pak' : 'tu'} vede k průsmyku na hranici – za ním jsou cizí země.`;
    case 'border':
      if (last?.place.kind === 'border') return null;
      if (!said) {
        return trail
          ? 'Stezka odchází za hranici světa hned od nás.'
          : `${river} od nás odtéká rovnou za hranici světa.`;
      }
      return `${at} ${trail ? 'odchází stezka' : `odtéká ${riverIn(ctx.river, 'nom')}`} za hranici světa.`;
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
function landPlaceBody(place: NamedPlace): string {
  switch (place.kind) {
    case 'ford':
      return `je brod přes ${riverIn(place.river, 'acc')}`;
    case 'confluence': {
      const names = meetingNames(place);
      return names === null ? 'se stékají dvě řeky' : `se stékají ${names}`;
    }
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
      body = repeatedBody(item.place.kind, seen) ?? landPlaceBody(item.place);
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
  const name = heading.name === undefined ? '' : ` ${riverNameForm(heading.name, 'gen')}`;
  return heading.way === 'up' ? `Proti proudu řeky${name}:` : `Po proudu řeky${name}:`;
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
    const river = heading.kind === 'river' ? heading.name : undefined;
    const ctx: RouteCtx =
      river === undefined
        ? { kind, base: 0, branch: false }
        : { kind, base: 0, branch: false, river };
    const route = trailSentences(path, ctx, n);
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
