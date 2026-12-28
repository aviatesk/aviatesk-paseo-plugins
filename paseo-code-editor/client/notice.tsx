import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

interface NoticeProps {
  message: string;
  actions?: { label: string; onPress: () => void }[];
  /** Puts the actions below the message, which may be long. */
  stacked?: boolean;
  theme: PluginTheme;
}

/** Something above the content that the user has to know or decide. */
export function Notice({ message, actions = [], stacked = false, theme }: NoticeProps) {
  const styles = useMemo(
    () => ({
      notice: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 4,
        paddingLeft: 16,
        paddingRight: 8,
        backgroundColor: theme.colors.surface1,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      stacked: { flexDirection: "column" as const, alignItems: "stretch" as const, gap: 0 },
      message: { paddingVertical: 12, color: theme.colors.foreground },
      beside: { flex: 1 },
      actions: { flexDirection: "row" as const, justifyContent: "flex-end" as const, gap: 4 },
      action: { paddingHorizontal: 8, paddingVertical: 12 },
      label: { color: theme.colors.accent, fontWeight: "600" as const },
    }),
    [theme],
  );
  return (
    <View style={[styles.notice, stacked && styles.stacked]} accessibilityRole="alert">
      <Text style={[styles.message, !stacked && styles.beside]}>{message}</Text>
      <View style={styles.actions}>
        {actions.map(({ label, onPress }) => (
          <Pressable key={label} accessibilityRole="button" style={styles.action} onPress={onPress}>
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
