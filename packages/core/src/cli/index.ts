#!/usr/bin/env node
import { basename, extname, join } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { DOMParser } from '@xmldom/xmldom';
import { EASING_NAMES } from '../easing.js';
import { PRESET_NAMES } from '../presets/index.js';
import { type MinimalDomParser } from '../parse/index.js';
import { componentName } from '../render/framework.js';
import { DIRECTIONS, FORMATS, LOOPS, UsageError, parseArgs, type Options } from './args.js';
import { ParseFailure, render } from './render.js';

// Replaced at build time from package.json; see tsup.config.ts. Declared
// rather than inlined because esbuild's `define` substitutes identifiers, not
// the contents of string literals.
declare const __VERSION__: string;
const VERSION = __VERSION__;

const HELP = `svgmotion — turn a static SVG icon into an animation

Usage
  svgmotion <input.svg> [more.svg ...] [options]

Output
  -o, --out <file>       write here; the extension picks the format
      --out-dir <dir>    write one file per input, named after it
                         With neither, the result goes to stdout.

Options
  -e, --effect <name>    ${PRESET_NAMES.join(', ')}
                         (default: strokeDraw)
  -f, --format <name>    ${FORMATS.join(', ')}
                         (default: lottie, or inferred from --out)
  -d, --duration <s>     seconds each shape animates for (default: 1.2)
      --delay <s>        seconds before the first shape starts (default: 0)
      --stagger <s>      seconds between shapes (default: 0.08)
      --easing <name>    ${EASING_NAMES.join(', ')}
                         (default: easeInOut)
      --loop <mode>      ${LOOPS.join(', ')} (default: none)
      --fps <n>          frames per second for Lottie (default: 60)
      --direction <dir>  ${DIRECTIONS.join(', ')}
                         for wipe, slide and strokeDraw
      --degrees <n>      rotate only (default: 360)
      --height <n>       bounce only
      --to-path <d>      morph only: the path data to become
      --shapes <ids>     comma-separated ids to animate (default: all)
  -q, --quiet            do not print warnings
      --strict           exit non-zero if the file produced any warning
  -h, --help             show this
  -v, --version          print the version

Examples
  svgmotion icon.svg -o icon.json
  svgmotion icon.svg --effect wipe --direction up -o icon.css
  svgmotion icons/*.svg --effect fade --out-dir dist/
  svgmotion icon.svg --format react > Icon.tsx

Warnings go to stderr, so piping stdout to a file is safe.
`;

/**
 * A parser that keeps its complaints to itself.
 *
 * xmldom writes to the console directly by default, which would interleave
 * with the tool's own output. Malformed input throws instead, and the throw is
 * what gets reported.
 */
function quietParser(): MinimalDomParser {
  return new DOMParser({
    onError: () => {
      /* reported by the throw that follows */
    },
  });
}

/** Strips the extension so `check-circle.svg` names a `CheckCircle` component. */
function baseName(path: string): string {
  return basename(path, extname(path));
}

async function writeOut(
  target: string,
  content: string | Uint8Array,
  binary: boolean,
): Promise<void> {
  await writeFile(target, binary ? (content as Uint8Array) : (content as string), {
    encoding: binary ? null : 'utf8',
  });
}

async function run(argv: string[]): Promise<number> {
  const options: Options = parseArgs(argv);

  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (options.inputs.length === 0) {
    process.stderr.write(HELP);
    return 1;
  }

  const parser = quietParser();
  if (options.outDir) await mkdir(options.outDir, { recursive: true });

  let warned = false;

  for (const input of options.inputs) {
    let svgText: string;
    try {
      svgText = await readFile(input, 'utf8');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new UsageError(`cannot read ${input}: ${reason}`);
    }

    // A component needs a PascalCase identifier; every other format just wants
    // the file's own name, which is what the Lottie `nm` field and the
    // dotLottie manifest record.
    const name =
      options.format === 'react' || options.format === 'vue'
        ? componentName(baseName(input), 'Icon')
        : baseName(input);

    let result;
    try {
      result = render(svgText, options, parser, name);
    } catch (error) {
      // A truncated file, stray markup, something that is not SVG at all. The
      // message is the parser's own. Every other error propagates with its
      // stack intact, because it is this tool's bug and not the file's.
      if (error instanceof ParseFailure) {
        throw new UsageError(`cannot parse ${input}: ${error.message}`);
      }
      throw error;
    }

    if (result.warnings.length > 0) {
      warned = true;
      if (!options.quiet) {
        for (const warning of result.warnings) {
          const subject = warning.subject ? ` [${warning.subject}]` : '';
          process.stderr.write(`${input}${subject}: ${warning.message}\n`);
        }
      }
    }

    if (options.out) {
      await writeOut(options.out, result.content, result.binary);
    } else if (options.outDir) {
      await writeOut(
        join(options.outDir, `${baseName(input)}${result.extension}`),
        result.content,
        result.binary,
      );
    } else if (result.binary) {
      // A zip down a pipe that might be a terminal corrupts both.
      throw new UsageError('dotlottie is a binary archive; give --out or --out-dir');
    } else {
      process.stdout.write(result.content as string);
    }
  }

  return options.strict && warned ? 1 : 0;
}

const argv = process.argv.slice(2);
try {
  process.exitCode = await run(argv);
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`svgmotion: ${error.message}\n`);
    process.stderr.write(`Try 'svgmotion --help'.\n`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
