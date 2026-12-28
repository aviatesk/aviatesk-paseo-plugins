import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginIcon } from "@getpaseo/plugin/client";
import { copyText, Icon, Markdown, useToast } from "@getpaseo/plugin/client/ui";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Commit } from "../shared/commits";
import { bodyOf } from "./body";
import { reflow } from "./reflow";
import { escapeTags } from "./tags";
import { dateAndTime, timeAgo } from "./time";

interface CommitRowProps {
  commit: Commit;
  expanded: boolean;
  now: number;
  theme: PluginTheme;
  onToggle: (sha: string) => void;
  /** Missing when Paseo has no diff to show. */
  onOpenDiff?: (sha: string) => void;
}

/** A commit's subject, and its whole message once it is tapped. */
export const CommitRow = memo(function CommitRow(props: CommitRowProps) {
  const { commit, expanded, now, theme, onToggle } = props;
  const styles = useStyles(theme);
  const date = new Date(commit.date);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.header}
        onPress={() => onToggle(commit.sha)}
      >
        <View
          accessibilityLabel={commit.pushed ? "Pushed" : "Not pushed"}
          style={[styles.dot, commit.pushed && styles.pushed]}
        />
        <View style={styles.summary}>
          <Text style={styles.subject} numberOfLines={expanded ? undefined : 2}>
            {commit.subject}
          </Text>
          <Text style={styles.detail}>
            {commit.shortSha} · {timeAgo(date, now)}
          </Text>
        </View>
        <Icon
          name={expanded ? "ChevronDown" : "ChevronRight"}
          size={16}
          color={theme.colors.foregroundMuted}
        />
      </Pressable>
      {expanded ? <CommitMessage {...props} date={date} styles={styles} /> : null}
    </View>
  );
});

function CommitMessage({
  commit,
  date,
  styles,
  theme,
  onOpenDiff,
}: CommitRowProps & { date: Date; styles: Styles }) {
  const body = useMemo(() => escapeTags(reflow(bodyOf(commit.message))), [commit.message]);
  const toast = useToast();
  const copy = () =>
    copyText(commit.message).then(
      () => toast.show("Message copied", { variant: "success" }),
      () => toast.error("Could not copy the message"),
    );
  const button = { styles, color: theme.colors.foregroundMuted };
  return (
    <View style={styles.message}>
      <View style={styles.origin}>
        <Text style={[styles.detail, styles.author]}>
          {commit.author} · {dateAndTime(date)}
        </Text>
        <IconButton {...button} icon="Copy" label="Copy message" onPress={copy} />
        {onOpenDiff ? (
          <IconButton
            {...button}
            icon="FileDiff"
            label="View diff"
            onPress={() => onOpenDiff(commit.sha)}
          />
        ) : null}
      </View>
      {body ? <Markdown>{body}</Markdown> : null}
    </View>
  );
}

interface IconButtonProps {
  icon: PluginIcon;
  label: string;
  color: string;
  styles: Styles;
  onPress: () => void;
}

function IconButton({ icon, label, color, styles, onPress }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      onPress={onPress}
    >
      <Icon icon={icon} size={ICON} color={color} />
    </Pressable>
  );
}

const DOT = 8;
const GAP = 10;
const PADDING = 12;
const ICON = 16;
/** Around the icon of a button, so that a finger can hit it. */
const BUTTON_PADDING = 10;

type Styles = ReturnType<typeof useStyles>;

function useStyles({ colors, fontSize }: PluginTheme) {
  const base = fontSize?.base ?? 14;
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        header: {
          flexDirection: "row",
          alignItems: "center",
          gap: GAP,
          paddingHorizontal: PADDING,
          paddingVertical: 10,
        },
        dot: {
          width: DOT,
          height: DOT,
          borderRadius: DOT / 2,
          borderWidth: 2,
          borderColor: colors.accent,
        },
        pushed: { backgroundColor: colors.accent },
        summary: { flex: 1, minWidth: 0, gap: 2 },
        subject: { color: colors.foreground, fontSize: base, lineHeight: base * 1.4 },
        detail: { color: colors.foregroundMuted, fontSize: small },
        message: {
          gap: 4,
          paddingLeft: PADDING + DOT + GAP,
          paddingRight: PADDING,
          paddingBottom: 14,
        },
        // Lines the last icon up with the arrow above it.
        origin: {
          flexDirection: "row",
          alignItems: "center",
          marginTop: -BUTTON_PADDING,
          marginRight: -BUTTON_PADDING,
        },
        author: { flex: 1, minWidth: 0 },
        button: { padding: BUTTON_PADDING, borderRadius: 8 },
        pressed: { backgroundColor: colors.surface2 },
      }),
    [colors, base, small],
  );
}
