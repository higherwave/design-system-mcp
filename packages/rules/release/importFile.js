// The import results file: what `design-rules import` writes on a team's machine and what Harmonic's import wizard takes. It is the only
// thing about a team's design system that leaves their machine, so it holds results only:
//   tokens      the core token values found (value, how, and the source token's name), problems and notes; the names of the files read
//   components  per package or folder: each component's name, its import path, kind and status (never a file's contents)
//   system      which known system the components are, when they are one (Carbon, the shadcn starter), so its slot mappings can be offered
// readImportFile is the strict reader the hosted app uses: a file of the wrong shape, too large or with values that are not plain design
// data is refused whole, never half-read. Deterministic, no dependencies.
import { CORE_TOKENS } from './coreTokens.js';
export const IMPORT_FILE_FORMAT = 1;
export const KNOWN_SYSTEMS = ['carbon', 'shadcn'];
// Parts only shadcn/ui names this way (a Button alone could be anyone's): a folder that declares most of them is shadcn's components, as in
// the starter or a team's own copy.
const SHADCN_MARKERS = ['buttonVariants', 'badgeVariants', 'CardHeader', 'SheetContent', 'AlertDialogAction', 'DropdownMenuItem', 'TabsTrigger', 'SelectTrigger', 'TableHeader', 'RadioGroupItem', 'BreadcrumbItem', 'AvatarFallback'];
/** Which known system a set of inventories is: Carbon when its React package is read, shadcn when a folder declares most of shadcn's components. */
export function recogniseSystem(inventories) {
    if (inventories.some((i) => i.source === 'package' && /^@carbon\/react(@|$)/.test(i.from)))
        return 'carbon';
    for (const i of inventories) {
        if (i.source !== 'folder')
            continue;
        const names = new Set(i.components.map((c) => c.name));
        if (SHADCN_MARKERS.filter((n) => names.has(n)).length >= Math.ceil(SHADCN_MARKERS.length * 0.8))
            return 'shadcn';
    }
    return null;
}
/** The results file for what was read: token results and inventories, with file contents and declaring files left out. */
export function buildImportFile(input) {
    const inventories = input.inventories ?? [];
    return {
        harmonicImport: IMPORT_FILE_FORMAT,
        tokens: input.tokens ? { files: input.tokens.files, formats: input.tokens.result.formats, read: input.tokens.result.read, core: input.tokens.result.core, ...(Object.keys(input.tokens.result.dark).length ? { dark: input.tokens.result.dark } : {}), problems: input.tokens.result.problems, notes: input.tokens.result.notes } : null,
        components: inventories.map((i) => ({ source: i.source, from: i.from, items: i.components.map(({ name, import: from, kind, status }) => ({ name, import: from, kind, status })), problems: i.problems })),
        system: recogniseSystem(inventories),
    };
}
/** Everything the file still needs a person to fix: token and inventory problems. Empty = it can be used with no hand fixes. */
export const importProblems = (f) => [...(f.tokens?.problems ?? []), ...f.components.flatMap((c) => c.problems.map((p) => `${c.from}: ${p}`))];
const LIMITS = { files: 20, inventories: 10, components: 2000, sentences: 200, sentence: 400 };
const NAME = /^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/;
const IMPORT_PATH = /^[@A-Za-z0-9_./-]{1,200}$/;
const FILE_NAME = /^[A-Za-z0-9 _@./-]{1,200}$/;
// A source token (--cds-background, color.brand.primary) or, for a derived value, the core token it came from.
const TOKEN_NAME = /^(--?)?[A-Za-z0-9_.-]{1,120}$/;
const VALUE = /^[A-Za-z0-9 #%,'"().\-/+_]{1,200}$/;
const FORMATS = ['dtcg', 'css', 'tailwind'];
const HOWS = ['set', 'mapped', 'found', 'derived', 'default'];
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const sentences = (v) => Array.isArray(v) && v.length <= LIMITS.sentences && v.every((s) => typeof s === 'string' && s.length > 0 && s.length <= LIMITS.sentence && !/[<>]/.test(s));
/** A results file as the hosted app may keep it, or the reasons it is refused (the file is then not used at all). */
export function readImportFile(data) {
    const bad = (p) => ({ file: null, problems: [p] });
    if (!isObject(data))
        return bad('the file is not a Harmonic import (not a JSON object)');
    if (data.harmonicImport !== IMPORT_FILE_FORMAT)
        return bad(`the file is not a Harmonic import of format ${IMPORT_FILE_FORMAT}: make it again with design-rules import`);
    const extra = Object.keys(data).filter((k) => !['harmonicImport', 'tokens', 'components', 'system'].includes(k));
    if (extra.length)
        return bad(`the file has fields an import does not have (${extra.slice(0, 3).join(', ')})`);
    let tokens = null;
    if (data.tokens !== null && data.tokens !== undefined) {
        const t = data.tokens;
        if (!isObject(t))
            return bad('tokens must be an object');
        if (!Array.isArray(t.files) || t.files.length > LIMITS.files || !t.files.every((f) => typeof f === 'string' && FILE_NAME.test(f)))
            return bad('tokens.files must be file names');
        if (!Array.isArray(t.formats) || !t.formats.every((f) => FORMATS.includes(f)))
            return bad('tokens.formats must be dtcg, css or tailwind');
        if (typeof t.read !== 'number' || !Number.isInteger(t.read) || t.read < 0)
            return bad('tokens.read must be a count');
        if (!isObject(t.core))
            return bad('tokens.core must be an object');
        const known = new Set(CORE_TOKENS.map((c) => c.id));
        const core = {};
        for (const [id, v] of Object.entries(t.core)) {
            if (!known.has(id))
                return bad(`tokens.core names ${id}, which is not a core token`);
            if (!isObject(v) || typeof v.value !== 'string' || !VALUE.test(v.value) || !HOWS.includes(v.how))
                return bad(`tokens.core.${id} is not a plain token value`);
            if (v.from !== null && (typeof v.from !== 'string' || !TOKEN_NAME.test(v.from)))
                return bad(`tokens.core.${id}.from is not a token name`);
            if (v.note !== undefined && !sentences([v.note]))
                return bad(`tokens.core.${id}.note is not a sentence`);
            core[id] = { value: v.value, how: v.how, from: v.from, ...(v.note ? { note: v.note } : {}) };
        }
        let dark;
        if (t.dark !== undefined) {
            if (!isObject(t.dark))
                return bad('tokens.dark must be an object');
            dark = {};
            for (const [id, v] of Object.entries(t.dark)) {
                if (!known.has(id))
                    return bad(`tokens.dark names ${id}, which is not a core token`);
                if (!isObject(v) || typeof v.value !== 'string' || !VALUE.test(v.value) || !HOWS.includes(v.how))
                    return bad(`tokens.dark.${id} is not a plain token value`);
                if (v.from !== null && (typeof v.from !== 'string' || !TOKEN_NAME.test(v.from)))
                    return bad(`tokens.dark.${id}.from is not a token name`);
                if (v.note !== undefined && !sentences([v.note]))
                    return bad(`tokens.dark.${id}.note is not a sentence`);
                dark[id] = { value: v.value, how: v.how, from: v.from, ...(v.note ? { note: v.note } : {}) };
            }
        }
        if (!sentences(t.problems) || !sentences(t.notes))
            return bad('tokens.problems and tokens.notes must be lists of sentences');
        tokens = { files: t.files, formats: t.formats, read: t.read, core, ...(dark ? { dark } : {}), problems: t.problems, notes: t.notes };
    }
    if (!Array.isArray(data.components) || data.components.length > LIMITS.inventories)
        return bad(`components must be a list of at most ${LIMITS.inventories} packages or folders`);
    const components = [];
    let total = 0;
    for (const c of data.components) {
        if (!isObject(c) || (c.source !== 'package' && c.source !== 'folder') || typeof c.from !== 'string' || !IMPORT_PATH.test(c.from))
            return bad('each components entry needs a source (package or folder) and where it is from');
        if (!Array.isArray(c.items) || !sentences(c.problems))
            return bad(`components from ${c.from}: items must be a list and problems sentences`);
        total += c.items.length;
        if (total > LIMITS.components)
            return bad(`more than ${LIMITS.components} components`);
        const items = [];
        for (const i of c.items) {
            if (!isObject(i) || typeof i.name !== 'string' || !NAME.test(i.name) || typeof i.import !== 'string' || !IMPORT_PATH.test(i.import))
                return bad(`components from ${c.from}: each needs a name and an import path`);
            if (!['component', 'hook', 'other'].includes(i.kind) || !['stable', 'preview'].includes(i.status))
                return bad(`components from ${c.from}: ${i.name} has an unknown kind or status`);
            items.push({ name: i.name, import: i.import, kind: i.kind, status: i.status });
        }
        components.push({ source: c.source, from: c.from, items, problems: c.problems });
    }
    // The system is worked out again from the components, never taken on the file's word.
    const system = recogniseSystem(components.map((c) => ({ source: c.source, from: c.from, components: c.items })));
    return { file: { harmonicImport: IMPORT_FILE_FORMAT, tokens, components, system }, problems: [] };
}
