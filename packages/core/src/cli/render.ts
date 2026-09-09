import { easing } from '../easing.js';
import { animateAll, createSpec, createTrack } from '../spec.js';
import { parseSvg, type MinimalDomParser } from '../parse/index.js';
import { toCss } from '../render/css.js';
import { toDotLottie } from '../render/dotlottie.js';
import { toLottie } from '../render/lottie.js';
import { toReact } from '../render/react.js';
import { toSvg } from '../render/svg.js';
import { toVue } from '../render/vue.js';
import type { Track, Warning } from '../types.js';
import { EXTENSIONS, UsageError, type Format, type Options } from './args.js';

/** Raised when the document itself is the problem, rather than the flags. */
export class ParseFailure extends Error {}

/** What one input file turns into: bytes to write, and what to say about it. */
export interface Rendered {
  /** Text formats stay text so stdout keeps its encoding; dotLottie is a zip. */
  content: string | Uint8Array;
  extension: string;
  binary: boolean;
  warnings: Warning[];
}

/** Only the parameters the chosen effect reads, so unrelated flags stay out. */
function paramsFor(options: Options): Track['params'] {
  switch (options.effect) {
    case 'rotate':
      return options.degrees === undefined ? {} : { degrees: options.degrees };
    case 'bounce':
      return options.height === undefined ? {} : { height: options.height };
    case 'morph':
      return options.toPath === undefined ? {} : { toPath: options.toPath };
    case 'strokeDraw':
    case 'wipe':
    case 'slide':
      return options.direction === undefined ? {} : { direction: options.direction };
    default:
      return {};
  }
}

export function render(
  svgText: string,
  options: Options,
  domParser: MinimalDomParser,
  name: string,
): Rendered {
  // Only the parse step is allowed to fail because of the file's own content.
  // Anything that throws later is a defect in this tool, and saying "cannot
  // parse" about it would send the reader to look in the wrong place.
  let parsed;
  try {
    parsed = parseSvg(svgText, { domParser });
  } catch (error) {
    throw new ParseFailure(error instanceof Error ? error.message : String(error));
  }
  const spec = createSpec(parsed, { fps: options.fps });

  const trackOptions = {
    duration: options.duration,
    delay: options.delay,
    easing: easing(options.easing),
    loop: { mode: options.loop },
    params: paramsFor(options),
  } as const;

  if (options.shapes) {
    const known = new Set(parsed.nodes.map((node) => node.id));
    const missing = options.shapes.filter((id) => !known.has(id));
    if (missing.length > 0) {
      throw new UsageError(
        `--shapes names ${missing.map((id) => `"${id}"`).join(', ')}, which ` +
          `${missing.length === 1 ? 'is' : 'are'} not in ${name}. ` +
          `It has: ${[...known].join(', ') || '(no shapes)'}`,
      );
    }
    spec.tracks = options.shapes.map((id, index) =>
      createTrack(id, options.effect, {
        ...trackOptions,
        delay: options.delay + index * options.stagger,
      }),
    );
  } else {
    Object.assign(
      spec,
      animateAll(spec, options.effect, { ...trackOptions, stagger: options.stagger }),
    );
  }

  const extension = EXTENSIONS[options.format];
  const text = (content: string, warnings: Warning[]): Rendered => ({
    content,
    extension,
    binary: false,
    warnings,
  });

  switch (options.format) {
    case 'lottie': {
      const { animation, warnings } = toLottie(spec, { name });
      return text(`${JSON.stringify(animation, null, 2)}\n`, warnings);
    }
    case 'dotlottie': {
      const { file, warnings } = toDotLottie(spec, { name });
      return { content: file, extension, binary: true, warnings };
    }
    case 'css': {
      const { css, warnings } = toCss(spec);
      return text(css.endsWith('\n') ? css : `${css}\n`, warnings);
    }
    case 'svg': {
      const { html, warnings } = toSvg(spec);
      return text(html.endsWith('\n') ? html : `${html}\n`, warnings);
    }
    case 'react': {
      const { code, warnings } = toReact(spec, { name });
      return text(code.endsWith('\n') ? code : `${code}\n`, warnings);
    }
    case 'vue': {
      const { code, warnings } = toVue(spec, { name });
      return text(code.endsWith('\n') ? code : `${code}\n`, warnings);
    }
  }

  // Unreachable: `format` is validated when the arguments are parsed.
  throw new UsageError(`unsupported format: ${options.format satisfies never as Format}`);
}
