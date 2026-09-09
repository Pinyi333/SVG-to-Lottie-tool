#!/usr/bin/env node
/**
 * Copies the root README onto the npm package page.
 *
 * `packages/core/README.md` is what npm renders for `svgmotion`, and it is
 * served from a directory where CONTRIBUTING.md, LICENSE and the Chinese
 * README do not exist — so every relative link in the root README has to
 * become an absolute one on the way across. Keeping the two in sync by hand is
 * how the Chinese link ended up pointing at a file that was never there.
 *
 * `--check` verifies without writing, for CI.
 */
import { readFile, writeFile } from 'node:fs/promises';

const BLOB = 'https://github.com/Pinyi333/SVG-to-Lottie-tool/blob/main/';
const SOURCE = new URL('../README.md', import.meta.url);
const TARGET = new URL('../packages/core/README.md', import.meta.url);

const NOTE = `<!-- This file is the npm package page for \`svgmotion\`. It is the root
     README with relative links rewritten to absolute ones, because npm
     renders it from packages/core where those siblings do not exist.
     Edit README.md and copy it here; \`pnpm readme:sync\` does both. -->

`;

const root = await readFile(SOURCE, 'utf8');
const expected = NOTE + root.replace(/\]\(\.\/([^)]+)\)/g, (_match, path) => `](${BLOB}${path})`);

if (process.argv.includes('--check')) {
  const actual = await readFile(TARGET, 'utf8').catch(() => '');
  if (actual !== expected) {
    process.stderr.write(
      'packages/core/README.md is out of date with README.md. Run `pnpm readme:sync`.\n',
    );
    process.exit(1);
  }
  process.stdout.write('packages/core/README.md is in sync.\n');
} else {
  await writeFile(TARGET, expected);
  process.stdout.write('packages/core/README.md written from README.md.\n');
}
