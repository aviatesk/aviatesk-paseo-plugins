import { styleTags, tags } from "@lezer/highlight";

/** lang-julia 1.2.0 leaves called functions plain: its rule for them names a node it does not have. */
export const juliaCalls = styleTags({
  "CallExpression/Identifier": tags.function(tags.variableName),
  "CallExpression/FieldExpression/Field/Identifier": tags.function(tags.propertyName),
});
