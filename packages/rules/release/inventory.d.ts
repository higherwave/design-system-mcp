export type InventoryItem = {
    name: string;
    /** What a page writes: import { name } from '<import>'. */
    import: string;
    kind: 'component' | 'hook' | 'other';
    status: 'stable' | 'preview';
    /** The file that declares it, relative to the package or folder. */
    file: string;
};
export type Inventory = {
    source: 'package' | 'folder';
    /** The package name and version, or the folder's import base. */
    from: string;
    components: InventoryItem[];
    problems: string[];
};
type Files = Record<string, string>;
/** A package's components from its type declarations. `files` holds the package's files by path (forward slashes) from its root. */
export declare function inventoryFromPackage(files: Files, packageJson: {
    name: string;
    version?: string;
    types?: string;
    typings?: string;
}): Inventory;
/** A folder's components, each imported from its own file: `importBase` + the path without its extension (shadcn: "@/components/ui"). */
export declare function inventoryFromFolder(files: Files, importBase: string): Inventory;
/** Compares an inventory with an allowlist (components.json): names allowed but not offered (removed, misspelt) and components offered but not allowed. */
export declare function compareWithAllowlist(inv: Inventory, allowed: {
    name: string;
}[]): {
    missing: string[];
    notListed: string[];
};
/** Reads an installed package (its folder, with package.json) and lists its components. Only declaration files are read. */
export declare function readPackageInventory(packageDir: string): Inventory;
/** Reads a folder of component sources and lists their components, imported as `importBase`/<file>. */
export declare function readFolderInventory(folder: string, importBase: string): Inventory;
export {};
