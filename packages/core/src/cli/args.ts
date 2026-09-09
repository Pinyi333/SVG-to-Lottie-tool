import { EASING_NAMES, type EasingName } from '../easing.js';
import { PRESET_NAMES } from '../presets/index.js';
import type { Direction, LoopMode, PresetName } from '../types.js';

export type Format = 'lottie' | 'dotlottie' | 'css' | 'svg' | 'react' | 'vue';

export const FORMATS: Format[] = ['lottie', 'dotlottie', 'css', 'svg', 'react', 'vue'];

export const DIRECTIONS: Direction[] = [
  'right',
  'left',
  'down',
  'up',
  'downRight',
  'downLeft',
  'upRight',
  'upLeft',
];

const LOOPS: LoopMode[] = ['none', 'loop', 'pingpong'];

/** The extension each format writes, and how an `--out` path is read back. */
export const EXTENSIONS: Record<Format, string> = {
  lottie: '.json',
  dotlottie: '.lottie',
  css: '.css',
  svg: '.svg',
  react: '.tsx',
  vue: '.vue',
};

export interface Options {
  inputs: string[];
  format: Format;
  effect: PresetName;
  out: string | null;
  outDir: string | null;
  duration: number;
  delay: number;
  stagger: number;
  easing: EasingName;
  loop: LoopMode;
  fps: number;
  direction: Direction | undefined;
  degrees: number | undefined;
  height: number | undefined;
  toPath: string | undefined;
  shapes: string[] | null;
  quiet: boolean;
  strict: boolean;
  help: boolean;
  version: boolean;
}

/** Thrown for anything the user can fix by typing a different command. */
export class UsageError extends Error {}

function oneOf<T extends string>(value: string, allowed: readonly T[], flag: string): T {
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new UsageError(`${flag} must be one of: ${allowed.join(', ')} (got "${value}")`);
}

function number(value: string, flag: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new UsageError(`${flag} must be a number (got "${value}")`);
  return parsed;
}

/**
 * Reads the format from an output path, so `-o icon.css` needs no `--format`.
 * Returns null for an extension no format claims, leaving the default to win.
 */
export function formatFromPath(path: string): Format | null {
  const lower = path.toLowerCase();
  for (const format of FORMATS) {
    // `.json` belongs to Lottie; nothing else writes it.
    if (lower.endsWith(EXTENSIONS[format])) return format;
  }
  return null;
}

const DEFAULTS = {
  effect: 'strokeDraw' as PresetName,
  duration: 1.2,
  delay: 0,
  stagger: 0.08,
  easing: 'easeInOut' as EasingName,
  loop: 'none' as LoopMode,
  fps: 60,
};

export function parseArgs(argv: string[]): Options {
  const options: Options = {
    inputs: [],
    format: 'lottie',
    effect: DEFAULTS.effect,
    out: null,
    outDir: null,
    duration: DEFAULTS.duration,
    delay: DEFAULTS.delay,
    stagger: DEFAULTS.stagger,
    easing: DEFAULTS.easing,
    loop: DEFAULTS.loop,
    fps: DEFAULTS.fps,
    direction: undefined,
    degrees: undefined,
    height: undefined,
    toPath: undefined,
    shapes: null,
    quiet: false,
    strict: false,
    help: false,
    version: false,
  };

  // Set only when the flag appears, so a format inferred from `--out` does not
  // silently override what the user asked for.
  let formatGiven = false;

  const next = (index: number, flag: string): string => {
    const value = argv[index + 1];
    if (value === undefined) throw new UsageError(`${flag} needs a value`);
    return value;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    switch (arg) {
      case '-h':
      case '--help':
        options.help = true;
        break;
      case '-v':
      case '--version':
        options.version = true;
        break;
      case '-q':
      case '--quiet':
        options.quiet = true;
        break;
      case '--strict':
        options.strict = true;
        break;
      case '-e':
      case '--effect':
        options.effect = oneOf(next(i, arg), PRESET_NAMES, '--effect');
        i += 1;
        break;
      case '-f':
      case '--format':
        options.format = oneOf(next(i, arg), FORMATS, '--format');
        formatGiven = true;
        i += 1;
        break;
      case '-o':
      case '--out':
        options.out = next(i, arg);
        i += 1;
        break;
      case '--out-dir':
        options.outDir = next(i, arg);
        i += 1;
        break;
      case '-d':
      case '--duration':
        options.duration = number(next(i, arg), '--duration');
        i += 1;
        break;
      case '--delay':
        options.delay = number(next(i, arg), '--delay');
        i += 1;
        break;
      case '--stagger':
        options.stagger = number(next(i, arg), '--stagger');
        i += 1;
        break;
      case '--easing':
        options.easing = oneOf(next(i, arg), EASING_NAMES, '--easing');
        i += 1;
        break;
      case '--loop':
        options.loop = oneOf(next(i, arg), LOOPS, '--loop');
        i += 1;
        break;
      case '--fps':
        options.fps = number(next(i, arg), '--fps');
        i += 1;
        break;
      case '--direction':
        options.direction = oneOf(next(i, arg), DIRECTIONS, '--direction');
        i += 1;
        break;
      case '--degrees':
        options.degrees = number(next(i, arg), '--degrees');
        i += 1;
        break;
      case '--height':
        options.height = number(next(i, arg), '--height');
        i += 1;
        break;
      case '--to-path':
        options.toPath = next(i, arg);
        i += 1;
        break;
      case '--shapes':
        options.shapes = next(i, arg)
          .split(',')
          .map((id) => id.trim())
          .filter((id) => id !== '');
        i += 1;
        break;
      default:
        if (arg.startsWith('-') && arg !== '-') throw new UsageError(`unknown option: ${arg}`);
        options.inputs.push(arg);
    }
  }

  // `-o icon.css` is enough to mean CSS; an explicit `--format` still wins.
  if (!formatGiven && options.out) {
    options.format = formatFromPath(options.out) ?? options.format;
  }

  if (options.out && options.outDir) {
    throw new UsageError('--out and --out-dir cannot both be given');
  }
  if (options.out && options.inputs.length > 1) {
    throw new UsageError('--out writes one file; use --out-dir for several inputs');
  }
  if (options.fps <= 0) throw new UsageError('--fps must be greater than zero');
  if (options.duration <= 0) throw new UsageError('--duration must be greater than zero');

  return options;
}

export { DEFAULTS, LOOPS };
