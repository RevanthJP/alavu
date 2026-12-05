// Where the tour's highlight box and card go. Pure geometry so it can be tested without a browser.
// All rects are in the same coordinates (relative to the app box).

export type Box = { top: number; left: number; right: number; bottom: number };

export type TourInput = {
  /** Rects of the target and everything drawn inside it (the + button sits above its tab bar). */
  parts: Box[];
  /** What the user can actually see: inside the safe areas and above Safari's toolbar. */
  area: Box;
  /** Content the target is clipped by, e.g. the scroller between the sticky top bar and the tab bar. */
  clip?: Box;
  /** Controls the card should not cover (the mic, "Type what you'd say"), with a weight: higher is kept clear first. */
  keep: (Box & { weight?: number })[];
  /** Card height in px (its width is fixed by CSS). */
  cardH: number;
  /** The target sits in a bottom bar: the card goes above it. */
  bar: boolean;
};

export type TourPlacement = { spot: Box; cardTop: number; /** weighted count of key controls the card covers */ covered: number };

export const PAD = 8; // even padding round the target
export const EDGE = 4; // the highlight's 3px outline stays inside the visible area
export const GAP = 16; // clear gap between the highlight and the card
export const MARGIN = 8; // card distance from the visible edges

const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
const overlap = (a: Box, b: Box): number =>
  area({ top: Math.max(a.top, b.top), left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });

export function unionOf(parts: Box[]): Box {
  const ok = parts.filter((p) => p.right > p.left && p.bottom > p.top);
  return ok.reduce((u, p) => ({ top: Math.min(u.top, p.top), left: Math.min(u.left, p.left), right: Math.max(u.right, p.right), bottom: Math.max(u.bottom, p.bottom) }), ok[0] ?? { top: 0, left: 0, right: 0, bottom: 0 });
}

export function placeTour(inp: TourInput): TourPlacement {
  const A = inp.area;
  const u = unionOf(inp.parts);
  const c = inp.clip;
  // The part of the target that can be seen.
  const seen: Box = {
    top: Math.max(u.top, c?.top ?? -Infinity, A.top),
    left: Math.max(u.left, c?.left ?? -Infinity, A.left),
    right: Math.min(u.right, c?.right ?? Infinity, A.right),
    bottom: Math.min(u.bottom, c?.bottom ?? Infinity, A.bottom),
  };
  // Even padding, then kept inside the visible area.
  let spot: Box = {
    top: Math.max(seen.top - PAD, A.top + EDGE),
    left: Math.max(seen.left - PAD, A.left + EDGE),
    right: Math.min(seen.right + PAD, A.right - EDGE),
    bottom: Math.min(seen.bottom + PAD, A.bottom - EDGE),
  };

  const h = inp.cardH;
  const keep = inp.keep.filter((k) => overlap(k, spot) === 0);
  // Covering any part of a control counts in full: a half-hidden button is as bad as a hidden one.
  const coverAt = (y: number) => {
    const card: Box = { top: y, bottom: y + h, left: A.left, right: A.right };
    return keep.reduce((s, k) => s + (overlap(card, { ...k, top: k.top - 4, bottom: k.bottom + 4 }) > 0 ? (k.weight ?? 1) : 0), 0);
  };
  const lo = A.top + MARGIN;
  const hi = A.bottom - MARGIN - h;
  const aboveY = spot.top - GAP - h;
  const belowY = spot.bottom + GAP;
  const canAbove = aboveY >= lo;
  const canBelow = !inp.bar && belowY <= hi;

  if (!canAbove && !canBelow) {
    // A target too tall to leave room for the card (a long list with large text, or one that cannot scroll any
    // further): the card goes under the top of it (where a list starts) unless that leaves too little to see.
    if (inp.bar) return { spot, cardTop: Math.max(lo, aboveY), covered: coverAt(Math.max(lo, aboveY)) };
    const under = hi - GAP - spot.top; // card at the bottom
    const over = spot.bottom - (lo + h + GAP); // card at the top
    if (under >= Math.min(over, 120)) return { spot: { ...spot, bottom: Math.max(spot.top + 1, hi - GAP) }, cardTop: hi, covered: coverAt(hi) };
    return { spot: { ...spot, top: Math.min(spot.bottom - 1, lo + h + GAP) }, cardTop: lo, covered: coverAt(lo) };
  }

  // Slide the card away from the highlight until it clears the controls it must not cover; never onto the highlight.
  let best = { y: canAbove ? aboveY : belowY, cost: Infinity, covered: 0 };
  const consider = (y: number, dist: number) => {
    const covered = coverAt(y);
    const cost = covered * 1e6 + dist;
    if (cost < best.cost) best = { y, cost, covered };
  };
  // Below is the natural reading order for targets in the page; above costs a little more.
  if (canBelow) for (let y = belowY; y <= hi; y += 2) consider(y, y - belowY);
  if (canAbove) for (let y = aboveY; y >= lo; y -= 2) consider(y, aboveY - y + (inp.bar ? 0 : 24));
  return { spot, cardTop: best.y, covered: best.covered };
}
