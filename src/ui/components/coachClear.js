/**
 * How far to scroll the page so a line clears a docked coach (Q-130, F-14).
 * Pure: viewport px in, px out, so it is unit-tested.
 *
 * line:  the line being worked on, { x, y, w, h } (viewport).
 * dock:  the coach's resting box, { left, right, top } (viewport).
 * top:   the lowest y the line may rise to (under the sticky header).
 * room:  how far the page can still scroll down.
 * gap:   space kept between the line and the dock.
 *
 * Returns { dy, clear }: dy >= 0 is the scroll (0 = none needed or none
 * possible); clear says whether the line ends up off the dock.
 */
export function lineClearScroll({ line, dock, top = 0, room = 0, gap = 12 } = {}) {
  if (!line || !dock || !(line.h > 0)) return { dy: 0, clear: true };
  const across = line.x < dock.right && line.x + line.w > dock.left;
  const need = line.y + line.h + gap - dock.top;
  if (!across || need <= 0) return { dy: 0, clear: true };
  const dy = Math.max(0, Math.min(need, room, line.y - top));
  return { dy: Math.round(dy), clear: dy >= need };
}
