/** How many colors the lines other than the trunk take turns with. */
export const LINE_COLORS = 6;

/**
 * The color of a line of history: 0 for the trunk, 1 to `LINE_COLORS` for others. Null is for a
 * column that several lines share.
 */
export type LaneColor = number | null;

export interface Lane {
  column: number;
  color: LaneColor;
}

/** What the graph draws beside one commit. */
export interface GraphRow {
  dot: Lane & { color: number };
  /** The line that comes down to the dot, unless the commit is the tip of its branch. */
  above: LaneColor | undefined;
  /** Lines from further right that come down to the dot and end there. */
  joining: Lane[];
  /** Lines that go past the commit. */
  passing: Lane[];
  /** Lines from the dot down to a column, one for each parent. */
  links: Lane[];
}

export interface Graph {
  rows: GraphRow[];
  columns: number;
}

interface Node {
  sha: string;
  parents: string[];
}

/** A line on its way down to a commit. */
interface Line {
  to: string;
  color: number;
  /** False while the column is only kept free for it. */
  drawn: boolean;
}

/**
 * Gives each line of history a column. The commits come with children before their parents. The
 * line to `trunk` has the first column to itself, and the lines past `maxColumns` share the last.
 */
export function layOut(commits: Node[], trunk: string | null, maxColumns: number): Graph {
  const lines: (Line | null)[] = trunk ? [{ to: trunk, color: 0, drawn: false }] : [];
  let lastColor = 0;
  /** The next in turn that no line beside it has. */
  const newColor = () => {
    const inTurn = Array.from({ length: LINE_COLORS }, (_, i) => ((lastColor + i) % LINE_COLORS) + 1);
    lastColor = inTurn.find((color) => !lines.some((line) => line?.color === color)) ?? inTurn[0];
    return lastColor;
  };
  const wide = commits.map(({ sha, parents }): GraphRow => {
    const found = lines.findIndex((line) => line?.to === sha);
    const column = found < 0 ? freeColumn(lines) : found;
    const line = lines[column];
    const color = line?.color ?? newColor();
    lines[column] = null;
    const joining: Lane[] = [];
    const passing: Lane[] = [];
    lines.forEach((line, column) => {
      if (!line?.drawn) return;
      (line.to === sha ? joining : passing).push({ column, color: line.color });
      if (line.to === sha) lines[column] = null;
    });
    const links = parents.map((parent, index): Lane => {
      // Joins a line that leads there already, which keeps the graph narrow. The line to the first
      // parent never moves right for that, so that the trunk stays where it is.
      const joined = lines.findIndex((line) => line?.to === parent);
      if (joined >= 0 && (index > 0 || joined < column)) {
        const other = lines[joined]!;
        other.drawn = true;
        return { column: joined, color: index === 0 ? color : other.color };
      }
      const next = index === 0 ? column : freeColumn(lines);
      const own = index === 0 ? color : newColor();
      lines[next] = { to: parent, color: own, drawn: true };
      return { column: next, color: own };
    });
    while (lines.length > 0 && !lines[lines.length - 1]) lines.pop();
    return { dot: { column, color }, above: line?.drawn ? color : undefined, joining, passing, links };
  });
  const columns = 1 + Math.max(0, ...wide.map(lastColumn));
  if (columns <= maxColumns) return { rows: wide, columns };
  return { rows: wide.map((row) => narrow(row, maxColumns - 1)), columns: maxColumns };
}

function freeColumn(lines: (Line | null)[]): number {
  const free = lines.indexOf(null);
  return free < 0 ? lines.length : free;
}

/** The column furthest right that has something at this commit. */
export function lastColumn({ dot, joining, passing, links }: GraphRow): number {
  return Math.max(dot.column, ...[...joining, ...passing, ...links].map(({ column }) => column));
}

/** Moves what is right of the column `last` into it. */
function narrow({ dot, above, joining, passing, links }: GraphRow, last: number): GraphRow {
  const isKept = ({ column }: Lane) => column < last;
  const shared: Lane = { column: last, color: null };
  const squeeze = (lanes: Lane[]) =>
    lanes.every(isKept) ? lanes : [...lanes.filter(isKept), shared];
  if (isKept(dot)) {
    return { dot, above, joining: squeeze(joining), passing: squeeze(passing), links: squeeze(links) };
  }
  // The shared line stops at the dot and goes on below it, rather than through it.
  const isPassed = !passing.every(isKept);
  return {
    dot: { ...dot, column: last },
    above: above !== undefined || isPassed ? null : undefined,
    joining: [],
    passing: passing.filter(isKept),
    links: isPassed ? [...links.filter(isKept), shared] : squeeze(links),
  };
}
