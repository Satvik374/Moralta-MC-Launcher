// Pick dark or light ink for a background colour, so text stays readable
// on any colour the user picks for an instance.

const DARK_INK = '#14110c'
const LIGHT_INK = '#fffdf8'

const channel = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)

const luminanceOf = (r: number, g: number, b: number): number =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)

const DARK_INK_LUMINANCE = luminanceOf(0.07, 0.06, 0.045)

/** Ink colour to use on top of `color`. Falls back to light ink if the colour is not a hex value. */
export function contrastInk(color?: string | null): string {
  const hex = (color || '').trim().replace('#', '')
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((part) => part + part)
          .join('')
      : hex
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return LIGHT_INK
  const rgb = [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16) / 255)
  const luminance = luminanceOf(rgb[0], rgb[1], rgb[2])
  const contrastDark = (luminance + 0.05) / (DARK_INK_LUMINANCE + 0.05)
  const contrastLight = 1.05 / (luminance + 0.05)
  return contrastDark >= contrastLight ? DARK_INK : LIGHT_INK
}
