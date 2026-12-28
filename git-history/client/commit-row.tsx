import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Commit } from "../shared/history";
import { CommitMessage } from "./commit-message";
import { GraphLines, graphWidth } from "./graph-lines";
import type { GraphRow } from "./lanes";
import { RefChips } from "./ref-chips";
import { dateAndTime, timeAgo } from "./time";

interface CommitRowProps {
  cwd: string;
  commit: Commit;
  graph: GraphRow;
  expanded: boolean;
  now: number;
  theme: PluginTheme;
  onToggle: (sha: string) => void;
  onOpenDiff: (sha: string) => void;
}

/** A commit beside its part of the graph. A tap shows its whole message. */
export const CommitRow = memo(function CommitRow(props: CommitRowProps) {
  const { cwd, commit, graph, expanded, now, theme, onToggle, onOpenDiff } = props;
  const date = new Date(commit.date);
  const line = Math.round((theme.fontSize?.base ?? 14) * 1.4);
  const styles = useStyles(theme, line, graphWidth(graph));
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={expanded}
        aria-valuetext={commit.pushed ? "Pushed" : "Not pushed"}
        style={styles.header}
        onPress={() => onToggle(commit.sha)}
      >
        <View style={styles.summary}>
          {commit.refs.length > 0 ? (
            <RefChips refs={commit.refs} all={expanded} theme={theme} height={line} />
          ) : null}
          <Text style={styles.subject} numberOfLines={expanded ? undefined : 2}>
            {commit.subject}
          </Text>
          <Text style={styles.detail} numberOfLines={1}>
            {commit.shortSha} ·{" "}
            {expanded ? dateAndTime(date) : `${timeAgo(date, now)} · ${commit.author}`}
          </Text>
        </View>
        <Icon
          name={expanded ? "ChevronDown" : "ChevronRight"}
          size={16}
          color={theme.colors.foregroundMuted}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.message}>
          <CommitMessage cwd={cwd} commit={commit} theme={theme} onOpenDiff={onOpenDiff} />
        </View>
      ) : null}
      <View style={styles.border} />
      <GraphLines row={graph} dotAt={PADDING + line / 2} filled={commit.pushed} theme={theme} />
    </View>
  );
});

const PADDING = 10;

function useStyles({ colors, fontSize }: PluginTheme, line: number, graph: number) {
  const base = fontSize?.base ?? 14;
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        row: { position: "relative" },
        header: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingLeft: graph,
          paddingRight: 12,
          paddingVertical: PADDING,
        },
        summary: { flex: 1, minWidth: 0, gap: 3 },
        subject: { color: colors.foreground, fontSize: base, lineHeight: line },
        detail: { color: colors.foregroundMuted, fontSize: small },
        message: { paddingLeft: graph },
        // Leaves the graph out, where it would cut the lines.
        border: {
          position: "absolute",
          left: graph,
          right: 0,
          bottom: 0,
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.border,
        },
      }),
    [colors, base, small, line, graph],
  );
}
