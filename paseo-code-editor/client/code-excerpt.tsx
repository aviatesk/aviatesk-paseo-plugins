import type { PluginTheme } from "@getpaseo/plugin";
import { memo, useMemo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { Diagnostic, Excerpt } from "../shared/diagnostics";
import type { CodePiece } from "../shared/syntax";
import { blockLanguages } from "./block-languages.gen";
import { codeColorsFor, codeFont, codeSurface } from "./code-style";
import { highlighted } from "./highlight";
import { markedLines } from "./marked-lines";
import { severityColor } from "./severity";

/** Without the start of the docstring, its end would make the code after it look like a string. */
const DOCSTRING_END = /^\s*"""\n/;

interface CodeExcerptProps {
  path: string;
  diagnostic: Diagnostic;
  excerpt: Excerpt;
  theme: PluginTheme;
}

/** The lines around a diagnostic, with what it is about underlined. */
export const CodeExcerpt = memo(function CodeExcerpt(props: CodeExcerptProps) {
  const { path, diagnostic, excerpt, theme } = props;
  const styles = useStyles(theme);
  const colors = codeColorsFor(theme);
  const lines = useMemo(() => {
    const code = excerpt.lines.map(({ text }) => text).join("\n");
    return markedLines(piecesOf(path, code), excerpt.lines);
  }, [path, excerpt]);
  const mark = [styles.mark, { textDecorationColor: severityColor(diagnostic.severity, theme) }];
  const widest = String(excerpt.firstLine + lines.length - 1).length;
  return (
    <View {...codeSurface} style={styles.excerpt}>
      {lines.map((pieces, i) => {
        const line = excerpt.firstLine + i;
        return (
          <View key={line} style={[styles.line, line === diagnostic.line && styles.current]}>
            <Text style={[styles.code, styles.number]}>{String(line).padStart(widest)}</Text>
            <Text style={[styles.code, colors.plain, styles.text]} numberOfLines={1}>
              {pieces.map(({ text, role, isMarked }, j) => (
                <Text key={j} style={[role && colors[role], isMarked && mark]}>
                  {text}
                </Text>
              ))}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

/** Without what comes before, so that the inside of a long string looks like code. */
function piecesOf(path: string, code: string): CodePiece[] {
  const extension = path.slice(path.lastIndexOf(".") + 1);
  const language = blockLanguages.find(({ names }) => names.includes(extension));
  if (!language) return [{ text: code }];
  const [docstringEnd] = DOCSTRING_END.exec(code) ?? [""];
  const pieces = highlighted(language, code.slice(docstringEnd.length));
  return docstringEnd ? [{ text: docstringEnd, role: "string" }, ...pieces] : pieces;
}

function useStyles({ colors, fontSize }: PluginTheme) {
  const size = fontSize?.code ?? 12;
  return useMemo(
    () =>
      StyleSheet.create({
        excerpt: {
          marginVertical: 4,
          paddingVertical: 4,
          borderRadius: 6,
          backgroundColor: colors.surface1,
          overflow: "hidden",
        },
        line: { flexDirection: "row", gap: 10, paddingHorizontal: 8 },
        current: { backgroundColor: colors.surface2 },
        code: {
          fontFamily: codeFont,
          fontSize: size,
          lineHeight: Math.round(size * 1.5),
          // A text of one line would lose its indentation in browsers.
          ...(Platform.OS === "web" ? { whiteSpace: "pre" } : null),
        },
        number: { color: colors.foregroundMuted },
        text: { flex: 1, minWidth: 0 },
        mark: { textDecorationLine: "underline" },
      }),
    [colors, size],
  );
}
