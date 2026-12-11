import { optionsFromProfile, type Profile, type ValidateOptions } from './source.js';
import { type PagePattern, type SlotMapping } from './slots.js';
export declare const PACK_FORMAT = 1;
export declare const MANIFEST = "pack.json";
export declare const REQUIRED_FILES: readonly ['profile.json', 'components.json', 'tokens.json'];
export type PackManifest = {
    format: number;
    name: string;
    version: string;
    /** sha256 over the sorted file list and each file's hash: the pack's identity. */
    id: string;
    source?: {
        repo?: string | null;
        commit?: string | null;
    };
    files: Record<string, {
        sha256: string;
        bytes: number;
    }>;
};
export type Pack = {
    manifest: PackManifest;
    profile: Profile;
    components: {
        allowed: {
            name: string;
        }[];
        disallowed_raw_elements?: string[];
    } & Record<string, unknown>;
    tokens: Record<string, any>;
    patterns: unknown[];
    pagePatterns: PagePattern[];
    mappings: SlotMapping[];
};
/** The manifest for a set of files (name -> text). Names are paths inside the pack, with forward slashes. */
export declare function makeManifest(files: Record<string, string>, meta: {
    name: string;
    version: string;
    source?: PackManifest['source'];
}): PackManifest;
/** Everything wrong with a pack: an unknown format, a missing, extra or changed file, or an id that does not match its files. Empty = sound. */
export declare function verifyPack(manifest: PackManifest, files: Record<string, string>): string[];
/** Reads every file of a pack folder except the manifest. */
export declare function readPackFiles(dir: string): Record<string, string>;
export declare class PackError extends Error {
    problems: string[];
    constructor(dir: string, problems: string[]);
}
/** Reads and verifies a pack folder. Throws PackError rather than check anything against a pack that is not exactly what was released. */
export declare function readPack(dir: string): Pack;
/** A rule mode a profile cannot mean is refused, not read as the default: "warning" must not quietly become enforce, nor "enforced" warn. */
export declare function profileModeProblems(profile: Pick<Profile, 'rules' | 'defaultMode'>): string[];
/** The source-rule options a pack describes, with an app's own extra restrictions on top (it can restrict more, never allow more). */
export declare function optionsFromPack(pack: Pack, local?: Parameters<typeof optionsFromProfile>[3]): ValidateOptions;
/** What a pack's slot data says: its mappings checked against the starter slots and its own allowlist, its page patterns against the
 *  slots, and which slots it has not mapped yet. Works on the files before they are a pack, so a build can refuse bad data. */
export declare function slotReport(files: Record<string, string>): {
    problems: string[];
    mapped: string[];
    unmapped: string[];
    withGaps: string[];
};
/** The optional folders of JSON files a pack can carry. */
export declare const PACK_FOLDERS: readonly ['patterns', 'page-patterns', 'mappings'];
/** A registry folder's pack files: the required files and the optional folders' *.json, as pack paths -> text. What a pack is built from. */
export declare function registryFiles(registryDir: string): Record<string, string>;
/** Writes a pack folder: the files and their manifest. */
export declare function writePack(dir: string, files: Record<string, string>, meta: Parameters<typeof makeManifest>[1]): PackManifest;
