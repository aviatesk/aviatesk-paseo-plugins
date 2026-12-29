import {
  type PluginFilePanelProps,
  useRpc,
  useSubscription,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle, Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { fileBase, fileInRepository } from "../shared/base";
import {
  ANALYZED_EXTENSIONS,
  type DiagnosticsOfFile,
  fileDiagnostics,
} from "../shared/diagnostics";
import type { MessageFromPage, MessageToPage, PageTheme } from "../shared/messages";
import { lookUpSymbol, type SymbolInfo } from "../shared/symbols";
import { FileBuffer } from "./file-buffer";
import { hideSeverities, useHiddenSeverities } from "./hidden-severities";
import { openAtLines, takeLines } from "./line-jump";
import { Notice } from "./notice";
import { pageHtml } from "./page.gen";

type Question = Extract<MessageFromPage, { type: "look up" }>;

/** Shows the file in the editor's page, saves the edits made there and follows changes on disk. */
export function CodePanel(props: PluginFilePanelProps) {
  const { file, params, revision, tab, theme, workspaceId } = props;
  const { lineStart, lineEnd } = params;
  const { setModified } = tab;
  const frame = useRef<HtmlFrameHandle>(null);
  const topLine = useRef(1);
  const [loadedPages, setLoadedPages] = useState(0);
  const [shown, setShown] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [found, setFound] = useState<DiagnosticsOfFile | null>(null);
  const hidden = useHiddenSeverities();
  const cwd = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const isOutside = cwd !== null && !file.path.startsWith(`${cwd}/`);
  const isLocked = useIsForReading(file.path, isOutside);
  const readBase = useRpc(fileBase);
  const lookUp = useRpc(lookUpSymbol);
  const buffer = useMemo(() => new FileBuffer(file), [file]);
  const { version, modified, conflict, error } = useSyncExternalStore(
    buffer.subscribe,
    buffer.getState,
  );

  const pageTheme = useMemo<PageTheme>(
    () => ({
      background: theme.colors.surface0,
      foreground: theme.colors.foreground,
      mutedForeground: theme.colors.foregroundMuted,
      border: theme.colors.border,
      highlight: theme.colors.surface2,
      fontSize: theme.fontSize ?? { code: 13, base: 14, sm: 12 },
    }),
    [theme],
  );
  const panelStyle = useMemo(() => ({ flex: 1, backgroundColor: theme.colors.surface0 }), [theme]);

  function post(message: MessageToPage) {
    frame.current?.postMessage(message);
  }

  function receive(message: MessageFromPage) {
    if (message.type === "ready") setLoadedPages((count) => count + 1);
    else if (message.type === "shown") setShown(true);
    else if (message.type === "scrolled") topLine.current = message.topLine;
    else if (message.type === "edited") buffer.edit(message.text, message.version);
    else if (message.type === "hidden") hideSeverities(message.severities);
    else if (message.type === "look up") void answer(message);
    else if (message.type === "open") open(message.path, message.line);
    else buffer.save();
  }

  /** The server only knows what is on disk, so the edits go there first. */
  async function answer({ id, line, column, code }: Question) {
    let info: SymbolInfo = { docs: "", definitions: [] };
    try {
      if (cwd !== null && (await buffer.settle())) {
        info = await lookUp({ cwd, path: file.path, line, column, code });
      }
    } catch (cause) {
      console.warn(`Looking up a name in ${file.name} failed: ${cause}`);
    }
    post({ type: "looked up", id, info });
  }

  function open(path: string, line: number) {
    if (cwd !== null) openAtLines(workspaceLayout, cwd, path, { lineStart: line, lineEnd: line });
  }

  useEffect(() => buffer.open(), [buffer]);
  useEffect(() => setModified(modified), [setModified, modified]);

  // Before the text, which could be edited otherwise.
  useEffect(() => {
    if (loadedPages > 0) post({ type: "lock", isLocked });
  }, [loadedPages, isLocked]);

  useEffect(() => {
    if (loadedPages === 0 || version === 0) return;
    post({
      type: "show",
      fileExtension: file.extension,
      text: buffer.text,
      version,
      theme: pageTheme,
      topLine: topLine.current,
    });
  }, [loadedPages, file, buffer, version]);

  // A commit can move the base, and most come with a change of the file. The page loads anew when
  // the user comes back to it on the phone.
  useEffect(() => {
    if (loadedPages === 0 || version === 0) return;
    let current = true;
    const show = (text: string | null) => {
      if (current) setBase(text);
    };
    readBase({ path: file.path }).then(
      ({ text }) => show(text),
      () => show(null),
    );
    return () => {
      current = false;
    };
  }, [loadedPages, readBase, file, version]);

  useEffect(() => {
    if (loadedPages > 0) post({ type: "compare", base });
  }, [loadedPages, base]);

  useEffect(() => {
    if (loadedPages === 0 || !found) return;
    post({ type: "diagnose", found });
    post({ type: "allow", lookUps: found.canLookUp });
  }, [loadedPages, found]);

  useEffect(() => {
    if (loadedPages > 0) post({ type: "hide", severities: hidden });
  }, [loadedPages, hidden]);

  useEffect(() => post({ type: "restyle", theme: pageTheme }), [pageTheme]);

  // `revision` changes when the file is opened again, also at the same line.
  useEffect(() => {
    if (!shown) return;
    const lines = takeLines(file.path);
    if (lines) post({ type: "reveal", ...lines });
    else if (lineStart) post({ type: "reveal", lineStart, lineEnd: lineEnd ?? lineStart });
  }, [shown, revision, file, lineStart, lineEnd]);

  const failure = error ?? pageError;
  return (
    <View
      style={panelStyle}
      // Paseo keeps a few tabs behind the one on screen, without a size.
      onLayout={({ nativeEvent }) => setVisible(nativeEvent.layout.height > 0)}
    >
      {visible && cwd !== null && ANALYZED_EXTENSIONS.includes(file.extension) ? (
        <DiagnosticsFeed cwd={cwd} path={file.path} onEvent={setFound} />
      ) : null}
      {conflict === "changed" ? (
        <Notice
          message="The file changed on disk. Your edits are not saved."
          actions={[
            { label: "Reload", onPress: () => buffer.reload() },
            { label: "Overwrite", onPress: () => buffer.overwrite() },
          ]}
          theme={theme}
        />
      ) : null}
      {conflict === "deleted" ? (
        <Notice message="The file was deleted on disk." theme={theme} />
      ) : null}
      {failure ? (
        <Notice
          message={failure}
          actions={
            error && !conflict ? [{ label: "Try again", onPress: () => buffer.save() }] : []
          }
          theme={theme}
        />
      ) : null}
      <HtmlFrame
        ref={frame}
        html={pageHtml}
        fill
        // The editor scrolls by itself. Otherwise iOS moves the whole page up for the keyboard,
        // though the editor has made room for it already, and leaves a gap below.
        scrollEnabled={false}
        onMessage={(message) => receive(message as MessageFromPage)}
        onError={(event) => {
          // Once the text is there, an error in a script does not have to concern the user. A lost
          // message does: it held the file's text.
          if (!shown || event.type === "message") setPageError(event.message);
        }}
      />
      {shown || failure ? null : <Loading />}
    </View>
  );
}

/**
 * A file outside the workspace is only there to be read, unless it is in a repository, as another
 * project of the user is.
 */
function useIsForReading(path: string, isOutside: boolean): boolean {
  const [isInRepository, setIsInRepository] = useState(false);
  const check = useRpc(fileInRepository);
  useEffect(() => {
    if (!isOutside) return;
    let current = true;
    check({ path }).then(
      (answer) => {
        if (current) setIsInRepository(answer.isInRepository);
      },
      (cause) => console.warn(`${path} stays read-only: ${cause}`),
    );
    return () => {
      current = false;
      setIsInRepository(false);
    };
  }, [check, path, isOutside]);
  return isOutside && !isInRepository;
}

interface DiagnosticsFeedProps {
  cwd: string;
  path: string;
  onEvent: (found: DiagnosticsOfFile) => void;
}

/** Listens while it is mounted, so that the server can stop when nobody looks. */
function DiagnosticsFeed({ cwd, path, onEvent }: DiagnosticsFeedProps) {
  useSubscription(fileDiagnostics, { cwd, path }, onEvent);
  return null;
}
