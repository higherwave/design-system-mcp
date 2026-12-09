export declare const DEFAULT_CONFIG = "design-rules.config.json";
export type AppConfig = {
    pack?: string;
    include?: string[];
    exclude?: string[];
    extensions?: string[];
    theme?: string;
    restricted?: {
        name: string;
        reason: string;
        instead?: string;
    }[];
};
export declare class ConfigError extends Error {
}
export type LoadedConfig = {
    config: AppConfig;
    /** The folder the config's paths are relative to: the config file's folder, or cwd when there is none. */
    root: string;
    /** The pack folder: --pack (relative to cwd) wins over the config's "pack" (relative to root). Undefined when neither names one. */
    packDir?: string;
};
/** Reads the app's config. `flags.config` names a file that must exist; without it the default file is optional. */
export declare function loadAppConfig(cwd: string, flags?: {
    config?: string;
    pack?: string;
}): LoadedConfig;
