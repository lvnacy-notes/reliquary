/** @file Builds the licence text that the bundle carries for the code it includes. */
import { readLicence } from './node-stubs.js';

// Every package whose code is inside `main.js`.
const BUNDLED_PACKAGES = ['sql.js'];

/**
 * Builds a comment block holding the licence of each bundled package.
 * @param root - The project root that holds `node_modules`.
 * @returns A block comment for the top of `main.js`.
 */
export async function buildLicenceBanner(root) {
	const sections = [];

	for (const name of BUNDLED_PACKAGES) {
		const text = await readLicence(name, root);

		sections.push(`${ name }\n\n${ text.trim().replaceAll('*/', '* /') }`);
	}

	return `/*\nLicences of bundled code\n\n${ sections.join('\n\n----\n\n') }\n*/\n`;
}