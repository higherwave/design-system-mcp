// A rule pack: one released version of a design system's rules data, as a folder that any checker (MCP server, command-line tool, CI runner)
// can be pointed at. The pack is DATA only (profile, components, tokens, patterns); the code that applies it is this package, installed
// separately. So a pack can be pinned, copied and verified on its own, and nothing executable ever travels with it.
//
//   pack.json            the manifest: format, name, version, id, where it came from, and a sha256 of every file
//   profile.json         which design system governs the product (library, token prefix, restricted components, rules)
//   components.json      the allowlist of components
//   tokens.json          the design tokens, as data
//   patterns/*.json      registered page patterns, as source snippets in this system (optional)
//   page-patterns/*.json page patterns as arrangements of slots, which render in any system that maps them (optional; slots.ts)
//   mappings/*.json      how this system fills each slot (optional; slots.ts)
//
// `version` is the producer's name for the release (a design-system version number, a tag). `id` is computed from the files, so two
// packs with the same id hold the same bytes, whatever they are called. Lives apart from index.ts because it reads files (node:fs).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { optionsFromProfile } from './source.js';
export const PACK_FORMAT = 1;
export const MANIFEST = 'pack.json';
export const REQUIRED_FILES = ['profile.json', 'components.json', 'tokens.json'];
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const packId = (files) => sha256(Object.keys(files).sort().map((name) => `${name}\0${files[name].sha256}\n`).join(''));
/** The manifest for a set of files (name -> text). Names are paths inside the pack, with forward slashes. */
export function makeManifest(files, meta) {
    const entries = {};
    for (const name of Object.keys(files).sort())
        entries[name] = { sha256: sha256(files[name]), bytes: Buffer.byteLength(files[name]) };
    return { format: PACK_FORMAT, name: meta.name, version: meta.version, id: packId(entries), ...(meta.source ? { source: meta.source } : {}), files: entries };
}
/** Everything wrong with a pack: an unknown format, a missing, extra or changed file, or an id that does not match its files. Empty = sound. */
export function verifyPack(manifest, files) {
    const problems = [];
    if (manifest.format !== PACK_FORMAT)
        problems.push(`pack format ${manifest.format} is not one this checker reads (it reads format ${PACK_FORMAT}): update the checker`);
    for (const need of REQUIRED_FILES)
        if (!(need in manifest.files))
            problems.push(`the pack has no ${need}`);
    for (const [name, want] of Object.entries(manifest.files)) {
        if (!(name in files))
            problems.push(`${name} is listed in ${MANIFEST} but missing`);
        else if (sha256(files[name]) !== want.sha256)
            problems.push(`${name} has changed since the pack was made (checksum differs)`);
    }
    for (const name of Object.keys(files))
        if (!(name in manifest.files))
            problems.push(`${name} is in the pack folder but not in ${MANIFEST}`);
    if (packId(manifest.files) !== manifest.id)
        problems.push(`the pack id does not match its file list`);
    return problems;
}
const listFiles = (dir, base = '') => readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) => {
    const rel = base ? `${base}/${e.name}` : e.name;
    return e.isDirectory() ? listFiles(dir, rel) : [rel];
});
/** Reads every file of a pack folder except the manifest. */
export function readPackFiles(dir) {
    return Object.fromEntries(listFiles(dir).filter((f) => f !== MANIFEST).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
}
export class PackError extends Error {
    problems;
    constructor(dir, problems) {
        super(`The rule pack in ${dir} cannot be used:\n${problems.map((p) => `  ${p}`).join('\n')}`);
        this.problems = problems;
    }
}
/** Reads and verifies a pack folder. Throws PackError rather than check anything against a pack that is not exactly what was released. */
export function readPack(dir) {
    const manifestFile = join(dir, MANIFEST);
    if (!existsSync(manifestFile))
        throw new PackError(dir, [`no ${MANIFEST}: this is not a rule pack folder`]);
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
    const files = readPackFiles(dir);
    const problems = verifyPack(manifest, files);
    if (problems.length)
        throw new PackError(dir, problems);
    const json = (name) => JSON.parse(files[name]);
    const folder = (name) => Object.keys(files).filter((f) => f.startsWith(`${name}/`) && f.endsWith('.json')).sort().map(json);
    return { manifest, profile: json('profile.json'), components: json('components.json'), tokens: json('tokens.json'), patterns: folder('patterns'), pagePatterns: folder('page-patterns'), mappings: folder('mappings') };
}
/** The source-rule options a pack describes, with an app's own extra restrictions on top (it can restrict more, never allow more). */
export function optionsFromPack(pack, local = {}) {
    return optionsFromProfile(pack.profile, pack.components, pack.tokens, local);
}
/** The optional folders of JSON files a pack can carry. */
export const PACK_FOLDERS = ['patterns', 'page-patterns', 'mappings'];
/** A registry folder's pack files: the required files and the optional folders' *.json, as pack paths -> text. What a pack is built from. */
export function registryFiles(registryDir) {
    const files = {};
    for (const name of REQUIRED_FILES) {
        const path = join(registryDir, name);
        if (!existsSync(path))
            throw new PackError(registryDir, [`the registry has no ${name}`]);
        files[name] = readFileSync(path, 'utf8');
    }
    for (const folder of PACK_FOLDERS) {
        const dir = join(registryDir, folder);
        if (existsSync(dir))
            for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort())
                files[`${folder}/${f}`] = readFileSync(join(dir, f), 'utf8');
    }
    return files;
}
/** Writes a pack folder: the files and their manifest. */
export function writePack(dir, files, meta) {
    const manifest = makeManifest(files, meta);
    for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), text);
    }
    writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
}
