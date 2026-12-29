import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Reads what the file was at the base of the checkout. See `readBaseText`. */
export const fileBase = defineRpc({
  name: "file.base",
  input: z.object({ path: z.string() }),
  output: z.object({ text: z.string().nullable() }),
});

/**
 * Whether the file is in a repository. What is in none, such as an installed package, is there to be
 * read. Paseo replaces files when it saves, even ones that are protected from being written.
 */
export const fileInRepository = defineRpc({
  name: "file.in-repository",
  input: z.object({ path: z.string() }),
  output: z.object({ isInRepository: z.boolean() }),
});
