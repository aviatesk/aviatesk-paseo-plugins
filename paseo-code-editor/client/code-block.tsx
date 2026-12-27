import type { PluginTheme } from "@getpaseo/plugin";
import { copyText, Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { type CodePiece, type SyntaxRole, syntaxColors } from "../shared/syntax";
import { loadJulia } from "./julia.gen";

const COPIED_MS = 1500;
const REMEMBERED_BLOCKS = 50;

let julia: ReturnType<typeof loadJulia> | undefined;
const remembered = new Map<string, CodePiece[]>();

/** Paseo mounts a block again whenever it is scrolled back into view: parse it only once. */
function highlighted(code: string): CodePiece[] {
  let pieces = remembered.get(code);
  if (!pieces) {
    julia ??= loadJulia();
    pieces = julia.highlightJulia(code);
  }
  remembered.delete(code);
  remembered.set(code, pieces);
  if (remembered.size > REMEMBERED_BLOCKS) {
    const [oldest] = remembered.keys();
    remembered.delete(oldest);
  }
  return pieces;
}

/** The blank lines at the end would run the code when it is pasted into the REPL. */
function withoutBlankEnd(code: string): string {
  return code.replace(/(\r?\n[ \t]*)+$/, "");
}

interface JuliaBlockProps {
  code: string;
  theme: PluginTheme;
}

/** Looks like Paseo's own code block on the phone, which it takes the place of. */
export const JuliaBlock = memo(function JuliaBlock({ code: source, theme }: JuliaBlockProps) {
  const code = withoutBlankEnd(source);
  const styles = useMemo(() => blockStyles(theme), [theme]);
  const pieces = useMemo(() => highlighted(code), [code]);
  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <Text style={styles.language}>Julia</Text>
        <CopyButton code={code} color={theme.colors.foreground} size={styles.iconSize} />
      </View>
      <View style={styles.divider} />
      <ScrollView horizontal style={styles.scroller} contentContainerStyle={styles.content}>
        <Text style={styles.code}>
          {pieces.map(({ text, role }, index) =>
            role ? (
              <Text key={index} style={styles.roles[role]}>
                {text}
              </Text>
            ) : (
              text
            ),
          )}
        </Text>
      </ScrollView>
    </View>
  );
});

function CopyButton({ code, color, size }: { code: string; color: string; size: number }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy() {
    copyText(code).then(
      () => setCopied(true),
      () => toast.error("Unable to copy"),
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? "Copied" : "Copy code"}
      hitSlop={12}
      style={{ opacity: 0.6 }}
      onPress={copy}
    >
      <Icon name={copied ? "Check" : "Copy"} size={size} color={color} />
    </Pressable>
  );
}

/** The measures are those of `ENRMCodeBlockContainerView.m` in Paseo. */
function blockStyles({ appearance = "dark", colors, fontSize }: PluginTheme) {
  const codeSize = fontSize?.code ?? 12;
  const syntax = syntaxColors[appearance];
  const roles = Object.fromEntries(
    Object.entries(syntax).map(([role, color]) => [role, { color }]),
  ) as Record<SyntaxRole, { color: string }>;
  return {
    block: {
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      overflow: "hidden" as const,
    },
    header: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "space-between" as const,
      height: Math.ceil(codeSize * 1.02) + 18,
      paddingHorizontal: 12,
    },
    language: {
      color: colors.foreground,
      fontSize: codeSize * 0.85,
      fontWeight: "500" as const,
      opacity: 0.6,
    },
    iconSize: codeSize * 1.08,
    divider: { height: 1, backgroundColor: colors.foreground, opacity: 0.2 },
    scroller: { flexGrow: 0 },
    content: { paddingTop: 6, paddingBottom: 12, paddingHorizontal: 12 },
    code: {
      color: syntax.plain,
      fontFamily: Platform.OS === "android" ? "monospace" : "ui-monospace",
      fontSize: codeSize,
      lineHeight: Math.round((fontSize?.content ?? 15) * 1.4),
    },
    roles,
  };
}
