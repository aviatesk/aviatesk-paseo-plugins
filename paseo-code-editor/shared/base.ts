import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Reads what the file was at the base of the checkout. See `readBaseText`. */
export const fileBase = defineRpc({
  name: "file.base",
  input: z.object({ path: z.string() }),
  output: z.object({ text: z.string().nullable() }),
});
