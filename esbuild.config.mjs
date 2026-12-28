import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';

const production = process.argv[2] === 'production';

const context = await esbuild.context({
	entryPoints: ['src/main.ts'],
	outfile: 'main.js',
	bundle: true,
	external: ['obsidian'],
	format: 'cjs',
	target: 'es2021',
	minify: production,
	sourcemap: production ? false : 'inline',
	// The bundled libraries ask for their license notices to travel with the code.
	banner: { js: `/*\n${readFileSync('THIRD-PARTY-NOTICES.txt', 'utf8')}*/` },
	legalComments: 'none',
	logLevel: 'info',
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}
