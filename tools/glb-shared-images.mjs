#!/usr/bin/env node
// Sdílené obrázky modelů: obrázek, který je bajtově stejný vložený ve víc GLB v
// apps/web/public/models (atlasy obydlí a řemesel, textury stromů z 0 A.D.…), vytáhne do společné
// složky models/shared/ pod jménem s otiskem obsahu (`atlas-<sha256 12 znaků>.jpg`) a v GLB ho
// nahradí odkazem glTF `uri` (`../shared/…`). Prohlížeč pak obrázek stáhne jednou (dlouhá cache
// díky otisku ve jménu – next.config.ts) a scéna ho na GPU nahraje jednou (gltf-shared-images.ts).
//
// Přepíše jen JSON a binární blok GLB: data ostatních bufferView (geometrie, animace) zůstanou
// bajtově stejná, jen se posunou k sobě (začátek každého zarovnaný na 4 B), JSON se změní jen
// v obrázcích, bufferViews, délce bufferu a indexech bufferView v accessorech. Každý přepsaný
// soubor se před zápisem ověří proti původnímu.
//
// Idempotentní: druhé spuštění nic nemění. Obrázek, který už ve složce shared je, se vytáhne
// i z jediného GLB (např. po novém exportu z Blenderu). Soubory ve shared, na které už žádný GLB
// neodkazuje, smaže a LICENSES.md ve shared vygeneruje znovu.
//
// Spuštění (po každém exportu modelů z tools/blender):
//   npm run models:shared-images             – přepíše GLB, zapíše shared/
//   npm run models:shared-images -- --check  – jen ověří, že není co dělat (jinak kód 1)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as prettier from 'prettier';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = path.join(ROOT, 'apps/web/public/models');
const SHARED_DIR = 'shared';
const SHARED = path.join(MODELS, SHARED_DIR);
const URI_PREFIX = `../${SHARED_DIR}/`;
const HASH_LENGTH = 12;
const SHARED_FILE = new RegExp(`^([a-z0-9-]+)-([0-9a-f]{${HASH_LENGTH}})\\.(jpg|png|webp)$`);
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MIME_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Licence vytažených obrázků podle složky modelů, ze kterých pochází (podrobnosti v LICENSES.md
// té složky). Nová složka se sdíleným obrázkem = doplnit sem, jinak skript skončí chybou.
const BY_SA_0AD = 'CC BY-SA 3.0, Wildfire Games (0 A.D.)';
const LICENSE_BY_FOLDER = {
  crafts: BY_SA_0AD,
  decor: BY_SA_0AD,
  dwellings: BY_SA_0AD,
  fauna: BY_SA_0AD,
  pen: BY_SA_0AD,
  roads: BY_SA_0AD,
  sacred: BY_SA_0AD,
  trees: BY_SA_0AD,
};

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const check = process.argv.includes('--check');

function align4(n) {
  return (n + 3) & ~3;
}

function sha(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH);
}

function slug(name) {
  const base = (name ?? '')
    .replace(/\.(dds|png|jpe?g|tga|webp)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'image';
}

function listGlbs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full !== SHARED) out.push(...listGlbs(full));
    } else if (entry.name.endsWith('.glb')) out.push(full);
  }
  return out.sort();
}

function parseGlb(file, buf = fs.readFileSync(file)) {
  if (buf.readUInt32LE(0) !== GLB_MAGIC || buf.readUInt32LE(4) !== 2)
    throw new Error(`${file}: není GLB 2.0`);
  if (buf.readUInt32LE(8) !== buf.length) throw new Error(`${file}: délka v hlavičce nesedí`);
  let offset = 12;
  let json;
  let bin = null;
  while (offset < buf.length) {
    const length = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === CHUNK_JSON && json === undefined) json = JSON.parse(data.toString('utf8'));
    else if (type === CHUNK_BIN && bin === null && json !== undefined) bin = data;
    else throw new Error(`${file}: nečekaný blok GLB (typ ${type.toString(16)})`);
    offset += 8 + length;
  }
  if (json === undefined) throw new Error(`${file}: GLB bez JSON`);
  return { json, bin };
}

function viewBytes(json, bin, index) {
  const view = json.bufferViews[index];
  if (view.buffer !== 0 || !bin) throw new Error(`bufferView ${index} mimo binární blok GLB`);
  const start = view.byteOffset ?? 0;
  return bin.subarray(start, start + view.byteLength);
}

/** Všechna místa JSON, kde je klíč `bufferView` (kvůli kontrole, že je přečíslujeme všechna). */
function countBufferViewRefs(value) {
  if (Array.isArray(value)) return value.reduce((n, v) => n + countBufferViewRefs(v), 0);
  if (value && typeof value === 'object')
    return Object.entries(value).reduce(
      (n, [key, v]) => n + (key === 'bufferView' ? 1 : 0) + countBufferViewRefs(v),
      0,
    );
  return 0;
}

function buildGlb(json, bin) {
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonChunk = Buffer.alloc(align4(jsonBytes.length), 0x20);
  jsonBytes.copy(jsonChunk);
  let total = 12 + 8 + jsonChunk.length;
  let binChunk = null;
  if (bin) {
    binChunk = Buffer.alloc(align4(bin.length));
    bin.copy(binChunk);
    total += 8 + binChunk.length;
  }
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const chunkHeader = (length, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(length, 0);
    h.writeUInt32LE(type, 4);
    return h;
  };
  const out = [header, chunkHeader(jsonChunk.length, CHUNK_JSON), jsonChunk];
  if (binChunk) out.push(chunkHeader(binChunk.length, CHUNK_BIN), binChunk);
  return Buffer.concat(out);
}

/**
 * GLB bez vytažených obrázků: obrázky dostanou `uri`, jejich bufferView zmizí, ostatní se
 * přesunou k sobě v původním pořadí a indexy bufferView v accessorech se přečíslují.
 */
function extractImages(file, json, bin, uriByImage) {
  const handled =
    (json.accessors ?? []).reduce(
      (n, a) => n + (a.bufferView !== undefined ? 1 : 0) + (a.sparse ? 2 : 0),
      0,
    ) + (json.images ?? []).filter((i) => i.bufferView !== undefined).length;
  if (countBufferViewRefs(json) !== handled)
    throw new Error(`${file}: bufferView je i jinde než v accessorech a obrázcích – neumím`);

  const removed = new Set();
  for (const [index] of uriByImage) removed.add(json.images[index].bufferView);
  const usedElsewhere = new Set();
  for (const a of json.accessors ?? []) {
    if (a.bufferView !== undefined) usedElsewhere.add(a.bufferView);
    if (a.sparse) usedElsewhere.add(a.sparse.indices.bufferView).add(a.sparse.values.bufferView);
  }
  (json.images ?? []).forEach((image, index) => {
    if (image.bufferView !== undefined && !uriByImage.has(index))
      usedElsewhere.add(image.bufferView);
  });
  for (const view of removed)
    if (usedElsewhere.has(view)) throw new Error(`${file}: bufferView ${view} sdílí i jiná data`);

  // zbylé bufferView v pořadí podle polohy v bloku, překryv neumíme
  const kept = json.bufferViews
    .map((view, index) => ({ view, index }))
    .filter(({ index }) => !removed.has(index))
    .sort((a, b) => (a.view.byteOffset ?? 0) - (b.view.byteOffset ?? 0) || a.index - b.index);
  for (let i = 1; i < kept.length; i++) {
    const prev = kept[i - 1].view;
    if ((prev.byteOffset ?? 0) + prev.byteLength > (kept[i].view.byteOffset ?? 0))
      throw new Error(`${file}: bufferView se překrývají – neumím`);
  }

  const newIndex = new Map();
  const newViews = [];
  json.bufferViews.forEach((view, index) => {
    if (removed.has(index)) return;
    newIndex.set(index, newViews.length);
    newViews.push({ ...view });
  });
  const chunks = [];
  let offset = 0;
  for (const { view, index } of kept) {
    const start = align4(offset);
    if (start > offset) chunks.push(Buffer.alloc(start - offset));
    chunks.push(viewBytes(json, bin, index));
    const target = newViews[newIndex.get(index)];
    if (start === 0 && view.byteOffset === undefined) delete target.byteOffset;
    else target.byteOffset = start;
    offset = start + view.byteLength;
  }
  const newBin = Buffer.concat(chunks);

  const out = { ...json, bufferViews: newViews };
  out.accessors = (json.accessors ?? []).map((a) => {
    const copy = { ...a };
    if (a.bufferView !== undefined) copy.bufferView = newIndex.get(a.bufferView);
    if (a.sparse) {
      copy.sparse = {
        ...a.sparse,
        indices: { ...a.sparse.indices, bufferView: newIndex.get(a.sparse.indices.bufferView) },
        values: { ...a.sparse.values, bufferView: newIndex.get(a.sparse.values.bufferView) },
      };
    }
    return copy;
  });
  if (!json.accessors) delete out.accessors;
  out.images = json.images.map((image, index) => {
    const uri = uriByImage.get(index);
    const copy = {};
    for (const [key, value] of Object.entries(image)) {
      if (key === 'bufferView') {
        if (uri) copy.uri = uri;
        else copy.bufferView = newIndex.get(value);
      } else copy[key] = value;
    }
    return copy;
  });
  if (newViews.length === 0) throw new Error(`${file}: po vytažení obrázků by zbyl prázdný buffer`);
  out.buffers = [{ ...json.buffers[0], byteLength: newBin.length }];
  return { json: out, bin: newBin, newIndex };
}

/** Ověří přepsaný GLB proti původnímu – jinak vyhodí chybu a nic se nezapíše. */
function verify(file, before, after, uriByImage, filesByUri) {
  const { json, bin } = parseGlb(file, after);
  const map = (index) => {
    const mapped = before.newIndex.get(index);
    if (mapped === undefined) throw new Error(`${file}: ztracený bufferView ${index}`);
    return mapped;
  };
  before.json.bufferViews.forEach((view, index) => {
    if (!before.newIndex.has(index)) return;
    const a = viewBytes(before.json, before.bin, index);
    const b = viewBytes(json, bin, map(index));
    if (!a.equals(b)) throw new Error(`${file}: data bufferView ${index} se změnila`);
    const target = json.bufferViews[map(index)];
    if ((target.byteOffset ?? 0) % 4 !== 0) throw new Error(`${file}: nezarovnaný bufferView`);
    for (const key of ['byteStride', 'target'])
      if (view[key] !== target[key]) throw new Error(`${file}: změněný ${key} bufferView`);
  });
  before.json.images.forEach((image, index) => {
    const uri = uriByImage.get(index);
    const now = json.images[index];
    if (now.name !== image.name || now.mimeType !== image.mimeType)
      throw new Error(`${file}: změněný obrázek ${index}`);
    if (uri) {
      const original = viewBytes(before.json, before.bin, image.bufferView);
      if (now.uri !== uri || !filesByUri.get(uri)?.equals(original))
        throw new Error(`${file}: vytažený obrázek ${index} nesedí`);
    }
  });
  // vše ostatní v JSON beze změny (accessory jen s přečíslovaným bufferView)
  const strip = (j, remap) => {
    const copy = { ...j, images: undefined, bufferViews: undefined, buffers: undefined };
    copy.accessors = (j.accessors ?? []).map((a) => ({
      ...a,
      bufferView: a.bufferView === undefined ? undefined : remap(a.bufferView),
      sparse: a.sparse
        ? {
            ...a.sparse,
            indices: { ...a.sparse.indices, bufferView: remap(a.sparse.indices.bufferView) },
            values: { ...a.sparse.values, bufferView: remap(a.sparse.values.bufferView) },
          }
        : undefined,
    }));
    return JSON.stringify(copy);
  };
  if (strip(before.json, map) !== strip(json, (i) => i))
    throw new Error(`${file}: JSON se změnil i mimo obrázky a bufferView`);
}

async function main() {
  const glbs = listGlbs(MODELS);
  const existing = new Map(); // otisk → jméno souboru ve shared
  if (fs.existsSync(SHARED)) {
    for (const name of fs.readdirSync(SHARED)) {
      const match = SHARED_FILE.exec(name);
      if (match) existing.set(match[2], name);
    }
  }

  // obrázky všech GLB podle otisku: vložené (bufferView) i už odkazované (uri do shared)
  const parsed = new Map();
  const images = new Map(); // otisk → { bytes, mimeType, names, embedded: [{file, index}], linked: [file] }
  const entry = (hash) => {
    let e = images.get(hash);
    if (!e)
      images.set(
        hash,
        (e = { bytes: null, mimeType: null, names: new Set(), embedded: [], linked: [] }),
      );
    return e;
  };
  for (const file of glbs) {
    const glb = parseGlb(file);
    parsed.set(file, glb);
    (glb.json.images ?? []).forEach((image, index) => {
      if (image.bufferView !== undefined) {
        const bytes = viewBytes(glb.json, glb.bin, image.bufferView);
        const e = entry(sha(bytes));
        e.bytes = bytes;
        e.mimeType = image.mimeType;
        e.names.add(slug(image.name));
        e.embedded.push({ file, index });
      } else if (image.uri?.startsWith(URI_PREFIX)) {
        const name = image.uri.slice(URI_PREFIX.length);
        const match = SHARED_FILE.exec(name);
        if (!match || !fs.existsSync(path.join(SHARED, name)))
          throw new Error(`${file}: obrázek ${image.uri} ve shared chybí`);
        const e = entry(match[2]);
        e.names.add(match[1]);
        e.linked.push(file);
      }
    });
  }

  // co vytáhnout: obrázek ve víc GLB, nebo už ve shared (nový export téhož atlasu)
  const fileOf = new Map(); // otisk → jméno souboru ve shared
  for (const [hash, e] of images) {
    const users = new Set([...e.embedded.map((x) => x.file), ...e.linked]);
    if (users.size < 2 && !existing.has(hash)) continue;
    if (existing.has(hash)) {
      fileOf.set(hash, existing.get(hash));
      continue;
    }
    const ext = EXTENSIONS[e.mimeType];
    if (!ext) throw new Error(`obrázek ${hash}: nepodporovaný typ ${e.mimeType}`);
    fileOf.set(hash, `${[...e.names].sort()[0]}-${hash}.${ext}`);
  }

  const changes = [];
  const filesByUri = new Map();
  for (const [hash, name] of fileOf) {
    const target = path.join(SHARED, name);
    const e = images.get(hash);
    if (e.bytes) {
      if (MIME_TYPES[name.split('.').pop()] !== e.mimeType)
        throw new Error(`${name}: přípona nesedí k ${e.mimeType}`);
      filesByUri.set(URI_PREFIX + name, e.bytes);
      if (!fs.existsSync(target)) changes.push({ kind: 'image', target, bytes: e.bytes });
      else if (sha(fs.readFileSync(target)) !== hash)
        throw new Error(`${name}: obsah nesedí k otisku`);
    }
  }

  let savedBytes = 0;
  for (const [file, glb] of parsed) {
    const uriByImage = new Map();
    (glb.json.images ?? []).forEach((image, index) => {
      if (image.bufferView === undefined) return;
      const hash = sha(viewBytes(glb.json, glb.bin, image.bufferView));
      if (fileOf.has(hash)) uriByImage.set(index, URI_PREFIX + fileOf.get(hash));
    });
    if (uriByImage.size === 0) continue;
    const result = extractImages(file, glb.json, glb.bin, uriByImage);
    const bytes = buildGlb(result.json, result.bin);
    verify(file, { ...glb, newIndex: result.newIndex }, bytes, uriByImage, filesByUri);
    savedBytes += fs.statSync(file).size - bytes.length;
    changes.push({ kind: 'glb', target: file, bytes });
  }

  // soubory ve shared, na které po běhu nic neodkazuje
  const referenced = new Set(fileOf.values());
  for (const name of existing.values())
    if (!referenced.has(name)) changes.push({ kind: 'orphan', target: path.join(SHARED, name) });

  const licenses = await licensesMarkdown(fileOf, images, referenced);
  const licensesPath = path.join(SHARED, 'LICENSES.md');
  const currentLicenses = fs.existsSync(licensesPath) ? fs.readFileSync(licensesPath, 'utf8') : '';
  if (referenced.size > 0 && currentLicenses !== licenses)
    changes.push({ kind: 'licenses', target: licensesPath, bytes: Buffer.from(licenses) });

  const rel = (p) => path.relative(ROOT, p);
  if (changes.length === 0) {
    console.log('Sdílené obrázky modelů: beze změny.');
    return;
  }
  for (const c of changes) console.log(`${c.kind.padEnd(8)} ${rel(c.target)}`);
  if (check) {
    console.error(
      `Sdílené obrázky modelů: ${changes.length} změn – spusť npm run models:shared-images.`,
    );
    process.exit(1);
  }
  fs.mkdirSync(SHARED, { recursive: true });
  for (const c of changes) {
    if (c.kind === 'orphan') fs.rmSync(c.target);
    else fs.writeFileSync(c.target, c.bytes);
  }
  console.log(
    `Sdílené obrázky modelů: ${changes.filter((c) => c.kind === 'glb').length} GLB přepsáno, ` +
      `o ${(savedBytes / 1048576).toFixed(1)} MB menší; ve shared ${referenced.size} obrázků.`,
  );
}

/** Odkaz na licence složky: její LICENSES.md / LICENSE.md, jinak sekce v models/LICENSES.md. */
function licenseLink(folder) {
  for (const name of ['LICENSES.md', 'LICENSE.md'])
    if (fs.existsSync(path.join(MODELS, folder, name)))
      return `[${folder}/${name}](../${folder}/${name})`;
  return `[LICENSES.md – ${folder}/](../LICENSES.md)`;
}

async function licensesMarkdown(fileOf, images, referenced) {
  const rows = [];
  for (const [hash, name] of [...fileOf].sort((a, b) => a[1].localeCompare(b[1]))) {
    if (!referenced.has(name)) continue;
    const e = images.get(hash);
    const models = [...new Set([...e.embedded.map((x) => x.file), ...e.linked])]
      .map((f) => path.relative(MODELS, f))
      .sort();
    const folders = [...new Set(models.map((m) => m.split(path.sep)[0]))];
    const licenses = new Set(
      folders.map((folder) => {
        const license = LICENSE_BY_FOLDER[folder];
        if (!license)
          throw new Error(`${name}: doplň licenci složky ${folder} do LICENSE_BY_FOLDER`);
        return license;
      }),
    );
    const sources = folders.map(licenseLink).join(', ');
    rows.push(
      `| \`${name}\` | ${models.map((m) => `\`${m.replace(/\\/g, '/')}\``).join(', ')} | ${[...licenses].join('; ')} – viz ${sources} |`,
    );
  }
  const text = [
    '# Licence sdílených obrázků modelů',
    '',
    'Obrázky (atlasy a textury), které byly beze změny vložené ve víc modelech, vytažené skriptem',
    '`tools/glb-shared-images.mjs` do jednoho souboru – modely na ně odkazují (`uri`). Soubor je',
    'bajtově stejný jako obrázek v původních GLB; zdroj, úpravy i licence jsou tytéž jako u modelů',
    'v tabulce (licence jejich složky). Licence se týká jen těchto souborů, ne zbytku hry',
    'Bohemia. Tabulku generuje skript – ručně ji neupravuj.',
    '',
    '| Soubor | Modely | Licence a zdroj |',
    '| ------ | ------ | --------------- |',
    ...rows,
    '',
  ].join('\n');
  const filepath = path.join(SHARED, 'LICENSES.md');
  return prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });
}

await main();
