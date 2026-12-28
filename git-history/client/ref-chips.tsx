import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Ref } from "../shared/history";

/** How many are shown before the commit is tapped. */
const FEW = 2;

interface RefChipsProps {
  refs: Ref[];
  all: boolean;
  theme: PluginTheme;
  /** That of a line of text, so that the dot of the graph is level with the first chips. */
  height: number;
}

/** The branches and tags at a commit. What is checked out stands out. */
export function RefChips({ refs, all, theme, height }: RefChipsProps) {
  const styles = useStyles(theme, height);
  const shown = all ? refs : refs.slice(0, FEW);
  const hidden = refs.length - shown.length;
  return (
    <View style={[styles.chips, all && styles.wrapped]}>
      {shown.map((ref, index) => (
        <View
          key={ref.kind + ref.name}
          style={[
            styles.chip,
            index > 0 && !all && styles.later,
            ref.current && styles.current,
          ]}
        >
          {ref.kind === "tag" ? (
            <Icon name="Tag" size={11} color={theme.colors.foregroundMuted} />
          ) : null}
          <Text
            style={[styles.name, ref.current && styles.currentName]}
            numberOfLines={all ? undefined : 1}
          >
            {ref.name}
            {ref.remotes.length > 0 ? (
              <Text style={ref.current ? styles.currentName : styles.muted}>
                {` · ${ref.remotes.join(" · ")}`}
              </Text>
            ) : null}
          </Text>
        </View>
      ))}
      {hidden > 0 ? <Text style={styles.muted}>+{hidden}</Text> : null}
    </View>
  );
}

function useStyles({ colors, fontSize }: PluginTheme, height: number) {
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        chips: { flexDirection: "row", alignItems: "center", gap: 6 },
        wrapped: { flexWrap: "wrap" },
        chip: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          flexShrink: 1,
          minHeight: height,
          paddingHorizontal: 7,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface2,
        },
        // Keeps its width when the first is long.
        later: { flexShrink: 0, maxWidth: "45%" },
        current: { borderColor: colors.accent, backgroundColor: colors.accent },
        name: { flexShrink: 1, minWidth: 0, color: colors.foreground, fontSize: small },
        currentName: { color: colors.accentForeground, fontSize: small },
        muted: { color: colors.foregroundMuted, fontSize: small },
      }),
    [colors, small, height],
  );
}
