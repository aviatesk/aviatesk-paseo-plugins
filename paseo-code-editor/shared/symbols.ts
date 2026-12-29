import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const DefinitionSchema = z.object({
  /** Relative to the folder, or absolute for a file outside of it. */
  path: z.string(),
  /** Both count from 1. */
  line: z.number(),
  column: z.number(),
  /** What the line says, without its indentation. */
  code: z.string(),
  /** It is in the file that was asked about. */
  isHere: z.boolean(),
  /** The place that was asked about is in it. */
  isAsked: z.boolean(),
});

const SymbolInfoSchema = z.object({
  /** Its type and documentation as Markdown, or empty. */
  docs: z.string(),
  /** The most fitting one first. */
  definitions: z.array(DefinitionSchema),
});

export type Definition = z.infer<typeof DefinitionSchema>;
export type SymbolInfo = z.infer<typeof SymbolInfoSchema>;

/**
 * Asks the language server about the place in the file as it is on disk. There is nothing to learn
 * while no server runs for the folder, or when it has not opened the file or the line has changed.
 */
export const lookUpSymbol = defineRpc({
  name: "symbol.look-up",
  input: z.object({
    cwd: z.string(),
    path: z.string(),
    /** Both count from 1. */
    line: z.number(),
    column: z.number(),
    /** The whole line as the user sees it. */
    code: z.string(),
  }),
  output: SymbolInfoSchema,
});
