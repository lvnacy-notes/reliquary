/** @file esbuild plugin that gives the inline sql.js build the two Node modules it names, as stubs. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const INLINE_BUILD = 'sql.js/dist/sql-wasm-inline.js';
const NAMESPACE = 'reliquary-node-stub';

/**
 * sql.js reads `node:fs` only when run in plain Node, to load the wasm file
 * or read stdin. The inline build carries its own wasm, so neither is used.
 */
const FS_STUB = `
const unavailable = () => {
	throw new Error('The file system is not available in Reliquary.');
};
module.exports = {
	readFileSync: unavailable,
	readSync: unavailable,
};
`;

/**
 * sql.js asks `node:crypto` for random bytes when run in plain Node. The
 * stub fills them from Web Crypto, which has a 65,536 byte limit per call.
 */
const CRYPTO_STUB = `
const LIMIT = 65536;
module.exports = {
	randomFillSync(buffer) {
		const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
		for (let start = 0; start < bytes.length; start += LIMIT) {
			globalThis.crypto.getRandomValues(bytes.subarray(start, start + LIMIT));
		}
		return buffer;
	},
};
`;

const STUBS = {
	'node:fs': FS_STUB,
	'node:crypto': CRYPTO_STUB,
};

/**
 * Builds the plugin. It points the `sql.js` import at the inline build and
 * replaces `node:fs` and `node:crypto` with stubs, so the bundle loads no
 * Node module.
 * @returns The esbuild plugin.
 */
export function nodeStubsPlugin() {
	return {
		name: 'reliquary-node-stubs',
		setup(build) {
			build.onResolve({ filter: /^sql\.js$/ }, async (args) => {
				const {
					path: resolved,
					errors,
					warnings
				} = await build.resolve(INLINE_BUILD, {
					kind: args.kind,
					resolveDir: args.resolveDir,
				});

				return {
					path: resolved,
					errors,
					warnings
				};
			});

			build.onResolve({ filter: /^node:(fs|crypto)$/ }, (args) => ({
				path: args.path,
				namespace: NAMESPACE,
			}));

			build.onLoad({ filter: /.*/, namespace: NAMESPACE }, (args) => ({
				contents: STUBS[args.path],
				loader: 'js',
			}));
		},
	};
}

/**
 * Reads a package's licence file, for the bundle banner.
 * @param packageName - The package whose `LICENSE` is read.
 * @param root - The project root that holds `node_modules`.
 * @returns The licence text.
 */
export function readLicence(packageName, root) {
	return readFile(path.join(
		root,
		'node_modules',
		packageName,
		'LICENSE'
	), 'utf8');
}