import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspacePanelProps,
  useRpc,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { FlatList } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type Commit, type CommitList, commitList } from "../shared/commits";
import { CommitRow } from "./commit-row";

/** How often the list is read again while it is on screen. */
const REFRESH_MS = 15_000;

type Item = Commit | { note: string };

/** The commits of the checkout. A tap shows the message, and only opening the diff leaves the list. */
export function CommitsPanel({ workspaceId, tab, theme }: PluginWorkspacePanelProps) {
  const styles = useStyles(theme);
  const cwd = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const selected = useWorkspaceLayout(workspaceId, ({ panes }) =>
    panes.some((pane) => pane.activeTabId === tab.id),
  );
  // The browser keeps the workspaces that were open before, hidden and thus without a size.
  const [shown, setShown] = useState(true);
  const list = useRpc(commitList);
  const { data, error, dataUpdatedAt } = useQuery({
    queryKey: ["commit-messages", workspaceId, cwd],
    queryFn: () => list({ cwd: cwd! }),
    enabled: selected && shown && cwd !== null,
    staleTime: 0,
    refetchInterval: REFRESH_MS,
  });

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((sha: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(sha)) next.add(sha);
      return next;
    });
  }, []);
  // On a phone this also closes the Explorer, which would cover the diff.
  const openDiff = useCallback(
    (sha: string) => workspaceLayout.open({ panelId: "paseo/commit-diff", params: { sha } }),
    [workspaceLayout],
  );

  const items = useMemo(() => (data ? listItems(data) : []), [data]);
  const failure = error && `Could not read the commits: ${error.message}`;
  return (
    <View
      style={styles.panel}
      onLayout={({ nativeEvent }) => setShown(nativeEvent.layout.height > 0)}
    >
      {failure || !data ? <Text style={styles.note}>{failure ?? "Reading commits…"}</Text> : null}
      <FlatList<Item>
        style={styles.panel}
        contentContainerStyle={styles.content}
        data={items}
        extraData={expanded}
        keyExtractor={(item) => ("note" in item ? item.note : item.sha)}
        renderItem={({ item }) =>
          "note" in item ? (
            <Text style={styles.note}>{item.note}</Text>
          ) : (
            <CommitRow
              commit={item}
              expanded={expanded.has(item.sha)}
              now={dataUpdatedAt}
              theme={theme}
              onToggle={toggle}
              onOpenDiff={data?.diffs === "available" ? openDiff : undefined}
            />
          )
        }
      />
    </View>
  );
}

function listItems({ branch, truncated, base, baseName, diffs }: CommitList): Item[] {
  const items: Item[] = [];
  if (diffs === "no-branch") {
    items.push({ note: "No branch is checked out, so Paseo cannot show diffs." });
  } else if (diffs === "no-base") {
    items.push({ note: `The base, ${baseName}, is gone, so Paseo cannot show diffs.` });
  } else if (baseName) {
    if (branch.length === 0) items.push({ note: `No commits ahead of ${baseName}` });
    items.push(...branch);
    if (truncated) items.push({ note: `Only the latest ${branch.length} commits are shown.` });
    if (base.length > 0) items.push({ note: `Already in ${baseName}` });
  }
  items.push(...base);
  if (items.length === 0) items.push({ note: "No commits yet" });
  return items;
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const small = fontSize?.sm ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        panel: { flex: 1 },
        content: { paddingBottom: 24 },
        note: {
          color: colors.foregroundMuted,
          fontSize: small,
          paddingHorizontal: 12,
          paddingTop: 14,
          paddingBottom: 6,
        },
      }),
    [colors, small],
  );
}
