import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspacePanelProps,
  useRpc,
  useTabState,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { FlatList } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  type History,
  MAX_COMMITS,
  readHistory,
  type View as HistoryView,
  ViewSchema,
} from "../shared/history";
import { CommitRow } from "./commit-row";
import { MAX_COLUMNS } from "./graph-lines";
import { layOut } from "./lanes";
import { ViewSwitch } from "./view-switch";

/** How often it is checked whether the refs have moved, while the list is on screen. */
const REFRESH_MS = 15_000;
/** How many commits are read at first. Each time the end is reached, it is twice as many. */
const FIRST = 100;

/** The commits of the checkout as a graph. A tap on one shows its message in place. */
export function HistoryPanel({ workspaceId, tab, theme }: PluginWorkspacePanelProps) {
  const [view, setView] = useTabState<HistoryView>(tab, ViewSchema, "branch");
  const cwd = useWorkspace(workspaceId, (workspace) => workspace.directory);
  if (cwd === null) return null;
  return (
    <View style={{ flex: 1 }}>
      <ViewSwitch view={view} theme={theme} onChange={setView} />
      <CommitList key={view} {...{ workspaceId, tab, theme, view, cwd }} />
    </View>
  );
}

type CommitListProps = Pick<PluginWorkspacePanelProps, "workspaceId" | "tab" | "theme"> & {
  view: HistoryView;
  cwd: string;
};

function CommitList({ workspaceId, tab, theme, view, cwd }: CommitListProps) {
  const styles = useStyles(theme);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const selected = useWorkspaceLayout(workspaceId, ({ panes }) =>
    panes.some((pane) => pane.activeTabId === tab.id),
  );
  // The browser keeps the workspaces that were open before, hidden and thus without a size.
  const [shown, setShown] = useState(true);
  const [limit, setLimit] = useState(FIRST);
  const { data, error, dataUpdatedAt } = useHistory({
    cwd,
    view,
    limit,
    enabled: selected && shown,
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

  const graph = useMemo(() => data && layOut(data.commits, data.trunk, MAX_COLUMNS), [data]);
  const failure = error && `Could not read the commits: ${error.message}`;
  const note = failure ?? (data ? noteOn(data) : "Reading commits…");
  return (
    <View
      style={styles.panel}
      onLayout={({ nativeEvent }) => setShown(nativeEvent.layout.height > 0)}
    >
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <FlatList
        style={styles.panel}
        contentContainerStyle={styles.content}
        data={data?.commits ?? []}
        extraData={expanded}
        keyExtractor={(commit) => commit.sha}
        renderItem={({ item, index }) =>
          graph ? (
            <CommitRow
              cwd={cwd}
              commit={item}
              graph={graph.rows[index]}
              expanded={expanded.has(item.sha)}
              now={dataUpdatedAt}
              theme={theme}
              onToggle={toggle}
              onOpenDiff={openDiff}
            />
          ) : null
        }
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (data?.more && data.limit >= limit) setLimit(Math.min(data.limit * 2, MAX_COMMITS));
        }}
        ListFooterComponent={
          data?.more ? (
            <Text style={styles.note}>
              {data.limit < MAX_COMMITS
                ? "Reading older commits…"
                : `Only the latest ${MAX_COMMITS} commits are shown.`}
            </Text>
          ) : null
        }
      />
    </View>
  );
}

interface HistoryOptions {
  cwd: string;
  view: HistoryView;
  limit: number;
  enabled: boolean;
}

type LimitedHistory = History & { limit: number };

/**
 * Reads the list again when `limit` grows. The limit is not a part of the key, so that there is one
 * list, which stays until the longer one is there, also when reading that fails.
 */
function useHistory({ cwd, view, limit, enabled }: HistoryOptions) {
  const read = useRpc(readHistory);
  const queries = useQueryClient();
  const queryKey = ["git-history", "list", cwd, view];
  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<LimitedHistory> => {
      const last = queries.getQueryData<LimitedHistory>(queryKey);
      // The list can be longer already, as when the view was left and opened again.
      const wanted = Math.max(limit, last?.limit ?? 0);
      const known = last?.limit === wanted ? last.version : null;
      const history = await read({ cwd, view, limit: wanted, known });
      return history ? { ...history, limit: wanted } : last!;
    },
    enabled,
    staleTime: 0,
    refetchInterval: REFRESH_MS,
  });
  const { refetch } = query;
  useEffect(() => {
    if (limit > FIRST) refetch();
  }, [limit, refetch]);
  return query;
}

function noteOn({ commits, diffs }: History): string | null {
  if (commits.length === 0) return "No commits yet";
  if (diffs === "no-branch") return "No branch is checked out, so Paseo cannot show diffs.";
  if (diffs === "no-base") return "The base of this branch is gone, so Paseo cannot show diffs.";
  return null;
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
          paddingVertical: 8,
        },
      }),
    [colors, small],
  );
}
