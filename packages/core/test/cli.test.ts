import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';
import { UsageError, formatFromPath, parseArgs } from '../src/cli/args.js';
import { render } from '../src/cli/render.js';

const run = promisify(execFile);
// The built binary, not the source: these tests are what prove the thing
// `npm install` puts on someone's PATH actually runs. Resolved from the
// package root, which is where vitest runs, because `import.meta.url` is not
// a file URL once the test file has been through the transform pipeline.
const CLI = join(process.cwd(), 'dist', 'cli.js');
const parser = new DOMParser({ onError: () => {} });

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2563eb">
  <path id="tick" d="M20 6 9 17l-5-5" />
  <circle id="ring" cx="12" cy="12" r="9" />
</svg>`;

describe('argument parsing', () => {
  it('takes the format from the output extension, so --format is optional', () => {
    expect(parseArgs(['a.svg', '-o', 'a.css']).format).toBe('css');
    expect(parseArgs(['a.svg', '-o', 'a.lottie']).format).toBe('dotlottie');
    expect(parseArgs(['a.svg', '-o', 'a.json']).format).toBe('lottie');
    expect(formatFromPath('deep/path/Icon.tsx')).toBe('react');
    // An extension no format claims leaves the default alone.
    expect(formatFromPath('a.txt')).toBeNull();
    expect(parseArgs(['a.svg', '-o', 'a.txt']).format).toBe('lottie');
  });

  it('lets an explicit --format win over the extension', () => {
    expect(parseArgs(['a.svg', '--format', 'css', '-o', 'a.json']).format).toBe('css');
    // Order must not matter: the inference runs after every flag is read.
    expect(parseArgs(['a.svg', '-o', 'a.json', '--format', 'css']).format).toBe('css');
  });

  it('rejects what it cannot act on, naming the alternatives', () => {
    expect(() => parseArgs(['a.svg', '--effect', 'nope'])).toThrow(UsageError);
    expect(() => parseArgs(['a.svg', '--effect', 'nope'])).toThrow(/strokeDraw/);
    expect(() => parseArgs(['a.svg', '--direction', 'sideways'])).toThrow(/downRight/);
    expect(() => parseArgs(['a.svg', '--duration', 'soon'])).toThrow(/must be a number/);
    expect(() => parseArgs(['a.svg', '--fps', '0'])).toThrow(/greater than zero/);
    expect(() => parseArgs(['a.svg', '--effect'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--nonsense', 'a.svg'])).toThrow(/unknown option/);
  });

  it('refuses output combinations that would overwrite or confuse', () => {
    expect(() => parseArgs(['a.svg', '-o', 'x', '--out-dir', 'y'])).toThrow(/cannot both/);
    // Two inputs and one output file means the second silently wins.
    expect(() => parseArgs(['a.svg', 'b.svg', '-o', 'x.json'])).toThrow(/--out-dir/);
  });

  it('reads a comma list of shape ids, ignoring stray spaces', () => {
    expect(parseArgs(['a.svg', '--shapes', 'tick, ring ,']).shapes).toEqual(['tick', 'ring']);
  });
});

describe('rendering one file', () => {
  const options = (extra: Partial<ReturnType<typeof parseArgs>> = {}) => ({
    ...parseArgs(['icon.svg']),
    ...extra,
  });

  it('produces each format as the kind of thing it should be', () => {
    expect(
      JSON.parse(render(ICON, options(), parser, 'icon').content as string).layers,
    ).toHaveLength(2);
    expect(render(ICON, options({ format: 'css' }), parser, 'icon').content).toContain(
      '@keyframes',
    );
    expect(render(ICON, options({ format: 'svg' }), parser, 'icon').content).toContain('<svg');
    expect(render(ICON, options({ format: 'react' }), parser, 'Icon').content).toContain(
      'export function Icon',
    );
    expect(render(ICON, options({ format: 'vue' }), parser, 'Icon').content).toContain(
      '<template>',
    );

    const archive = render(ICON, options({ format: 'dotlottie' }), parser, 'icon');
    expect(archive.binary).toBe(true);
    // "PK" is the zip signature; a text format here would corrupt on stdout.
    expect(Array.from((archive.content as Uint8Array).slice(0, 2))).toEqual([0x50, 0x4b]);
  });

  it('animates every shape by default and only the named ones with --shapes', () => {
    const all = JSON.parse(render(ICON, options(), parser, 'i').content as string);
    expect(all.layers).toHaveLength(2);

    const one = render(ICON, options({ shapes: ['ring'] }), parser, 'i');
    const css = render(ICON, options({ format: 'css', shapes: ['ring'] }), parser, 'i')
      .content as string;
    expect(JSON.parse(one.content as string).layers).toHaveLength(2);
    // Both shapes still render; only the named one carries an animation.
    expect(css).toContain('svgm-ring-strokeDraw');
    expect(css).not.toContain('svgm-tick-strokeDraw');
  });

  it('says which ids exist when --shapes names one that does not', () => {
    expect(() => render(ICON, options({ shapes: ['ghost'] }), parser, 'icon')).toThrow(
      /not in icon.*tick, ring/s,
    );
  });

  it('passes only the parameters the chosen effect reads', () => {
    // A direction on a rotate would be meaningless; the rotate still works.
    const rotated = render(
      ICON,
      options({ effect: 'rotate', degrees: 90, format: 'css' }),
      parser,
      'i',
    ).content as string;
    expect(rotated).toContain('rotate(90deg)');

    const wiped = render(
      ICON,
      options({ effect: 'wipe', direction: 'up', format: 'css' }),
      parser,
      'i',
    ).content as string;
    expect(wiped).toContain('clip-path: polygon(');
  });

  it('surfaces the engine warnings rather than swallowing them', () => {
    const filled = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="b" width="10" height="10" fill="red"/></svg>`;
    const { warnings } = render(filled, options(), parser, 'b');
    expect(warnings.map((warning) => warning.code)).toContain('unsupported-paint');
  });
});

describe('the built binary', () => {
  it('writes a file whose format follows the extension', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'svgmotion-'));
    const input = join(dir, 'icon.svg');
    await writeFile(input, ICON);

    await run('node', [CLI, input, '-o', join(dir, 'out.css'), '--effect', 'fade']);
    expect(await readFile(join(dir, 'out.css'), 'utf8')).toContain('@keyframes');
  });

  it('keeps warnings off stdout, so a redirect captures only the animation', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'svgmotion-'));
    const input = join(dir, 'filled.svg');
    await writeFile(
      input,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="b" width="10" height="10" fill="red"/></svg>`,
    );

    const { stdout, stderr } = await run('node', [CLI, input]);
    expect(() => JSON.parse(stdout)).not.toThrow();
    expect(stderr).toMatch(/has no stroke/);
  });

  it('exits non-zero with a usable message instead of a stack trace', async () => {
    await expect(run('node', [CLI, 'no-such-file.svg'])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('cannot read no-such-file.svg'),
    });
  });

  it('fails a file that only produced warnings when --strict is given', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'svgmotion-'));
    const input = join(dir, 'filled.svg');
    await writeFile(
      input,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="b" width="10" height="10" fill="red"/></svg>`,
    );

    // Without --strict the same file is a success with a note on stderr.
    await expect(run('node', [CLI, input, '-o', join(dir, 'a.json')])).resolves.toBeDefined();
    await expect(
      run('node', [CLI, input, '-o', join(dir, 'b.json'), '--strict']),
    ).rejects.toMatchObject({ code: 1 });
  });
});
