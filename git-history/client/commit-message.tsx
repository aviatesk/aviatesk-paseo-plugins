import type { PluginTheme } from "@getpaseo/plugin";
import { type PluginIcon, useRpc } from "@getpaseo/plugin/client";
import { copyText, Icon, Markdown, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type Commit, readMessage } from "../shared/history";
import { bodyOf } from "./body";
import { reflow } from "./reflow";
import { escapeTags } from "./tags";

interface CommitMessageProps {
  cwd: string;
  commit: Commit;
  theme: PluginTheme;
  onOpenDiff: (sha: string) => void;
}

/** Who made a commit, and the message below its subject. */
export function CommitMessage({ cwd, commit, theme, onOpenDiff }: CommitMessageProps) {
  const styles = useStyles(theme);
  const toast = useToast();
  const read = useRpc(readMessage);
  const { sha } = commit;
  const { data, error } = useQuery({
    queryKey: ["git-history", "message", cwd, sha],
    queryFn: () => read({ cwd, sha }),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const message = data?.message;
  const body = useMemo(() => message && escapeTags(reflow(bodyOf(message))), [message]);
  const copy = (text: string) =>
    copyText(text).then(
      () => toast.show("Message copied", { variant: "success" }),
      () => toast.error("Could not copy the message"),
    );
  const button = { styles, color: theme.colors.foregroundMuted };
  return (
    <View style={styles.message}>
      <View style={styles.origin}>
        <Text style={styles.author}>{commit.author}</Text>
        {message ? (
          <IconButton
            {...button}
            icon="Copy"
            label="Copy message"
            onPress={() => copy(message)}
          />
        ) : null}
        {commit.hasDiff ? (
          <IconButton
            {...button}
            icon="FileDiff"
            label="View diff"
            onPress={() => onOpenDiff(sha)}
          />
        ) : null}
      </View>
      {error ? <Text style={styles.error}>Could not read the message: {error.message}</Text> : null}
      {body ? <Markdown>{body}</Markdown> : null}
    </View>
  );
}

interface IconButtonProps {
  icon: PluginIcon;
  label: string;
  color: string;
  styles: ReturnType<typeof useStyles>;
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

const ICON = 16;
/** Around the icon of a button, so that a finger can hit it. */
const BUTTON_PADDING = 10;

function useStyles({ colors, fontSize }: PluginTheme) {
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        message: { gap: 4, paddingRight: 12, paddingBottom: 14 },
        // Lines the last icon up with the arrow above it.
        origin: {
          flexDirection: "row",
          alignItems: "center",
          minHeight: ICON + 2 * BUTTON_PADDING,
          marginTop: -BUTTON_PADDING,
          marginRight: -BUTTON_PADDING,
        },
        author: { flex: 1, minWidth: 0, color: colors.foregroundMuted, fontSize: small },
        button: { padding: BUTTON_PADDING, borderRadius: 8 },
        pressed: { backgroundColor: colors.surface2 },
        error: { color: colors.statusDanger, fontSize: small },
      }),
    [colors, small],
  );
}
