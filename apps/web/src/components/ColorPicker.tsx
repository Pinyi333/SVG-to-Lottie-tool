import { useEffect, useId, useState } from 'react';
import { useI18n } from '../i18n/index.js';

/** The value a colour control holds: a CSS colour, or no colour at all. */
export const TRANSPARENT = 'transparent';

/** Colours worth one click, rather than worth finding in a picker. */
const SWATCHES = [
  '#ffffff',
  '#f1f5f9',
  '#94a3b8',
  '#0f172a',
  '#000000',
  '#fee2e2',
  '#fef3c7',
  '#dcfce7',
  '#dbeafe',
  '#ede9fe',
];

/** Six-digit hex, with or without the hash, as typed rather than as stored. */
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Expands `#abc` to `#aabbcc` so the native input always gets six digits. */
export function normalizeHex(raw: string): string | null {
  const match = HEX.exec(raw.trim());
  if (!match) return null;
  const digits = match[1]!;
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : digits;
  return `#${full.toLowerCase()}`;
}

/**
 * Picks a background colour: the platform's own colour picker for choosing one
 * by eye, a hex field for pasting one from a palette, and swatches for the
 * handful that come up constantly.
 *
 * The native `<input type="color">` is deliberate rather than lazy. It opens
 * the operating system's picker — the same saturation square, hue slider and
 * eyedropper a design tool would show — which no hand-rolled widget matches
 * for free, and which already works with a keyboard and a screen reader.
 */
export function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const inputId = useId();
  const transparent = value === TRANSPARENT;

  // The text field holds what is being typed, which is not yet a colour: a
  // half-finished "#12" must stay on screen rather than snapping back.
  const [typed, setTyped] = useState(transparent ? '' : value);
  useEffect(() => {
    setTyped(transparent ? '' : value);
  }, [value, transparent]);

  const commit = (raw: string) => {
    setTyped(raw);
    const hex = normalizeHex(raw);
    if (hex) onChange(hex);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="color"
          aria-label={t.preview.pickColor}
          // A transparent background has no colour to show, so the well falls
          // back to white rather than to an arbitrary previous choice.
          value={transparent ? '#ffffff' : (normalizeHex(value) ?? '#ffffff')}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          type="text"
          inputMode="text"
          spellCheck={false}
          aria-label={t.preview.hex}
          placeholder="#0f172a"
          value={typed}
          onChange={(event) => commit(event.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <button
          type="button"
          onClick={() => onChange(TRANSPARENT)}
          aria-pressed={transparent}
          className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs transition ${
            transparent
              ? 'border-accent bg-accent-soft font-medium dark:bg-slate-700'
              : 'border-slate-300 hover:border-accent dark:border-slate-700'
          }`}
        >
          {t.preview.transparent}
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            title={swatch}
            aria-label={swatch}
            onClick={() => onChange(swatch)}
            style={{ background: swatch }}
            className={`h-5 w-5 rounded border transition ${
              value.toLowerCase() === swatch
                ? 'border-accent ring-2 ring-accent/40'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
