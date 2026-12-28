import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { View as HistoryView } from "../shared/history";

const VIEWS: [view: HistoryView, label: string][] = [
  ["branch", "This branch"],
  ["all", "All branches"],
];

interface ViewSwitchProps {
  view: HistoryView;
  theme: PluginTheme;
  onChange: (view: HistoryView) => void;
}

/** Chooses whose commits are listed. */
export function ViewSwitch({ view, theme, onChange }: ViewSwitchProps) {
  const styles = useStyles(theme);
  return (
    <View accessibilityRole="tablist" style={styles.views}>
      {VIEWS.map(([each, label]) => (
        <Pressable
          key={each}
          accessibilityRole="tab"
          aria-selected={each === view}
          style={[styles.view, each === view && styles.selected]}
          onPress={() => onChange(each)}
        >
          <Text style={[styles.label, each === view && styles.selectedLabel]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        views: {
          flexDirection: "row",
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 6,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        view: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: "transparent",
        },
        selected: { backgroundColor: colors.surface2, borderColor: colors.border },
        label: { color: colors.foregroundMuted, fontSize: small },
        selectedLabel: { color: colors.foreground },
      }),
    [colors, small],
  );
}
