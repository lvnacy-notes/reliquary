/** @file Tests that EngineLoader loads once, reports its status and keeps a failure. */
import {
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { EngineLoader } from './EngineLoader';
import type { SqlEngine } from '../types';

const fakeEngine = {} as SqlEngine;

describe('EngineLoader', () => {
	it('starts as starting and calls nothing until load is called', () => {
		const loadModule = vi.fn().mockResolvedValue(fakeEngine);

		const loader = new EngineLoader({ loadModule });

		expect(loader.status).toBe('starting');
		expect(loadModule).not.toHaveBeenCalled();
	});

	it('becomes ready and returns the engine when the module loads', async () => {
		const loader = new EngineLoader({ loadModule: vi.fn().mockResolvedValue(fakeEngine) });

		const engine = await loader.load();

		expect(engine).toBe(fakeEngine);
		expect(loader.status).toBe('ready');
	});

	it('loads the module once for any number of calls, including concurrent ones', async () => {
		const loadModule = vi.fn().mockResolvedValue(fakeEngine);
		const loader = new EngineLoader({ loadModule });

		await Promise.all([loader.load(),loader.load(),]);
		await loader.load();

		expect(loadModule).toHaveBeenCalledTimes(1);
	});

	it('becomes failed and rejects with the cause when the module cannot load', async () => {
		const cause = new Error('wasm blocked');
		const loader = new EngineLoader({ loadModule: vi.fn().mockRejectedValue(cause) });

		await expect(loader.load()).rejects.toBe(cause);

		expect(loader.status).toBe('failed');
		expect(loader.cause).toBe(cause);
	});

	it('rejects every later call with the same cause and does not retry', async () => {
		const cause = new Error('wasm blocked');
		const loadModule = vi.fn().mockRejectedValue(cause);
		const loader = new EngineLoader({ loadModule });

		await loader.load().catch(() => undefined);

		await expect(loader.load()).rejects.toBe(cause);
		expect(loadModule).toHaveBeenCalledTimes(1);
	});
});