import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginSubscriptionState,
  type PluginWorkspacePanelProps,
  useRpc,
  useSubscription,
  useTabState,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { FlatList, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { z } from "zod";
import {
  answerPrompt,
  type DiagnosticsEvent,
  projectDiagnostics,
  restartServer,
  SEVERITIES,
  type Status,
} from "../shared/diagnostics";
import type { Found } from "../shared/attachments";
import { AddToChat } from "./add-to-chat";
import { DiagnosticRow, FileRow } from "./diagnostic-row";
import { applyEvent, countBySeverity, type Files, listRows, type Row } from "./diagnostic-rows";
import { DiagnosticsHeader, type ListView } from "./diagnostics-header";
import { openAtLines } from "./line-jump";
import { Notice } from "./notice";

const ListViewSchema = z.object({ hidden: z.array(z.enum(SEVERITIES)), withCode: z.boolean() });

/** Paseo goes to the end of a file that has fewer lines. */
const LAST_LINE = 1_000_000;

const INITIAL_VIEW: ListView = { hidden: ["hint"], withCode: false };

/** What the language server finds in the whole project. It only runs once this has been open. */
export function DiagnosticsPanel({ workspaceId, tab, theme }: PluginWorkspacePanelProps) {
  const cwd = useWorkspace(workspaceId, (workspace) => workspace.directory);
  return cwd === null ? null : <Diagnostics {...{ workspaceId, tab, theme, cwd }} />;
}

type DiagnosticsProps = Pick<PluginWorkspacePanelProps, "workspaceId" | "tab" | "theme"> & {
  cwd: string;
};

function Diagnostics({ workspaceId, tab, theme, cwd }: DiagnosticsProps) {
  const styles = useStyles(theme);
  const toast = useToast();
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const selected = useWorkspaceLayout(workspaceId, ({ panes }) =>
    panes.some((pane) => pane.activeTabId === tab.id),
  );
  // The browser keeps the workspaces that were open before, hidden and thus without a size.
  const [shown, setShown] = useState(false);
  const [listView, setListView] = useTabState(tab, ListViewSchema, INITIAL_VIEW);
  const { hidden, withCode } = listView;
  const [connection, setConnection] = useState<PluginSubscriptionState>({ status: "connecting" });
  const [status, setStatus] = useState<Status | null>(null);
  const [files, setFiles] = useState<Files>(new Map());
  const [adding, setAdding] = useState<Found | null>(null);
  const restart = useRpc(restartServer);
  const answer = useRpc(answerPrompt);

  function receive(event: DiagnosticsEvent) {
    setStatus(event.status);
    setFiles((before) => applyEvent(before, event));
  }

  function report(call: Promise<unknown>) {
    call.catch((cause) => toast.error(cause instanceof Error ? cause.message : String(cause)));
  }

  /** On the phone it covers the list, as any file does. */
  function showLog(path: string) {
    workspaceLayout.open({ panelId: "paseo/file", params: { path, lineStart: LAST_LINE } });
  }

  const open = useCallback(
    ({ path, diagnostic }: Row) => {
      if (diagnostic) {
        const { line, lineEnd } = diagnostic;
        openAtLines(workspaceLayout, cwd, path, { lineStart: line, lineEnd });
      } else {
        workspaceLayout.open({ panelId: "paseo/file", params: { path } });
      }
    },
    [workspaceLayout, cwd],
  );

  const counts = useMemo(() => countBySeverity(files), [files]);
  const rows = useMemo(() => listRows(files, hidden), [files, hidden]);
  const shownDiagnostics = useMemo(
    () => rows.filter((row) => row.diagnostic !== undefined),
    [rows],
  );
  const failure = failureOf(connection, status);
  return (
    <View
      style={styles.panel}
      onLayout={({ nativeEvent }) => setShown(nativeEvent.layout.height > 0)}
    >
      {selected && shown ? (
        <Feed cwd={cwd} withExcerpts={withCode} onEvent={receive} onConnection={setConnection} />
      ) : null}
      <DiagnosticsHeader
        counts={counts}
        view={listView}
        activity={activityOf(connection, status)}
        theme={theme}
        onChange={setListView}
        onShowLog={status?.log ? () => showLog(status.log!) : undefined}
        onRestart={() => report(restart({ cwd }))}
      />
      <FlatList
        style={styles.panel}
        contentContainerStyle={styles.content}
        data={rows}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) =>
          item.diagnostic ? (
            <DiagnosticRow
              row={item}
              withCode={withCode}
              theme={theme}
              onPress={open}
              onAdd={setAdding}
            />
          ) : (
            <FileRow row={item} theme={theme} onPress={open} />
          )
        }
        ListHeaderComponent={
          <>
            {failure ? <Notice message={failure} theme={theme} /> : null}
            {status?.prompts.map(({ id, message, actions }) => (
              <Notice
                key={id}
                // Wrapped for a wider window.
                message={message.replace(/([^\n])\n(?=[^\n])/g, "$1 ")}
                actions={(actions.length > 0 ? actions : [null]).map((action) => ({
                  label: action ?? "Dismiss",
                  onPress: () => report(answer({ cwd, id, action })),
                }))}
                stacked
                theme={theme}
              />
            ))}
          </>
        }
        ListEmptyComponent={
          failure ? null : <Text style={styles.note}>{noteOn(status, files)}</Text>
        }
      />
      <AddToChat
        cwd={cwd}
        workspaceId={workspaceId}
        found={adding}
        shown={shownDiagnostics}
        theme={theme}
        onClose={() => setAdding(null)}
      />
    </View>
  );
}

interface FeedProps {
  cwd: string;
  withExcerpts: boolean;
  onEvent: (event: DiagnosticsEvent) => void;
  onConnection: (state: PluginSubscriptionState) => void;
}

/** Listens while it is mounted, so that the server can stop when nobody looks. */
function Feed({ cwd, withExcerpts, onEvent, onConnection }: FeedProps) {
  const connection = useSubscription(projectDiagnostics, { cwd, withExcerpts }, onEvent);
  useEffect(() => onConnection(connection), [connection, onConnection]);
  return null;
}

function failureOf(connection: PluginSubscriptionState, status: Status | null): string | null {
  if (connection.status === "error") return connection.error.message;
  return status?.phase === "failed" ? status.detail : null;
}

/** One line on what is going on. */
function activityOf(connection: PluginSubscriptionState, status: Status | null): string {
  if (connection.status === "error") return "Not connected";
  if (!status) return "Connecting…";
  if (status.phase === "failed") return "The language server is not running";
  if (status.phase === "idle") return "Nothing to analyze";
  if (status.phase === "starting") return status.detail ?? "Starting the language server…";
  return status.detail ?? "Up to date";
}

/** What stands in place of the list when it is empty. */
function noteOn(status: Status | null, files: Files): string {
  if (status?.phase === "idle") {
    return "There is no Julia package in this folder itself, and none in it differs from the base. Open a file of another one to analyze it.";
  }
  if (files.size > 0) return "What was found is hidden. Tap a number above to show it.";
  return status?.phase === "ready" && !status.detail ? "No problems found" : "";
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const base = fontSize?.base ?? 14;
  return useMemo(
    () =>
      StyleSheet.create({
        panel: { flex: 1 },
        content: { paddingBottom: 24 },
        note: { color: colors.foregroundMuted, fontSize: base, padding: 12 },
      }),
    [colors, base],
  );
}
