import type { PluginTheme } from "@getpaseo/plugin";
import type { Severity } from "../shared/diagnostics";

/** Names of Lucide icons. */
export const severityIcons: Record<Severity, string> = {
  error: "CircleX",
  warning: "TriangleAlert",
  info: "Info",
  hint: "Lightbulb",
};

export function severityColor(severity: Severity, { colors }: PluginTheme): string {
  if (severity === "error") return colors.statusDanger;
  if (severity === "warning") return colors.statusWarning;
  return colors.foregroundMuted;
}
