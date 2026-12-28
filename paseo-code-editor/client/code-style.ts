import type { PluginTheme } from "@getpaseo/plugin";
import { Platform, processColor, StyleSheet } from "react-native";
import { type SyntaxRole, syntaxColors } from "../shared/syntax";

/** Paseo's font for code. It does not tell plugins when its settings name another. */
export const codeFont = Platform.select({
  ios: "ui-monospace",
  web: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  default: "monospace",
});

/** For the view around code. In browsers, Paseo gives everything else the font of its interface. */
export const codeSurface: object = { dataSet: { pmono: "" } };

type CodeColors = Record<SyntaxRole | "plain", { color: string }>;

const codeColors = { light: stylesOf("light"), dark: stylesOf("dark") };

export function codeColorsFor(theme: PluginTheme): CodeColors {
  // Paseo 0.22.4 and older do not tell the appearance.
  return codeColors[theme.appearance ?? (isDark(theme.colors.surface0) ? "dark" : "light")];
}

function stylesOf(appearance: "light" | "dark"): CodeColors {
  const roles = Object.entries(syntaxColors[appearance]);
  return StyleSheet.create(
    Object.fromEntries(roles.map(([role, color]) => [role, { color }])) as CodeColors,
  );
}

function isDark(color: string): boolean {
  const argb = Number(processColor(color));
  const [red, green, blue] = [16, 8, 0].map((shift) => (argb >> shift) & 0xff);
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}
