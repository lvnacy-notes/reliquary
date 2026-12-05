/** @file Tests that the plugin build's engine loads no Node module and runs where Node is absent. */
import { execFileSync } from 'node:child_process';
import {
	beforeAll,
	describe,
	expect,
	it,
} from 'vitest';

interface CheckResult {
	nodeRequires: string[];
	engine: {
		status: string;
		two: number;
		randomLength: number;
	};
	verifyErrors: string[];
}

let result: CheckResult;

describe('the bundled engine', () => {
	beforeAll(() => {
		const output = execFileSync(
			process.execPath, 
			['build/check-engine.js'], 
			{ encoding: 'utf8' }
		);

		result = JSON.parse(output) as CheckResult;
	});

	it('contains no require of a Node module', () => {
		expect(result.nodeRequires).toEqual([]);
	});

	it('loads and answers a query where Node is absent', () => {
		expect(result.engine.status).toBe('ready');
		expect(result.engine.two).toBe(2);
		expect(result.engine.randomLength).toBe(8);
	});

	it('fails the build when a Node require is left in main.js', () => {
		expect(result.verifyErrors).toEqual(['main.js loads a Node module: require("node:fs")']);
	});
});
