import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CodeExcerpt } from "./code-excerpt";
import type { Row } from "./diagnostic-rows";
import { severityColor, severityIcons } from "./severity";

/** Enough for JETLS's explanations, but not for types that fill the screen. */
const MAX_LINES = 12;

interface RowProps<Kind extends Row> {
  row: Kind;
  theme: PluginTheme;
  onPress: (row: Row) => void;
}

interface DiagnosticRowProps extends RowProps<Extract<Row, { diagnostic: object }>> {
  withCode: boolean;
  /** Offers the diagnostic to an agent. */
  onAdd: (row: Extract<Row, { diagnostic: object }>) => void;
}

/** The name of a file above its diagnostics. A tap opens it. */
export const FileRow = memo(function FileRow({
  row,
  theme,
  onPress,
}: RowProps<Extract<Row, { count: number }>>) {
  const styles = useStyles(theme);
  const nameStart = row.path.lastIndexOf("/") + 1;
  return (
    <Pressable accessibilityRole="button" style={styles.file} onPress={() => onPress(row)}>
      <Text style={styles.path} numberOfLines={1}>
        <Text style={styles.name}>{row.path.slice(nameStart)}</Text>
        {nameStart > 0 ? `  ${row.path.slice(0, nameStart - 1)}` : ""}
      </Text>
      <Text style={styles.detail}>{row.count}</Text>
    </Pressable>
  );
});

/** A tap opens the file at the diagnostic. */
export const DiagnosticRow = memo(function DiagnosticRow({
  row,
  withCode,
  theme,
  onPress,
  onAdd,
}: DiagnosticRowProps) {
  const styles = useStyles(theme);
  const { path, diagnostic } = row;
  const { severity, line, column, message, code, excerpt } = diagnostic;
  return (
    <View style={styles.diagnostic}>
      <Pressable accessibilityRole="button" style={styles.main} onPress={() => onPress(row)}>
        <View style={styles.icon}>
          <Icon name={severityIcons[severity]} size={14} color={severityColor(severity, theme)} />
        </View>
        <View style={styles.texts}>
          <Text style={styles.message} numberOfLines={MAX_LINES}>
            {message.replace(/\n\s*\n/g, "\n")}
          </Text>
          {withCode && excerpt ? <CodeExcerpt {...{ path, diagnostic, excerpt, theme }} /> : null}
          <Text style={styles.detail} numberOfLines={1}>
            {line}:{column}
            {code ? ` · ${code}` : ""}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add to chat"
        hitSlop={8}
        style={styles.add}
        onPress={() => onAdd(row)}
      >
        <Icon name="MessageSquarePlus" size={15} color={theme.colors.foregroundMuted} />
      </Pressable>
    </View>
  );
});

function useStyles({ colors, fontSize }: PluginTheme) {
  const base = fontSize?.base ?? 14;
  const small = fontSize?.sm ?? 12;
  const line = Math.round(base * 1.4);
  return useMemo(
    () =>
      StyleSheet.create({
        file: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: colors.surface1,
        },
        path: { flex: 1, color: colors.foregroundMuted, fontSize: small },
        name: { color: colors.foreground, fontSize: base, fontWeight: "600" },
        diagnostic: { flexDirection: "row", gap: 12, paddingRight: 12 },
        main: { flex: 1, flexDirection: "row", gap: 8, paddingLeft: 12, paddingVertical: 8 },
        add: { height: line, marginTop: 8, justifyContent: "center" },
        // As high as a line of the message, whose first one it stands next to.
        icon: { height: line, justifyContent: "center" },
        texts: { flex: 1, minWidth: 0, gap: 2 },
        message: { color: colors.foreground, fontSize: base, lineHeight: line },
        detail: { color: colors.foregroundMuted, fontSize: small },
      }),
    [colors, base, small, line],
  );
}
