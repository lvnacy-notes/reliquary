/** @file Bundles the engine like the plugin build does, runs it where Node is absent, and prints what happened as JSON. */
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { nodeStubsPlugin } from './node-stubs.js';
import { verifyBundlePlugin } from './verify-bundle.js';

const ENTRY = `
	import { EngineLoader, importSqlEngine } from './src/engine/EngineLoader';
	module.exports = new EngineLoader({ loadModule: importSqlEngine });
`;

/**
 * Bundles the engine loader with the plugin build's stubs.
 * @returns The bundle text.
 */
async function bundleEngine() {
	const result = await build({
		stdin: {
			contents: ENTRY,
			resolveDir: process.cwd(),
			loader: 'ts',
		},
		bundle: true,
		format: 'cjs',
		target: 'es2020',
		write: false,
		outdir: 'dist-check',
		plugins: [nodeStubsPlugin()],
		logLevel: 'silent',
	});

	return result.outputFiles[0].text;
}

/**
 * Runs the bundle in a context with no `require`, no `process` and no Node
 * globals, only what a mobile webview offers, and queries the engine.
 * @param bundle - The bundle text.
 * @returns The loader status and two query results.
 */
async function runWithoutNode(bundle) {
	const sandbox = {
		TextDecoder,
		TextEncoder,
		WebAssembly,
		crypto: webcrypto,
		module: { exports: {} },
	};

	vm.createContext(sandbox);
	vm.runInContext(bundle, sandbox);

	const loader = sandbox.module.exports;
	const engine = await loader.load();
	const db = new engine.Database();
	const [result] = db.exec('SELECT 1 + 1 AS two, hex(randomblob(4)) AS random');

	db.close();

	return {
		status: loader.status,
		two: result.values[0][0],
		randomLength: String(result.values[0][1]).length,
	};
}

/**
 * Builds a file that requires `node:fs` while leaving the import external, as
 * the plugin build's list of external built-ins does, and returns the build
 * errors the verify plugin adds to the result.
 * @returns The error texts.
 */
async function verifyReportsNodeRequire() {
	const outdir = 'dist-check';
	const result = await build({
		stdin: {
			contents: 'module.exports = require(\'node:fs\');',
			resolveDir: process.cwd(),
		},
		bundle: true,
		format: 'cjs',
		outfile: `${ outdir }/main.js`,
		external: ['node:fs'],
		logLevel: 'silent',
		plugins: [verifyBundlePlugin(outdir)],
	});

	return result.errors.map((entry) => entry.text);
}

const bundle = await bundleEngine();

process.stdout.write(JSON.stringify({
	nodeRequires: bundle.match(/require\(\s*["'](?:node:)?(?:fs|crypto|path|os)["']\s*\)/g) ?? [],
	engine: await runWithoutNode(bundle),
	verifyErrors: await verifyReportsNodeRequire(),
}));