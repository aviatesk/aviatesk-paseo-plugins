import type { PluginTheme } from "@getpaseo/plugin";
import { copyText, Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { BlockLanguage } from "../shared/syntax";
import { codeColorsFor, codeFont } from "./code-style";
import { highlighted } from "./highlight";

const COPIED_MS = 1500;

/** The blank lines at the end would run the code when it is pasted into a REPL. */
function withoutBlankEnd(code: string): string {
  return code.replace(/(\r?\n[ \t]*)+$/, "");
}

interface CodeBlockProps {
  language: BlockLanguage;
  code: string;
  theme: PluginTheme;
}

/** Looks like Paseo's own code block on the phone, which it takes the place of. */
export const CodeBlock = memo(function CodeBlock({
  language,
  code: source,
  theme,
}: CodeBlockProps) {
  const code = withoutBlankEnd(source);
  const styles = useMemo(() => blockStyles(theme), [theme]);
  const pieces = useMemo(() => highlighted(language, code), [language, code]);
  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <Text style={styles.language}>{language.label}</Text>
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
function blockStyles(theme: PluginTheme) {
  const { colors, fontSize } = theme;
  const codeSize = fontSize?.code ?? 12;
  const roles = codeColorsFor(theme);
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
      ...roles.plain,
      fontFamily: codeFont,
      fontSize: codeSize,
      lineHeight: Math.round((fontSize?.content ?? 15) * 1.4),
    },
    roles,
  };
}
