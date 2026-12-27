import { parser } from "@plutojl/lezer-julia";
import { lezerHighlight } from "../highlight.ts";
import { juliaCalls } from "../julia.ts";

export const highlight = lezerHighlight(parser.configure({ props: [juliaCalls] }));
