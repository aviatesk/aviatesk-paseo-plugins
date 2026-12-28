import type { PluginTheme } from "@getpaseo/plugin";
import { memo, type ReactElement } from "react";
import { View, type ViewStyle } from "react-native";
import { type GraphRow, type LaneColor, lastColumn } from "./lanes";

/** More would leave too little of a phone's width for the subjects. */
export const MAX_COLUMNS = 6;

const COLUMN = 14;
const MARGIN = 14;
const LINE = 2;
const DOT = 10;
const CORNER = 7;
/** `LINE_COLORS` of them, told apart from each other and from the usual accent, light or dark. */
const COLORS = ["#3b82f6", "#d97706", "#db2777", "#0891b2", "#8b5cf6", "#dc2626"];

/** The space that the graph takes beside one commit. */
export function graphWidth(row: GraphRow): number {
  return MARGIN + (lastColumn(row) + 1) * COLUMN + 2;
}

/** The trunk has the accent, and a line that stands for several is gray. */
function colorOf(color: LaneColor, { colors }: PluginTheme): string {
  if (color === null) return colors.foregroundMuted;
  return color === 0 ? colors.accent : COLORS[color - 1];
}

interface GraphLinesProps {
  row: GraphRow;
  /** How far the center of the dot is from the top of the row. */
  dotAt: number;
  /** A dot that is not filled is a commit that no remote has. */
  filled: boolean;
  theme: PluginTheme;
}

/**
 * The part of the graph beside one commit. Plain views draw it, so that the lines reach the next
 * commit whatever the height of the row.
 */
export const GraphLines = memo(function GraphLines({ row, dotAt, filled, theme }: GraphLinesProps) {
  const { dot, above, joining, passing, links } = row;
  const center = MARGIN + dot.column * COLUMN;
  const lines: ReactElement[] = [];
  const draw = (color: LaneColor, style: ViewStyle) =>
    lines.push(
      <View
        key={lines.length}
        style={{ position: "absolute", borderColor: colorOf(color, theme), ...style }}
      />,
    );
  const vertical = (column: number): ViewStyle => ({
    left: MARGIN + column * COLUMN - LINE / 2,
    borderLeftWidth: LINE,
  });

  if (above !== undefined) {
    draw(above, { ...vertical(dot.column), top: 0, height: dotAt - DOT / 2 });
  }
  // Around a corner: from the column to the height of the dot, and along to it.
  const corner = (column: number): ViewStyle => {
    const isRight = column > dot.column;
    const end = MARGIN + column * COLUMN;
    return {
      left: isRight ? center + DOT / 2 : end - LINE / 2,
      width: Math.abs(end - center) - DOT / 2 + LINE / 2,
      ...(isRight ? { borderRightWidth: LINE } : { borderLeftWidth: LINE }),
    };
  };
  for (const { column, color } of joining) {
    draw(color, {
      ...corner(column),
      top: 0,
      height: dotAt + LINE / 2,
      borderBottomWidth: LINE,
      borderBottomRightRadius: CORNER,
    });
  }
  for (const { column, color } of links) {
    if (column === dot.column) {
      draw(color, { ...vertical(column), top: dotAt + DOT / 2, bottom: 0 });
      continue;
    }
    // One that goes past already is only met, so that it keeps its color.
    const isMet = passing.some((line) => line.column === column);
    draw(color, {
      ...corner(column),
      top: dotAt - LINE / 2,
      ...(isMet ? { height: LINE + CORNER } : { bottom: 0 }),
      borderTopWidth: LINE,
      ...(column > dot.column
        ? { borderTopRightRadius: CORNER }
        : { borderTopLeftRadius: CORNER }),
    });
  }

  for (const { column, color } of passing) draw(color, { ...vertical(column), top: 0, bottom: 0 });

  const color = colorOf(dot.color, theme);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, bottom: 0 }}>
      {lines}
      <View
        style={{
          position: "absolute",
          left: center - DOT / 2,
          top: dotAt - DOT / 2,
          width: DOT,
          height: DOT,
          borderRadius: DOT / 2,
          borderWidth: LINE,
          borderColor: color,
          backgroundColor: filled ? color : undefined,
        }}
      />
    </View>
  );
});
