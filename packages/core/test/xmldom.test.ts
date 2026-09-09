import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { DOMParser as XmlDomParser } from '@xmldom/xmldom';
import { parseSvg, type MinimalDomParser } from '../src/parse/index.js';
import { animateAll, createSpec } from '../src/spec.js';
import { toCss } from '../src/render/css.js';
import { toLottie } from '../src/render/lottie.js';

/**
 * `parseSvg` takes any DOM parser, not only the browser's, because the CLI
 * runs on Node where there is no DOM. The type that expresses this is loose by
 * necessity, so what actually holds the contract is this file: it runs the
 * whole parse through a non-browser implementation and insists the result is
 * indistinguishable from jsdom's.
 *
 * If a change here starts failing, the parser reached for a DOM member that
 * server-side implementations do not have. That is the bug — not this test.
 */
const jsdom = new new JSDOM().window.DOMParser();
const xmldom = new XmlDomParser({ onError: () => {} });

/** Everything the exporters produce, so a difference anywhere shows up here. */
function exported(svg: string, domParser: MinimalDomParser) {
  const parsed = parseSvg(svg, { domParser });
  const spec = animateAll(createSpec(parsed, { fps: 30 }), 'strokeDraw', { duration: 1 });
  return {
    ids: parsed.nodes.map((node) => node.id),
    viewBox: parsed.viewBox,
    warnings: parsed.warnings.map((warning) => `${warning.code}:${warning.subject ?? ''}`),
    css: toCss(spec).css,
    html: toCss(spec).html,
    lottie: JSON.stringify(toLottie(spec).animation),
  };
}

const CASES: Record<string, string> = {
  'a plain shape': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000">
    <path id="tick" d="M20 6 9 17l-5-5" />
  </svg>`,

  'every shape element': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <rect id="r" x="1" y="1" width="4" height="8" rx="1" />
    <circle id="c" cx="12" cy="12" r="5" />
    <ellipse id="e" cx="6" cy="18" rx="4" ry="2" />
    <line id="l" x1="0" y1="0" x2="10" y2="10" />
    <polygon id="p" points="1,1 5,1 3,5" />
    <polyline id="pl" points="0,0 2,2 4,0" />
  </svg>`,

  'nested transforms': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <g transform="translate(3 4) rotate(30)"><g transform="scale(2) skewX(10)">
      <rect id="r" width="4" height="4" />
    </g></g>
  </svg>`,

  'gradients with href inheritance': `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24">
    <defs>
      <linearGradient id="base"><stop offset="0" stop-color="#f00" /><stop offset="1" stop-color="#00f" stop-opacity="0.5" /></linearGradient>
      <linearGradient id="derived" xlink:href="#base" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(45)" />
      <radialGradient id="rad" cx="30%" cy="40%" r="60%" fx="10%" spreadMethod="reflect"><stop offset="0" stop-color="#0f0" /><stop offset="1" stop-color="#000" /></radialGradient>
    </defs>
    <rect id="a" width="24" height="12" fill="url(#derived)" />
    <rect id="b" y="12" width="24" height="12" fill="url(#rad)" stroke="url(#base)" />
  </svg>`,

  'presentation attributes and inline style': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <g fill="#123456" opacity="0.8">
      <rect id="r" width="4" height="4" style="stroke: #abc; stroke-width: 2; stroke-linecap: round" />
    </g>
  </svg>`,

  'unsupported elements still warn': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <text id="t" x="0" y="10">hi</text>
    <use href="#nope" />
    <rect id="r" width="4" height="4" />
  </svg>`,

  'entities and comments': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <!-- a comment --><rect id="a&amp;b" width="4" height="4" />
  </svg>`,
};

describe('parsing without a browser DOM', () => {
  it.each(Object.entries(CASES))('%s survives identically', (_name, svg) => {
    expect(exported(svg, xmldom)).toEqual(exported(svg, jsdom));
  });

  it('strips scripts and event handlers, which needs parentNode.removeChild', () => {
    // The reason this is called out separately: `Element.remove()` does not
    // exist outside the browser, and the sanitizer used to call it. Under
    // xmldom that threw, so a hostile file crashed the CLI instead of being
    // cleaned. A silent regression here would be worse — markup with a live
    // script tag in it.
    const hostile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
      <script>alert(1)</script>
      <rect id="r" width="4" height="4" onclick="alert(2)" />
      <a href="javascript:alert(3)"><circle id="c" cx="2" cy="2" r="1" /></a>
    </svg>`;

    const viaXmldom = exported(hostile, xmldom);
    expect(viaXmldom).toEqual(exported(hostile, jsdom));

    for (const forbidden of ['<script', 'onclick', 'javascript:', 'alert(']) {
      expect(viaXmldom.html).not.toContain(forbidden);
    }
    expect(viaXmldom.warnings.some((warning) => warning.startsWith('removed-for-safety'))).toBe(
      true,
    );
  });

  it('reports a document with no root rather than pretending it parsed', () => {
    // xmldom throws where jsdom returns an empty document; both are failures,
    // and the CLI turns either into a message naming the file.
    expect(() => parseSvg('not svg at all', { domParser: xmldom })).toThrow();
    expect(parseSvg('not svg at all', { domParser: jsdom }).warnings[0]?.code).toBe(
      'empty-document',
    );
  });
});
