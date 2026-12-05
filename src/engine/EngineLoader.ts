/** @file Loads the sql.js engine on first use and reports whether it is ready. */
import type {
	EngineLoaderDeps,
	EngineStatus,
	SqlEngine,
} from '../types';

/** Loads the engine at most once and shares the result with every caller. */
export class EngineLoader {
	/** The cause of a failed load, or `null`. */
	private failure: unknown = null;

	/** The load in progress or finished, or `null` before the first call. */
	private loading: Promise<SqlEngine> | null = null;

	/** Where the engine is in loading. */
	private state: EngineStatus = 'starting';

	/**
	 * @param deps - What the loader needs from outside.
	 */
	constructor(private readonly deps: EngineLoaderDeps) {}

	/** Where the engine is in loading, read without waiting. */
	get status(): EngineStatus {
		return this.state;
	}

	/**
	 * Loads the engine on the first call. Every call returns the same result.
	 * @returns The engine, or a rejection with the cause when it cannot load.
	 */
	load(): Promise<SqlEngine> {
		this.loading ??= this.start();

		return this.loading;
	}

	/**
	 * Runs the load and records how it ended.
	 * @returns The engine.
	 */
	private async start(): Promise<SqlEngine> {
		try {
			const engine = await this.deps.loadModule();

			this.state = 'ready';

			return engine;
		} catch (error) {
			this.failure = error;
			this.state = 'failed';

			throw error;
		}
	}

	/** The cause of a failed load, or `null` while loading or after success. */
	get cause(): unknown {
		return this.failure;
	}
}

/**
 * Imports sql.js when first called, so its code runs only when a database is
 * needed, and initializes it. The build points the import at the inline
 * build, which carries its own wasm.
 * @returns The engine.
 */
export async function importSqlEngine(): Promise<SqlEngine> {
	const { default: initSqlJs } = await import('sql.js');

	return initSqlJs();
}