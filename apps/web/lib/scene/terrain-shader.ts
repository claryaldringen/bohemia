import { STEEP_SLOPE } from '@bohemia/game';
import { HEIGHT_SCALE } from './constants';

/**
 * Míchání 11 vrstev terénu ve fragment shaderu (terrain-material.ts) – kód GLSL i WGSL z jedné
 * tabulky, bez Babylonu (test v `terrain-shader.test.ts`). Každá vrstva se čte dvakrát (dvě
 * pootočená mapování proti opakování), ale **jen když má v pixelu nenulovou váhu** – typicky
 * 2–4 vrstvy z 11. Čtení v podmínce potřebuje gradient UV předem: textura se čte přes
 * `textureGrad` / `textureSampleGrad` s derivacemi světových souřadnic spočtenými jednou na
 * začátku (UV je lineární v x, z, derivace UV jsou tedy tytéž, jaké by GPU odhadl samo). Výsledek
 * je stejný jako dřív: vrstva s nulovou vahou přispívala nulou.
 *
 * Skála a suť (`steep`) se na skoro svislé ploše (čelo skalní stěny – render-surface.ts,
 * `sharpenCliffWalls`) mapují ze strany: rovinné mapování podle x, z by texturu na čele
 * roztáhlo do svislých pruhů. Sklon a směr plochy dává normála trojúhelníku z derivací polohy
 * (vrcholové normály jsou na úzkém čele zprůměrované s plošinou a suť); boční mapování je podle
 * svislých rovin x–y a z–y (podle směru čela jedno či obě čtení). Na mírném terénu se čte jako
 * dřív – nic navíc; žádný vertex buffer navíc. Skoro svislá plocha je skála bez ohledu na splat
 * mapu (`CLIFF_FACE`, `terrainCliffCode` – jediný sampler navíc, `cliffRock`).
 */

/**
 * Váha a délka opakování vrstvy `layer<i>` – kanál splat textury a složka uniformy; `steep` =
 * na strmé ploše boční mapování (suť a skála).
 */
export const TERRAIN_LAYER_SLOTS: readonly { weight: string; repeat: string; steep?: true }[] = [
  { weight: 'wA.r', repeat: 'layerRepeatA.x' },
  { weight: 'wA.g', repeat: 'layerRepeatA.y' },
  { weight: 'wA.b', repeat: 'layerRepeatA.z' },
  { weight: 'wA.a', repeat: 'layerRepeatA.w' },
  { weight: 'wB.r', repeat: 'layerRepeatB.x' },
  { weight: 'wB.g', repeat: 'layerRepeatB.y' },
  { weight: 'wC.r', repeat: 'layerRepeatC.x', steep: true },
  { weight: 'wC.g', repeat: 'layerRepeatC.y' },
  { weight: 'wB.a', repeat: 'layerRepeatB.z' },
  { weight: 'wC.b', repeat: 'layerRepeatC.z' },
  { weight: 'wC.a', repeat: 'layerRepeatC.w', steep: true },
];

/**
 * Mapování textur vrstev: rovinně podle světových x, z, pootočené o 45° (a druhé o ≈ 20°
 * s posunem a 2,3× větší), dělené délkou opakování. `Dir` = jen lineární část (pro derivace).
 */
export const TERRAIN_UV_GLSL = `vec2 terrainLayerDir(vec2 d, float repeatM) {
  return vec2(d.x + d.y, d.y - d.x) * 0.70710678 / repeatM;
}
vec2 terrainLayerDir2(vec2 d, float repeatM) {
  return vec2(d.x * 0.94 - d.y * 0.34, d.x * 0.34 + d.y * 0.94) / (repeatM * 2.3);
}
vec2 terrainLayerUv(vec2 xz, float repeatM) {
  return terrainLayerDir(xz, repeatM);
}
vec2 terrainLayerUv2(vec2 xz, float repeatM) {
  return terrainLayerDir2(xz, repeatM) + vec2(0.37, 0.71);
}
vec3 terrainLayer(sampler2D layer, vec2 xz, vec2 dx, vec2 dy, float repeatM) {
  return 0.55 * textureGrad(layer, terrainLayerUv(xz, repeatM), terrainLayerDir(dx, repeatM), terrainLayerDir(dy, repeatM)).rgb
    + 0.45 * textureGrad(layer, terrainLayerUv2(xz, repeatM), terrainLayerDir2(dx, repeatM), terrainLayerDir2(dy, repeatM)).rgb;
}
vec3 terrainSideLayer(sampler2D layer, vec3 p, vec3 dpx, vec3 dpy, vec2 sideW, float repeatM) {
  vec3 c = vec3(0.0);
  if (sideW.x > 0.0) { c += sideW.x * textureGrad(layer, vec2(p.z, -p.y) / repeatM, vec2(dpx.z, -dpx.y) / repeatM, vec2(dpy.z, -dpy.y) / repeatM).rgb; }
  if (sideW.y > 0.0) { c += sideW.y * textureGrad(layer, vec2(p.x, -p.y) / repeatM, vec2(dpx.x, -dpx.y) / repeatM, vec2(dpy.x, -dpy.y) / repeatM).rgb; }
  return c;
}
vec3 terrainSteepLayer(sampler2D layer, vec2 xz, vec2 dx, vec2 dy, vec3 p, vec3 dpx, vec3 dpy, vec3 side, float repeatM) {
  vec3 c = vec3(0.0);
  if (side.z < 1.0) { c += (1.0 - side.z) * terrainLayer(layer, xz, dx, dy, repeatM); }
  if (side.z > 0.0) { c += side.z * terrainSideLayer(layer, p, dpx, dpy, side.xy, repeatM); }
  return c;
}`;

export const TERRAIN_UV_WGSL = `fn terrainLayerDir(d: vec2f, repeatM: f32) -> vec2f {
  return vec2f(d.x + d.y, d.y - d.x) * 0.70710678 / repeatM;
}
fn terrainLayerDir2(d: vec2f, repeatM: f32) -> vec2f {
  return vec2f(d.x * 0.94 - d.y * 0.34, d.x * 0.34 + d.y * 0.94) / (repeatM * 2.3);
}
fn terrainLayerUv(xz: vec2f, repeatM: f32) -> vec2f {
  return terrainLayerDir(xz, repeatM);
}
fn terrainLayerUv2(xz: vec2f, repeatM: f32) -> vec2f {
  return terrainLayerDir2(xz, repeatM) + vec2f(0.37, 0.71);
}
fn terrainLayer(layer: texture_2d<f32>, layerSampler: sampler, xz: vec2f, dx: vec2f, dy: vec2f, repeatM: f32) -> vec3f {
  return 0.55 * textureSampleGrad(layer, layerSampler, terrainLayerUv(xz, repeatM), terrainLayerDir(dx, repeatM), terrainLayerDir(dy, repeatM)).rgb
    + 0.45 * textureSampleGrad(layer, layerSampler, terrainLayerUv2(xz, repeatM), terrainLayerDir2(dx, repeatM), terrainLayerDir2(dy, repeatM)).rgb;
}
fn terrainSideLayer(layer: texture_2d<f32>, layerSampler: sampler, p: vec3f, dpx: vec3f, dpy: vec3f, sideW: vec2f, repeatM: f32) -> vec3f {
  var c = vec3f(0.0);
  if (sideW.x > 0.0) { c += sideW.x * textureSampleGrad(layer, layerSampler, vec2f(p.z, -p.y) / repeatM, vec2f(dpx.z, -dpx.y) / repeatM, vec2f(dpy.z, -dpy.y) / repeatM).rgb; }
  if (sideW.y > 0.0) { c += sideW.y * textureSampleGrad(layer, layerSampler, vec2f(p.x, -p.y) / repeatM, vec2f(dpx.x, -dpx.y) / repeatM, vec2f(dpy.x, -dpy.y) / repeatM).rgb; }
  return c;
}
fn terrainSteepLayer(layer: texture_2d<f32>, layerSampler: sampler, xz: vec2f, dx: vec2f, dy: vec2f, p: vec3f, dpx: vec3f, dpy: vec3f, side: vec3f, repeatM: f32) -> vec3f {
  var c = vec3f(0.0);
  if (side.z < 1.0) { c += (1.0 - side.z) * terrainLayer(layer, layerSampler, xz, dx, dy, repeatM); }
  if (side.z > 0.0) { c += side.z * terrainSideLayer(layer, layerSampler, p, dpx, dpy, side.xy, repeatM); }
  return c;
}`;

/** Strmost plochy: od normály s `y` pod `full` plně boční mapování, nad `none` žádné. */
const STEEP_NORMAL_Y = { full: 0.5, none: 0.8 } as const;

/**
 * Normála `y` (svislá složka) plochy se sklonem `slope` (m/m, herní výšky) ve scéně – výšky jsou
 * převýšené ×`HEIGHT_SCALE`.
 */
export function sceneNormalY(slope: number): number {
  const s = slope * HEIGHT_SCALE;
  return 1 / Math.sqrt(1 + s * s);
}

/** Krátký přechod skály pod mezí srázu: skála začíná od tohoto podílu `STEEP_SLOPE`. */
const CLIFF_FADE_FROM = 0.85;

/**
 * Skála na srázu a skalním čele (landscape.md – Sráz je skála, Skalní stěny; Martin 30. 11. 2026:
 * „některé stěny mají texturu lesa“, 1. 12. 2026: „pokud je tam takovýhle sráz, měly by tam být
 * skály“): plocha strmější než mez srázu `STEEP_SLOPE` (herní 0,45 m/m, ve scéně s převýšením ×3
 * ≈ 53,5° – normála `y` pod `full`) je celá skála, s přechodem od `CLIFF_FADE_FROM` meze
 * (≈ 49°, `none`; hranice podle šumu – `CLIFF_EDGE`) – textura `cliffRock` (vrstvená skála
 * 0 A.D.) ze strany, délka opakování `repeatM`, bez ohledu na splat mapu (čelo je ve splat mapě
 * 1–2 texely, les nad ním by do něj prosákl) a bez stínu stromů. Strom ani keř na srázu nestojí
 * (vrstva překážek), plocha korun tam zapadne pod zem (forest-canopy.ts). Mírnější terén skálu
 * nečte.
 */
export const CLIFF_FACE = {
  full: sceneNormalY(STEEP_SLOPE),
  none: sceneNormalY(STEEP_SLOPE * CLIFF_FADE_FROM),
  repeatM: 18,
} as const;

/**
 * Hrana srázu není vyříznutá šablona (landscape.md – Sráz je skála, vzhled; návrh Clauda
 * 1. 12. 2026): mírnější konec přechodu skály se podle šumu (skvrny ≈ `noiseM`) posouvá od `none`
 * až k `reach` (70 % meze) – skála místy přesahuje pod mez, nad mezí je vždy celá. Za skálou na
 * mírnějším svahu (do `screeTo`, 55 % meze) je místy suť s trávou (vrstva `rocky`, nejvýš
 * podíl `scree`). Strmost bere strmější z normály trojúhelníku a vrcholové normály – vrcholová
 * je plynulá, hranice se tak neláme po trojúhelnících sítě.
 */
export const CLIFF_EDGE = {
  reach: sceneNormalY(STEEP_SLOPE * 0.7),
  screeTo: sceneNormalY(STEEP_SLOPE * 0.55),
  noiseM: 8,
  scree: 0.8,
} as const;

/**
 * Česká skála (landscape.md – Sráz je skála, vzhled; Martin 1. 12. 2026: „Ta rovná skalní stěna v
 * českých podmínkách vypadá divně.“; návrh Clauda – žula, rula, pískovec: Loket, Krumlov, Hřebeny,
 * Prachov): textura 0 A.D. je olivová (průměr 0,51 / 0,49 / 0,40), na skále se z podílu `grey`
 * odbarví k teple šedé a zesvětlí `gain`×; velké skvrny zvětrání ± `patch` (≈ `patchM`), svislé
 * šmouhy stékající vody (ztmavení až `streakDark`), světlý lišejník místy (až `lichen`) a mech na
 * méně strmé ploše (až `moss`).
 */
export const CLIFF_ROCK_LOOK = {
  grey: 0.55,
  gain: 1.35,
  patch: 0.1,
  patchM: 50,
  streakDark: 0.15,
  lichen: 0.3,
  moss: 0.35,
} as const;

/**
 * Pilíře, lomové plochy a lavice (landscape.md – Sráz je skála, vzhled; návrh Clauda – skalní města
 * a hradní skály, ne zeď): velká žebra, věže a žleby nese tvar terénu (steep-relief.ts –
 * `STEEP_RELIEF`), textura jen drobnější odlučnost uvnitř nich – svislé pukliny po `pillarM`
 * (± `pillarWaveM`, puklina se s výškou klikatí, tmavší až `cleftDark`, široká podíl `cleft`
 * bloku; asi podíl `weakCleft` z nich je slabých a bloky u nich splývají) dělí skálu na zaoblené
 * bloky různé šířky, každý jinak světlý (± `tint`). Pilíř se láme na nepravidelné lomové plochy velké ≈ `facetM` (širší než vysoké), každá
 * jinak světlá (± `facetTint`) a jinak natočená (`CLIFF_BUMP`), na části jejich hran pukliny
 * (tmavší až `crackDark`, široké podíl `crack` lomové plochy). Vodorovné lavice průměrně `bedM`
 * vysoké (spára se vlní o `bedWaveM`, tloušťka 0,3–1,7×) se liší barvou (± `bedTint`, vrstvy
 * horniny) a horní hrana lavice je světlejší (až `rimLight`) – bez čar spár, ty by z čela udělaly
 * zeď. Jen výpočet, žádný sampler navíc.
 */
export const CLIFF_JOINTS = {
  pillarM: 11,
  pillarWaveM: 6,
  weakCleft: 0.4,
  cleft: 0.08,
  cleftDark: 0.3,
  tint: 0.07,
  facetM: 12,
  facetTint: 0.08,
  crack: 0.05,
  crackDark: 0.3,
  bedM: 7,
  bedWaveM: 5,
  bedTint: 0.07,
  rimLight: 0.12,
} as const;

/**
 * Plastický reliéf skály bez změny výšek (landscape.md – Sráz je skála, vzhled; návrh Clauda):
 * normála osvětlení se na skále mění podle `CLIFF_JOINTS` – blok je zaoblený (vystupuje až o
 * `pillarDepthM`, každý jinak – jedna strana ke světlu, druhá ve stínu; velké tvary jsou
 * v geometrii, steep-relief.ts), lomová plocha natočená
 * (sklon až ± `facetTilt`), horní hrana lavice zaoblená (podíl `rim` lavice, normála k obloze),
 * spodek podříznutý (`undercut`, normála dolů), hloubka až `depthM` (každá lavice jinak), lavice se
 * trochu naklání (± `lean`) a povrch je drsný (hrbolky ≈ `roughM`, sklon až ± `rough`). Drobný
 * reliéf (lavice, hrbolky, pukliny) slábne, když je pixel větší než `fadeM` (m – z dálky by se
 * třpytil); pilíře a lomové plochy zůstávají. Pick, stavby i cesty dál stojí na stejných výškách.
 */
export const CLIFF_BUMP = {
  pillarDepthM: 1.2,
  facetTilt: 0.42,
  depthM: 0.5,
  rim: 0.2,
  undercut: 0.12,
  lean: 0.25,
  roughM: 1.7,
  rough: 0.2,
  fadeM: [0.6, 2.0],
} as const;

/**
 * Světlo na skále (landscape.md – Sráz je skála, vzhled; návrh Clauda): obloha scény je polokoule
 * se zemí 0,32 a slunce svítí jen z jedné strany, takže čelo odvrácené od slunce dostalo ≈ třetinu
 * světla roviny a skála byla skoro černá. Ve skutečnosti drsnou skálu osvítí obloha nad ní i světlo
 * odražené z údolí – normála osvětlení se na skále ohne k obloze o `lift` (s denní dobou a ročním
 * obdobím se mění jako ostatní světlo; čelo ke slunci zůstane skoro stejné).
 */
export const CLIFF_LIGHT = { lift: 0.85 } as const;

/**
 * Římsy a odpočívadla (landscape.md – Sráz je skála, vzhled; návrh Clauda): na méně strmé části
 * skály (normála `y` od `from`, plně `to`) prosvítá na horních hranách některých lavic a místy
 * podle šumu tráva se sutí (vrstvy `grass` a `rocky` shora, nejvýš podíl `share`) – patří k zemi,
 * takže je roční období mění jako louku. Stromy a keře na srázu dál nejsou (vrstva překážek).
 */
export const CLIFF_LEDGE = { from: 0.15, to: 0.5, share: 0.75 } as const;

const n3 = (v: number): string => v.toFixed(3);

/** Tělo `cliffPattern` – vzor v rovině čela (`u` podél, `y` výška). */
function cliffPatternBody(language: 'glsl' | 'wgsl'): string {
  const J = CLIFF_JOINTS;
  const B = CLIFF_BUMP;
  const L = CLIFF_ROCK_LOOK;
  const glsl = language === 'glsl';
  const [f, v2] = glsl ? ['float', 'vec2'] : ['let', 'vec2f'];
  const [mf, mv2] = glsl ? ['float', 'vec2'] : ['var', 'var'];
  const loop = (v: string): string =>
    glsl ? `for (int ${v} = -1; ${v} <= 1; ${v}++)` : `for (var ${v} = -1; ${v} <= 1; ${v}++)`;
  const fl = (v: string): string => (glsl ? `float(${v})` : `f32(${v})`);
  const e = 0.3 * B.roughM;
  return [
    // pilíře: svislá rozsedlina se s výškou klikatí, pilíř zaoblený
    `${f} pu = u + ${n3(J.pillarWaveM)} * (2.0 * cliffNoise(${v2}(u * 0.02, y * 0.012)) - 1.0) + ${n3(J.pillarWaveM * 0.35)} * (2.0 * cliffNoise(${v2}(u * 0.07, y * 0.03) + 5.0) - 1.0);`,
    `${f} pillarF = pu / ${n3(J.pillarM)};`,
    `${f} pillar = floor(pillarF);`,
    `${f} ps = pillarF - pillar;`,
    `${f} hp = cliffHash(${v2}(pillar, 3.7));`,
    // síla rozsedliny na bližší hraně pilíře – slabá rozsedlina pilíře spojí
    `${f} cs = smoothstep(${n3(J.weakCleft - 0.2)}, ${n3(J.weakCleft + 0.2)}, cliffHash(${v2}(pillar + step(0.5, ps), 5.1)));`,
    `${f} cleft = cs * (1.0 - smoothstep(0.0, ${n3(J.cleft)}, min(ps, 1.0 - ps)));`,
    `${f} pillarAmp = (0.4 + 0.6 * hp) * mix(1.0, cs, 1.0 - smoothstep(0.0, 0.35, min(ps, 1.0 - ps)));`,
    // lomové plochy: buňky kolem náhodných bodů (širší než vysoké), hrana = puklina
    `${letVec2(glsl)} fg = ${v2}(u, y * 1.6) / ${n3(J.facetM)};`,
    `${letVec2(glsl)} fi = floor(fg);`,
    `${letVec2(glsl)} ff = fg - fi;`,
    `${mf} d1 = 8.0;`,
    `${mf} d2 = 8.0;`,
    `${mv2} cell = fi;`,
    `${loop('j')} { ${loop('i')} {`,
    `  ${letVec2(glsl)} o = ${v2}(${fl('i')}, ${fl('j')});`,
    `  ${letVec2(glsl)} pt = o + ${v2}(cliffHash(fi + o), cliffHash(fi + o + 19.1)) - ff;`,
    `  ${f} d = dot(pt, pt);`,
    '  if (d < d1) { d2 = d1; d1 = d; cell = fi + o; } else if (d < d2) { d2 = d; }',
    '} }',
    `${f} crack = (1.0 - smoothstep(0.0, ${n3(J.crack)}, sqrt(d2) - sqrt(d1))) * smoothstep(0.4, 0.7, cliffNoise(${v2}(u, y) * 0.15 + 9.0));`,
    `${f} hf = cliffHash(cell + 3.3);`,
    `${f} hg = cliffHash(cell + 7.7);`,
    // lavice: spára se vlní podél stěny, tloušťka lavic se mění (vlny výšky, derivace > 0,3)
    `${f} yw = y + ${n3(J.bedWaveM)} * (2.0 * cliffNoise(${v2}(u * 0.02, y * 0.015)) - 1.0);`,
    `${f} bedF = (yw + 1.2 * sin(yw * 0.29) + 0.5 * sin(yw * 0.71 + 1.3)) / ${n3(J.bedM)};`,
    `${f} bed = floor(bedF);`,
    `${f} t = bedF - bed;`,
    `${f} hb = cliffHash(${v2}(bed, 7.3));`,
    `${f} hd = cliffHash(${v2}(bed, pillar));`,
    `${f} q = max(t - ${n3(1 - B.rim)}, 0.0) / ${n3(B.rim)};`,
    `${f} r = max(${n3(B.undercut)} - t, 0.0) / ${n3(B.undercut)};`,
    `${f} streak = cliffNoise(${v2}(u * 0.5, y * 0.03));`,
    `${f} light = (${n3(1 - J.bedTint)} + ${n3(2 * J.bedTint)} * hb) * (${n3(1 - J.tint)} + ${n3(2 * J.tint)} * hp) * (${n3(1 - J.facetTint)} + ${n3(2 * J.facetTint)} * hf) * (1.0 + ${n3(J.rimLight)} * q * hd * fade) * (1.0 - ${n3(J.crackDark)} * crack * fade) * (1.0 - ${n3(J.cleftDark)} * cleft) * (${n3(1 - L.patch)} + ${n3(2 * L.patch)} * cliffNoise(${v2}(u, y) / ${n3(L.patchM)})) * (1.0 - ${n3(L.streakDark)} * streak * streak);`,
    // drsnost: hrbolky ze šumu (rozdíly o 0,3 velikosti hrbolku)
    `${f} rough0 = cliffNoise(${v2}(u, y * 1.4) / ${n3(B.roughM)});`,
    `${f} roughU = cliffNoise(${v2}(u + ${n3(e)}, y * 1.4) / ${n3(B.roughM)}) - rough0;`,
    `${f} roughY = cliffNoise(${v2}(u, y * 1.4 + ${n3(e)}) / ${n3(B.roughM)}) - rough0;`,
    `${f} dhdu = ${n3((Math.PI * B.pillarDepthM) / J.pillarM)} * pillarAmp * cos(3.14159 * ps) + ${n3(B.facetTilt)} * (2.0 * hf - 1.0) + fade * ${n3(B.rough / 0.3)} * roughU;`,
    `${f} dhdy = ${n3(B.facetTilt)} * (2.0 * hg - 1.0) + fade * (${n3((2 * B.depthM) / J.bedM)} * hd * (r / ${n3(B.undercut)} - q / ${n3(B.rim)}) + ${n3(B.rough / 0.3)} * roughY) + ${n3(B.lean)} * (hb - 0.5);`,
  ].join('\n  ');
}

/** Deklarace neměnné `vec2` (GLSL typ, WGSL `let`). */
function letVec2(glsl: boolean): string {
  return glsl ? 'vec2' : 'let';
}

/** Pomocné funkce skály (GLSL) – patří do definic fragment shaderu terénu. */
export const CLIFF_HELPERS_GLSL = `float cliffHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float cliffNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cliffHash(i), cliffHash(i + vec2(1.0, 0.0)), f.x), mix(cliffHash(i + vec2(0.0, 1.0)), cliffHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 cliffPattern(float u, float y, float fade) {
  ${cliffPatternBody('glsl')}
  return vec4(light, dhdu, dhdy, q * hd);
}`;

/** Pomocné funkce skály (WGSL). */
export const CLIFF_HELPERS_WGSL = `fn cliffHash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}
fn cliffNoise(p: vec2f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cliffHash(i), cliffHash(i + vec2f(1.0, 0.0)), f.x), mix(cliffHash(i + vec2f(0.0, 1.0)), cliffHash(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn cliffPattern(u: f32, y: f32, fade: f32) -> vec4f {
  ${cliffPatternBody('wgsl')}
  return vec4f(light, dhdu, dhdy, q * hd);
}`;

/**
 * Skála na strmé ploše (`CLIFF_FACE`) – po `terrainLayersCode` (potřebuje `terrainFaceN`,
 * `terrainSide`, `terrainPos`, `normalW` a derivace); dává `terrainCliff` (podíl skály),
 * `terrainCliffColor`, `terrainCliffBump` (sklon reliéfu pro normálu – `terrainCliffLightCode`),
 * římsy `terrainLedge` / `terrainLedgeColor` a suť pod hranou `terrainScree` /
 * `terrainScreeColor` (obojí patří k zemi – míchá se před ročním obdobím). Textury jen přes
 * gradient (v podmínce derivace nejsou) – `cliffRock` a vrstvy `grass` (`layer0`) a `rocky`
 * (`layer10`), žádný sampler navíc.
 */
export function terrainCliffCode(language: 'glsl' | 'wgsl'): string {
  const { full, none, repeatM } = CLIFF_FACE;
  const E = CLIFF_EDGE;
  const L = CLIFF_ROCK_LOOK;
  const G = CLIFF_LEDGE;
  const [fadeFrom, fadeTo] = CLIFF_BUMP.fadeM;
  const glsl = language === 'glsl';
  const [f, v2, v3, v4] = glsl
    ? ['float', 'vec2', 'vec3', 'vec4']
    : ['let', 'vec2f', 'vec3f', 'vec4f'];
  const [lv2, lv3, lv4] = glsl ? ['vec2', 'vec3', 'vec4'] : ['let', 'let', 'let'];
  const [mf, mv3, mv4] = glsl ? ['float', 'vec3', 'vec4'] : ['var', 'var', 'var'];
  const rock = glsl ? 'cliffRock' : 'cliffRock, cliffRockSampler';
  const layer = (i: number, repeat: string): string =>
    glsl
      ? `layer${i}, terrainXz, terrainDx, terrainDy, ${repeat}`
      : `layer${i}, layer${i}Sampler, terrainXz, terrainDx, terrainDy, uniforms.${repeat}`;
  // tráva se sutí – římsy i suť pod hranou
  const grassScree = `0.6 * terrainLayer(${layer(0, 'layerRepeatA.x')}) + 0.4 * terrainLayer(${layer(10, 'layerRepeatC.w')})`;
  return [
    `${f} terrainSteepY = min(abs(terrainFaceN.y), abs(normalW.y));`,
    `${f} terrainEdgeNoise = 0.65 * cliffNoise(terrainXz / ${n3(E.noiseM)}) + 0.35 * cliffNoise(terrainXz / ${n3(E.noiseM * 0.37)} + 11.0);`,
    `${f} terrainCliff = 1.0 - smoothstep(${n3(full)}, ${n3(none)} + ${n3(E.reach - none)} * terrainEdgeNoise, terrainSteepY);`,
    `${mv3} terrainCliffColor = ${v3}(0.0);`,
    `${mv3} terrainCliffBump = ${v3}(0.0);`,
    `${mf} terrainLedge = 0.0;`,
    'if (terrainCliff > 0.0) {',
    `  ${lv3} crTex = terrainSideLayer(${rock}, terrainPos, terrainPdx, terrainPdy, terrainSide.xy, ${repeatM.toFixed(1)});`,
    `  ${f} crFade = 1.0 - smoothstep(${n3(fadeFrom)}, ${n3(fadeTo)}, max(length(terrainPdx), length(terrainPdy)));`,
    `  ${mv4} crA = ${v4}(0.0);`,
    `  ${mv4} crB = ${v4}(0.0);`,
    '  if (terrainSide.x > 0.0) { crA = cliffPattern(terrainPos.z, terrainPos.y, crFade); }',
    '  if (terrainSide.y > 0.0) { crB = cliffPattern(terrainPos.x, terrainPos.y, crFade); }',
    `  ${lv4} crP = crA * terrainSide.x + crB * terrainSide.y;`,
    `  terrainCliffBump = -${v3}(crB.y * terrainSide.y, crP.z, crA.y * terrainSide.x);`,
    `  ${lv2} crFace = ${v2}(terrainPos.x + 0.7 * terrainPos.y, terrainPos.z - 0.4 * terrainPos.y);`,
    `  ${f} crLum = dot(crTex, ${v3}(0.3, 0.59, 0.11));`,
    `  terrainCliffColor = mix(crTex, crLum * ${v3}(1.03, 1.0, 0.94), ${n3(L.grey)}) * (${n3(L.gain)} * crP.x);`,
    `  terrainCliffColor = mix(terrainCliffColor, ${v3}(0.72, 0.73, 0.64), ${n3(L.lichen)} * smoothstep(0.55, 0.8, cliffNoise(crFace * 0.2 + 13.0)));`,
    `  ${f} crGentle = smoothstep(${n3(G.from)}, ${n3(G.to)}, abs(terrainFaceN.y));`,
    `  terrainCliffColor = mix(terrainCliffColor, terrainCliffColor * ${v3}(0.55, 0.75, 0.45), ${n3(L.moss)} * crGentle * smoothstep(0.45, 0.75, cliffNoise(crFace * 0.12 + 5.0)));`,
    `  terrainLedge = terrainCliff * ${n3(G.share)} * crGentle * max(smoothstep(0.3, 0.8, crP.w), smoothstep(0.6, 0.8, cliffNoise(terrainXz * 0.15 + 21.0)));`,
    '}',
    `${f} terrainScree = (1.0 - terrainCliff) * ${n3(E.scree)} * smoothstep(0.4, 0.7, cliffNoise(terrainXz / ${n3(E.noiseM * 0.6)} + 31.0)) * (1.0 - smoothstep(${n3(none)}, ${n3(E.screeTo)}, terrainSteepY));`,
    `${mv3} terrainScreeColor = ${v3}(0.0);`,
    `if (terrainScree + terrainLedge > 0.0) { terrainScreeColor = ${grassScree}; }`,
  ].join('\n');
}

/**
 * Normála osvětlení na skále (`CUSTOM_FRAGMENT_BEFORE_LIGHTS` – po barvě, před světly): reliéf
 * pilířů a lavic (`CLIFF_BUMP`) a ohnutí k obloze (`CLIFF_LIGHT`), podle podílu skály.
 */
export function terrainCliffLightCode(language: 'glsl' | 'wgsl'): string {
  const v3 = language === 'glsl' ? 'vec3' : 'vec3f';
  return `normalW = normalize(normalW + terrainCliff * (terrainCliffBump + ${v3}(0.0, ${n3(CLIFF_LIGHT.lift)}, 0.0)));`;
}

/**
 * Součet vrstev vážený splat texturami (`terrainColor`) – jen vrstvy s vahou > 0. Předpokládá
 * proměnné `terrainXz`, `terrainPos` (poloha ve světě), `wA`, `wB`, `wC` a uniformy
 * `layerRepeatA–C`; derivace `terrainXz` a `terrainPos` se spočtou tady, mimo podmínky
 * (v nerovnoměrném toku je GPU spočítat neumí). `terrainSide` = váhy boční roviny x–y, z–y
 * (ostřejší než podle normály – většinou stačí jedno čtení) a podíl bočního mapování.
 */
export function terrainLayersCode(language: 'glsl' | 'wgsl'): string {
  const { full, none } = STEEP_NORMAL_Y;
  if (language === 'glsl') {
    return [
      'vec2 terrainDx = dFdx(terrainXz);',
      'vec2 terrainDy = dFdy(terrainXz);',
      'vec3 terrainPdx = dFdx(terrainPos);',
      'vec3 terrainPdy = dFdy(terrainPos);',
      'vec3 terrainCross = cross(terrainPdx, terrainPdy);',
      'vec3 terrainFaceN = length(terrainCross) > 1e-8 ? normalize(terrainCross) : vec3(0.0, 1.0, 0.0);',
      'vec2 terrainSideW = terrainFaceN.xz * terrainFaceN.xz;',
      'terrainSideW = clamp((terrainSideW / max(terrainSideW.x + terrainSideW.y, 1e-6) - 0.2) / 0.6, 0.0, 1.0);',
      'terrainSideW /= max(terrainSideW.x + terrainSideW.y, 1e-6);',
      `vec3 terrainSide = vec3(terrainSideW, 1.0 - smoothstep(${full.toFixed(2)}, ${none.toFixed(2)}, abs(terrainFaceN.y)));`,
      'vec3 terrainColor = vec3(0.0);',
      ...TERRAIN_LAYER_SLOTS.map(({ weight, repeat, steep }, i) =>
        steep
          ? `if (${weight} > 0.0) { terrainColor += terrainSteepLayer(layer${i}, terrainXz, terrainDx, terrainDy, terrainPos, terrainPdx, terrainPdy, terrainSide, ${repeat}) * ${weight}; }`
          : `if (${weight} > 0.0) { terrainColor += terrainLayer(layer${i}, terrainXz, terrainDx, terrainDy, ${repeat}) * ${weight}; }`,
      ),
    ].join('\n');
  }
  return [
    'let terrainDx = dpdx(terrainXz);',
    'let terrainDy = dpdy(terrainXz);',
    'let terrainPdx = dpdx(terrainPos);',
    'let terrainPdy = dpdy(terrainPos);',
    'let terrainCross = cross(terrainPdx, terrainPdy);',
    'let terrainFaceN = select(vec3f(0.0, 1.0, 0.0), normalize(terrainCross), length(terrainCross) > 1e-8);',
    'var terrainSideW = terrainFaceN.xz * terrainFaceN.xz;',
    'terrainSideW = clamp((terrainSideW / max(terrainSideW.x + terrainSideW.y, 1e-6) - 0.2) / 0.6, vec2f(0.0), vec2f(1.0));',
    'terrainSideW /= max(terrainSideW.x + terrainSideW.y, 1e-6);',
    `let terrainSide = vec3f(terrainSideW, 1.0 - smoothstep(${full.toFixed(2)}, ${none.toFixed(2)}, abs(terrainFaceN.y)));`,
    'var terrainColor = vec3f(0.0);',
    ...TERRAIN_LAYER_SLOTS.map(({ weight, repeat, steep }, i) =>
      steep
        ? `if (${weight} > 0.0) { terrainColor += terrainSteepLayer(layer${i}, layer${i}Sampler, terrainXz, terrainDx, terrainDy, terrainPos, terrainPdx, terrainPdy, terrainSide, uniforms.${repeat}) * ${weight}; }`
        : `if (${weight} > 0.0) { terrainColor += terrainLayer(layer${i}, layer${i}Sampler, terrainXz, terrainDx, terrainDy, uniforms.${repeat}) * ${weight}; }`,
    ),
  ].join('\n');
}
