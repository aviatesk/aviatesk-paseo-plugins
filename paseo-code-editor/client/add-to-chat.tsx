import type { PluginTheme } from "@getpaseo/plugin";
import { type PluginComposer, useComposers, useWorkspaceLayout } from "@getpaseo/plugin/client";
import { copyText, Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  allInFile,
  allOf,
  allWithCode,
  attachmentOf,
  type Found,
  onlyThis,
  type Selection,
} from "../shared/attachments";
import { useNewChats } from "./new-chats";
import { SOURCE_ID } from "./picker";

interface AddToChatProps {
  cwd: string;
  workspaceId: string;
  /** The diagnostic whose button was pressed. Null closes the menu. */
  found: Found | null;
  /** The diagnostics that the list shows. */
  shown: readonly Found[];
  theme: PluginTheme;
  onClose: () => void;
}

/** Asks what to attach to the prompt of an agent: the diagnostic, or others along with it. */
export function AddToChat({ found, onClose, ...rest }: AddToChatProps) {
  // Stays while the menu closes.
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  return (
    <Modal title="Add to chat" open={found !== null} onOpenChange={(open) => !open && onClose()}>
      <Modal.Content contentContainerStyle={contentStyle}>
        {last ? <Choices {...rest} found={last} onClose={onClose} /> : null}
      </Modal.Content>
    </Modal>
  );
}

const contentStyle = { padding: 8, gap: 0 };

function Choices(props: AddToChatProps & { found: Found }) {
  const { cwd, workspaceId, found, shown, theme, onClose } = props;
  const styles = useStyles(theme);
  const toast = useToast();
  const { chats, hasUnreachable } = useChats(workspaceId);
  const [picked, setPicked] = useState<string | null>(null);
  const chat = chats.find(({ id }) => id === picked) ?? chats.at(0);
  const [agentComposer] = useComposers({ agentId: chat?.agentId ?? "" });
  const composer = chat?.composer ?? agentComposer;

  const notes = [
    chats.length === 0 && "No chat with an agent is open here, so this copies the diagnostics.",
    hasUnreachable &&
      "To add them to a chat that has not started yet, tap + in its prompt and choose Diagnostics.",
  ].filter((note) => note !== false);

  async function add(selection: Selection) {
    const item = attachmentOf(cwd, selection);
    onClose();
    if (!chat || !composer) {
      await copyText(item.text).then(
        () => toast.show("Copied", { variant: "success" }),
        () => toast.error("Unable to copy"),
      );
      return;
    }
    // Paseo keeps an attachment that is there already, though the diagnostics may have changed.
    composer.removeAttachment({ sourceId: SOURCE_ID, itemId: item.id });
    composer.addAttachment({ sourceId: SOURCE_ID, item });
    toast.show(`Added to “${chat.title}”`, { variant: "success" });
  }

  return (
    <>
      {choicesFor(found, shown).map(({ label, selection }) => (
        <Pressable
          key={selection.id}
          accessibilityRole="button"
          style={styles.row}
          onPress={() => void add(selection)}
        >
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
          <Text style={styles.detail}>{selection.found.length}</Text>
        </Pressable>
      ))}
      {chats.length > 1 ? (
        <View style={styles.chats}>
          <Text style={styles.heading}>Chat</Text>
          {chats.map(({ id, title }) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              aria-checked={id === chat?.id}
              style={styles.row}
              onPress={() => setPicked(id)}
            >
              <Text style={styles.label} numberOfLines={1}>
                {title}
              </Text>
              {id === chat?.id ? (
                <Icon name="Check" size={16} color={theme.colors.foreground} />
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {notes.length > 0 ? <Text style={styles.note}>{notes.join(" ")}</Text> : null}
    </>
  );
}

function choicesFor(found: Found, shown: readonly Found[]) {
  const { path, diagnostic } = found;
  const code = allWithCode(diagnostic.code, shown);
  const file = allInFile(path, shown);
  const wider = [
    { label: `All ${code.identifier}`, selection: code },
    { label: `All in ${file.identifier}`, selection: file },
    { label: "All in the list", selection: allOf(shown) },
  ];
  return [
    { label: "This diagnostic", selection: onlyThis(found) },
    ...wider.filter(({ selection }) => selection.identifier && selection.found.length > 1),
  ];
}

interface Chat {
  id: string;
  title: string;
  /** Of a chat that has started. */
  agentId?: string;
  /** Of a chat that has not. */
  composer?: PluginComposer;
}

/**
 * The chats that are open in the workspace, the one on screen first, and whether there are others
 * whose prompts cannot be reached from here.
 */
function useChats(workspaceId: string): { chats: Chat[]; hasUnreachable: boolean } {
  const tabs = useWorkspaceLayout(workspaceId, (layout) => layout.tabs);
  const focusedTabId = useWorkspaceLayout(workspaceId, (layout) => layout.focusedTabId);
  const activeTabIds = useWorkspaceLayout(workspaceId, ({ panes }) =>
    panes.map((pane) => pane.activeTabId),
  );
  const newChats = useNewChats();
  return useMemo(() => {
    const rank = (id: string) => (id === focusedTabId ? 0 : activeTabIds.includes(id) ? 1 : 2);
    const sorted = [...tabs].sort((a, b) => rank(a.id) - rank(b.id));
    // Nothing tells which prompt is in which tab, unless there is only one on screen.
    const draftsOnScreen = tabs.filter((tab) => tab.panelId === "paseo/draft" && rank(tab.id) < 2);
    const isClear = draftsOnScreen.length === 1 && newChats.length === 1;
    let hasUnreachable = false;
    const chats = sorted.flatMap(({ id, panelId, params, title }): Chat[] => {
      if (panelId === "paseo/agent") return [{ id, title, agentId: String(params.agentId) }];
      if (panelId !== "paseo/draft") return [];
      if (isClear && id === draftsOnScreen[0].id) return [{ id, title, composer: newChats[0] }];
      hasUnreachable = true;
      return [];
    });
    return { chats, hasUnreachable };
  }, [tabs, focusedTabId, activeTabIds, newChats]);
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const base = fontSize?.base ?? 14;
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        row: {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 44,
          paddingHorizontal: 12,
        },
        label: { flex: 1, color: colors.foreground, fontSize: base },
        detail: { color: colors.foregroundMuted, fontSize: small },
        note: { color: colors.foregroundMuted, fontSize: small, padding: 12 },
        chats: {
          marginTop: 8,
          paddingTop: 8,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        },
        heading: { color: colors.foregroundMuted, fontSize: small, paddingHorizontal: 12 },
      }),
    [colors, base, small],
  );
}
