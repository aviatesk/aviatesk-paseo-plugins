import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** The files that the language server looks at, by their extension. */
export const ANALYZED_EXTENSIONS = ["jl"];

/** From the worst on. */
export const SEVERITIES = ["error", "warning", "info", "hint"] as const;

const ExcerptSchema = z.object({
  /** The number of the first line, counted from 1. */
  firstLine: z.number(),
  lines: z.array(
    z.object({
      text: z.string(),
      /** From where to where in the text the diagnostic applies. */
      marked: z.tuple([z.number(), z.number()]).nullable(),
    }),
  ),
});

const DiagnosticSchema = z.object({
  severity: z.enum(SEVERITIES),
  /** The first and the last line, and the column where it starts. All count from 1. */
  line: z.number(),
  lineEnd: z.number(),
  column: z.number(),
  /** The column after its end in the last line. Left out when it goes on to the end of that line. */
  columnEnd: z.number().optional(),
  message: z.string(),
  /** Such as "call/no-method", or empty. */
  code: z.string(),
  /** A page about the code. */
  url: z.string().optional(),
  /** The lines around its start, for those who asked for them. */
  excerpt: ExcerptSchema.optional(),
});

const PromptSchema = z.object({
  /** Not used again after a restart, since a viewer can still show the prompts from before. */
  id: z.string(),
  message: z.string(),
  /** Empty when there is only something to know. */
  actions: z.array(z.string()),
});

const StatusSchema = z.object({
  /**
   * - idle: there is no package to analyze yet
   * - starting: until the first analysis has finished
   * - failed: the server could not start or has crashed
   */
  phase: z.enum(["idle", "starting", "ready", "failed"]),
  /** What the server is doing, or why it failed. */
  detail: z.string().nullable(),
  prompts: z.array(PromptSchema),
  /** The path of the file with what the server has printed. */
  log: z.string().nullable(),
});

const FileDiagnosticsSchema = z.object({
  /** Relative to the folder. */
  path: z.string(),
  /** In the order of the file. Empty when nothing is left. */
  diagnostics: z.array(DiagnosticSchema),
});

const DiagnosticsEventSchema = z.object({
  status: StatusSchema,
  /** `files` are all there are, instead of the ones that have changed. */
  complete: z.boolean(),
  files: z.array(FileDiagnosticsSchema),
});

const DiagnosticsOfFileSchema = z.object({
  diagnostics: z.array(DiagnosticSchema),
  /** What the file was then, which tells the places when it has changed since. */
  text: z.string(),
  /** The language server can be asked about the names in the file. See `lookUpSymbol`. */
  canLookUp: z.boolean(),
});

export type Severity = (typeof SEVERITIES)[number];
export type Excerpt = z.infer<typeof ExcerptSchema>;
export type Diagnostic = z.infer<typeof DiagnosticSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type DiagnosticsEvent = z.infer<typeof DiagnosticsEventSchema>;
export type DiagnosticsOfFile = z.infer<typeof DiagnosticsOfFileSchema>;
export type DiagnosticsInText = Pick<DiagnosticsOfFile, "diagnostics" | "text">;

/** Runs the language server for the folder as long as someone listens, and some time longer. */
export const projectDiagnostics = defineSubscription({
  name: "diagnostics.project",
  input: z.object({ cwd: z.string(), withExcerpts: z.boolean() }),
  event: DiagnosticsEventSchema,
});

/**
 * What there is about one file, as long as the language server runs for the folder. Listening does
 * not start the server, but keeps it running, and has the file and its package analyzed.
 */
export const fileDiagnostics = defineSubscription({
  name: "diagnostics.file",
  input: z.object({ cwd: z.string(), path: z.string() }),
  event: DiagnosticsOfFileSchema,
});

/** Replaces the running language server, if there is one. */
export const restartServer = defineRpc({
  name: "diagnostics.restart",
  input: z.object({ cwd: z.string() }),
  output: z.object({}),
});

/** Answers one of the prompts. Null dismisses it. */
export const answerPrompt = defineRpc({
  name: "diagnostics.answer",
  input: z.object({ cwd: z.string(), id: z.string(), action: z.string().nullable() }),
  output: z.object({}),
});
