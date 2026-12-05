/** @file esbuild plugin that fails the build when the bundle would load a Node module. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { builtinModules } from 'node:module';

const NODE_REQUIRE = new RegExp(
	`require\\(\\s*["'](?:node:)?(?:${ builtinModules.join('|') })["']\\s*\\)`,
	'g',
);

/**
 * Builds the plugin. After each build it reads `main.js` and reports every
 * `require` of a Node built-in as a build error.
 * @param outdir - The directory the bundle is written to.
 * @returns The esbuild plugin.
 */
export function verifyBundlePlugin(outdir) {
	return {
		name: 'reliquary-verify-bundle',
		setup(build) {
			build.onEnd(async (result) => {
				if (result.errors.length > 0) {
					return;
				}

				const bundle = await readFile(path.join(outdir, 'main.js'), 'utf8');
				const found = [...new Set(bundle.match(NODE_REQUIRE) ?? [])];

				for (const call of found) {
					const text = `main.js loads a Node module: ${ call }`;

					console.error(`[reliquary-verify-bundle] ${ text }`);
					result.errors.push({ text });
				}
			});
		},
	};
}