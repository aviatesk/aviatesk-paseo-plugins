import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SEVERITIES, type Severity } from "../shared/diagnostics";
import { severityColor, severityIcons } from "./severity";

/** How the list looks. */
export type ListView = {
  hidden: Severity[];
  /** Shows the lines around each diagnostic. */
  withCode: boolean;
};

interface DiagnosticsHeaderProps {
  counts: Record<Severity, number>;
  view: ListView;
  activity: string;
  theme: PluginTheme;
  onChange: (view: ListView) => void;
  /** Missing while there is no log. */
  onShowLog?: () => void;
  onRestart: () => void;
}

/**
 * The numbers of diagnostics, each of which shows or hides its kind, and below them the state of the
 * server.
 */
export function DiagnosticsHeader(props: DiagnosticsHeaderProps) {
  const { counts, view, activity, theme, onChange, onShowLog, onRestart } = props;
  const { hidden, withCode } = view;
  const styles = useStyles(theme);
  const muted = theme.colors.foregroundMuted;

  function toggle(severity: Severity) {
    const isHidden = hidden.includes(severity);
    const others = hidden.filter((each) => each !== severity);
    onChange({ ...view, hidden: isHidden ? others : [...hidden, severity] });
  }

  return (
    <View style={styles.header}>
      <View style={styles.row}>
        {SEVERITIES.map((severity) => (
          <HeaderButton
            key={severity}
            icon={severityIcons[severity]}
            color={severityColor(severity, theme)}
            label={`${counts[severity]}`}
            description={`${severity}: ${counts[severity]}`}
            isPressed={!hidden.includes(severity)}
            theme={theme}
            onPress={() => toggle(severity)}
          />
        ))}
        <View style={styles.space} />
        <HeaderButton
          icon="Code"
          color={withCode ? theme.colors.foreground : muted}
          description="Show the code"
          isPressed={withCode}
          theme={theme}
          onPress={() => onChange({ ...view, withCode: !withCode })}
        />
      </View>
      <View style={styles.row}>
        <Text style={styles.activity} numberOfLines={1}>
          {activity}
        </Text>
        {onShowLog ? (
          <HeaderButton
            icon="ScrollText"
            color={muted}
            label="Log"
            description="Show the log of the language server"
            theme={theme}
            onPress={onShowLog}
          />
        ) : null}
        <HeaderButton
          icon="RotateCw"
          color={muted}
          label="Restart"
          description="Restart the language server"
          theme={theme}
          onPress={onRestart}
        />
      </View>
    </View>
  );
}

interface HeaderButtonProps {
  icon: string;
  color: string;
  label?: string;
  description: string;
  /** Only for a button that switches something on and off. */
  isPressed?: boolean;
  theme: PluginTheme;
  onPress: () => void;
}

function HeaderButton(props: HeaderButtonProps) {
  const { icon, color, label, description, isPressed, theme, onPress } = props;
  const styles = useStyles(theme);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description}
      aria-pressed={isPressed}
      style={[
        styles.button,
        isPressed === true && styles.pressed,
        isPressed === false && styles.released,
      ]}
      onPress={onPress}
    >
      <Icon name={icon} size={14} color={color} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </Pressable>
  );
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        header: {
          gap: 2,
          paddingHorizontal: 8,
          paddingVertical: 6,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        row: { flexDirection: "row", alignItems: "center", gap: 4 },
        button: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 8,
          paddingVertical: 5,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: "transparent",
        },
        pressed: { backgroundColor: colors.surface2, borderColor: colors.border },
        released: { opacity: 0.6 },
        space: { flex: 1 },
        label: { color: colors.foreground, fontSize: small },
        activity: {
          flex: 1,
          color: colors.foregroundMuted,
          fontSize: small,
          paddingHorizontal: 4,
        },
      }),
    [colors, small],
  );
}
