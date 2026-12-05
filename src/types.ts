import type { Plugin } from 'obsidian';

/** Where the engine is in loading. */
export type EngineStatus = 'starting' | 'ready' | 'failed';

/** The slice of the plugin that the runtime needs from Obsidian. */
export type RuntimeHost = Pick<Plugin, 'loadData' | 'saveData'>;

/** The sql.js module: opens databases from bytes. */
export type SqlEngine = import('sql.js').SqlJsStatic;

/** What the engine loader needs from outside. */
export interface EngineLoaderDeps {
	/** Imports and initializes sql.js. */
	loadModule(): Promise<SqlEngine>;
}

export interface PluginSettings {
	enabled: boolean;
	greeting: string;
}

/** A started plugin. */
export interface Runtime {
	/** The current settings. */
	settings: PluginSettings;
	/** Saves the settings and releases everything the runtime started. */
	stop(): Promise<void>;
}