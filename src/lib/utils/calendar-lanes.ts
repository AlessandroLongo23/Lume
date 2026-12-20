export interface LaneItem {
  key: string;
  start: number; // ms
  end: number; // ms
  /** Time ranges where the block shows text (its header, each service's name
   *  and time). Nothing may be drawn over them. */
  textZones: [number, number][];
}

export interface LanePlacement {
  /** Left edge inside the usable width of the column, as a CSS length expression. */
  left: string;
  /** Width, as a CSS length expression. */
  width: string;
  /** Drawn over an earlier block that is still running when this one starts. */
  stacked: boolean;
}

/** The column minus the double-booking strip on its right (see components.css). */
const USABLE = '(100% - var(--cal-gutter, 0rem))';
/** How far a stacked block sits to the right of the block it covers: enough to
 *  leave a strip of the earlier block (and its colour) visible down its side. */
const CASCADE_INDENT = '1.5rem';

interface Group {
  /** Items this group is drawn on top of. Empty for a group on the column floor. */
  parents: LaneItem[];
  /** Side-by-side columns; items in one column never overlap in time. */
  columns: LaneItem[][];
}

const overlaps = (a: { start: number; end: number }, s: number, e: number) => a.start < e && a.end > s;

/**
 * Places a double-booked operator's items, cascading like Google Calendar
 * wherever that hides no text.
 *
 * - An item that starts while earlier items are still running is drawn on top
 *   of them, indented from the left edge of the rightmost one and running to
 *   the right edge, as long as it covers none of their text. The earlier items
 *   keep their full width and their colour shows down the left.
 * - When it would cover text (it starts on another item's header, or a service
 *   of that item begins under it), it goes side by side with that item instead.
 *
 * Every item ends at the usable right edge, so nothing is ever left free to the
 * right of the blocks except the strip itself.
 */
export function computeLanes(items: LaneItem[]): Map<string, LanePlacement> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const groups: Group[] = [];
  const groupOf = new Map<LaneItem, number>();
  const placed: LaneItem[] = [];

  for (const item of sorted) {
    const running = placed.filter((p) => overlaps(p, item.start, item.end));
    const hidden = running.filter((p) => p.textZones.some(([s, e]) => s < item.end && e > item.start));

    if (hidden.length) {
      // Share the width of the topmost group whose text it would cover.
      const index = Math.max(...hidden.map((p) => groupOf.get(p)!));
      const { columns } = groups[index];
      const free = columns.find((col) => col.every((c) => !overlaps(c, item.start, item.end)));
      if (free) free.push(item);
      else columns.push([item]);
      groupOf.set(item, index);
    } else {
      groups.push({ parents: running, columns: [[item]] });
      groupOf.set(item, groups.length - 1);
    }
    placed.push(item);
  }

  // Groups are positioned in creation order, so every parent already has a left.
  const out = new Map<string, LanePlacement>();
  for (const { parents, columns } of groups) {
    const spanLeft = parents.length
      ? `calc(max(${parents.map((p) => out.get(p.key)!.left).join(', ')}) + ${CASCADE_INDENT})`
      : '0px';
    const span = `(${USABLE} - ${spanLeft})`;
    columns.forEach((col, index) => {
      const left = index === 0 ? spanLeft : `calc(${spanLeft} + ${span} * ${index} / ${columns.length})`;
      for (const item of col) {
        out.set(item.key, { left, width: `calc(${span} / ${columns.length})`, stacked: parents.length > 0 });
      }
    });
  }

  return out;
}

/** Placement of an item that overlaps nothing: the full usable width. */
export const FULL_WIDTH: LanePlacement = { left: '0px', width: `calc(${USABLE})`, stacked: false };

/** Horizontal position of a fiche block inside its column, with the 0.125rem
 *  inset on each side that keeps neighbouring blocks apart. */
export function laneStyle({ left, width }: LanePlacement): { left: string; width: string } {
  return {
    left: `calc(${left} + 0.125rem)`,
    width: `calc(${width} - 0.25rem)`,
  };
}
