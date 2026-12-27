import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

interface NoticeProps {
  message: string;
  actions?: { label: string; onPress: () => void }[];
  theme: PluginTheme;
}

/** A line above the editor about something the user has to know or decide. */
export function Notice({ message, actions = [], theme }: NoticeProps) {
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
      message: { flex: 1, paddingVertical: 12, color: theme.colors.foreground },
      action: { paddingHorizontal: 8, paddingVertical: 12 },
      label: { color: theme.colors.accent, fontWeight: "600" as const },
    }),
    [theme],
  );
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <Text style={styles.message}>{message}</Text>
      {actions.map(({ label, onPress }) => (
        <Pressable key={label} accessibilityRole="button" style={styles.action} onPress={onPress}>
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
