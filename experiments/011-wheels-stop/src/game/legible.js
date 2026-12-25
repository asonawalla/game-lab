// Can words be read on a picture? Words stand straight on one behind the menu, after a landing and after a crash, white or in ink, without a plate or a shadow under them. So the picture
// is measured where they will stand, and when neither color can be read there, it is drawn a little darker or brighter until one can. Pure: whoever asks does the drawing.
export const LEGIBLE = {
  small: 4.5, large: 3,        // contrast against the picture that letters need, and that large ones (24 px semibold and up) and stars need
  ink: 0.0091,                 // the luminance of #16181a
  darker: 1.4,                 // darker looks better than brighter, even when it is that much farther
};

const line = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** The luminance of a color [red, green, blue], 0 to 255 each. */
export const luminance = ([r, g, b]) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b);
/** Those of all pixels of some pictures (red, green, blue, alpha, one byte each), the darkest first; and how bright the picture is where the share k of it is darker. */
export function luminances(...pictures) { const all = []; for (const px of pictures) for (let i = 0; i < px.length; i += 4) all.push(luminance([px[i], px[i + 1], px[i + 2]])); return all.sort((a, b) => a - b); }
export const share = (all, k) => all[Math.min(all.length - 1, Math.floor(all.length * k))] ?? 0;
/** The contrast between two luminances, 1 to 21. */
export const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** A line of words in pieces that are about as wide as high: a painted stripe through one word would be lost among all the pixels behind the line. */
export function pieces(box) {
  const wide = box.x1 - box.x0, n = Math.max(1, Math.round(wide / Math.max(1, box.y1 - box.y0)));
  return Array.from({ length: n }, (_, i) => ({ ...box, x0: box.x0 + wide * i / n, x1: box.x0 + wide * (i + 1) / n }));
}

/** { white, ink }: how well letters can be read on a ground that is no darker than low and no brighter than high, luminances from 0 to 1. */
export const contrasts = ({ low, high }) => ({ white: 1.05 / (high + 0.05), ink: (low + 0.05) / (LEGIBLE.ink + 0.05) });

/**
 * shoot(light) draws the picture in this light and says how bright it is behind the words, [{ low, high, need }], one for each. Tries the light as it is, and then so many steps darker and brighter: nudges = [darker, brighter]; darker: see LEGIBLE.
 * Returns { tone, light, score }: tone 'dark' = a dark ground for white letters, 'light' = a bright one for ink. score: the poorest contrast as a share of what is needed; below 1 nothing has
 * helped, and this is the best there is. The picture drawn last is the one in that light, unless the score is below 1. null when there are no words.
 */
export function findLight(shoot, { light, nudge, nudges, darker = LEGIBLE.darker }) {
  let best = null, first = null;
  const good = (k) => {
    const spots = shoot(k); first ||= spots; if (!spots.length) return true; let white = 1e9, ink = 1e9;
    for (const s of spots) { const c = contrasts(s); white = Math.min(white, c.white / s.need); ink = Math.min(ink, c.ink / s.need); }
    const score = white >= 1 ? white : Math.max(white, ink); if (!best || score > best.score) best = { tone: score === white ? 'dark' : 'light', light: k, score }; return score >= 1;
  };
  if (good(light)) return best;
  let down = 0, up = 0; for (const { low, high, need } of first) { down = Math.max(down, high / (1.05 / need - 0.05)); up = Math.max(up, (need * (LEGIBLE.ink + 0.05) - 0.05) / Math.max(low, 1e-6)); }      // so much darker for white letters, or brighter for ink: first whichever is the shorter way
  const ways = [[1 / nudge, nudges[0], down], [nudge, nudges[1], up]];
  for (const [step, most, much] of down < darker * up ? ways : ways.reverse()) for (let i = 1; i <= most; i++) if ((i === most || nudge ** (i * 2) >= much) && good(light * step ** i)) return best;      // a picture that gets less light gets darker by no more than the square of that: steps that cannot be enough are not drawn, except for the last one, which may be the best there is
  return best;
}
