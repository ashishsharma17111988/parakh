// Checks a tool call's arguments against its schema, and words each problem as
// the server's jsonschema does, so the model reads the same sentence from
// either engine. Covers only the keywords the tools use.

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const TYPES = {
  object: isObject,
  array: Array.isArray,
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number",
  integer: Number.isInteger,
};

// A value as Python writes it.
function shown(value) {
  if (typeof value === "string") {
    const quote = value.includes("'") && !value.includes('"') ? '"' : "'";
    const escaped = value
      .replaceAll("\\", "\\\\")
      .replaceAll("\n", "\\n")
      .replaceAll("\r", "\\r")
      .replaceAll("\t", "\\t");
    return `${quote}${quote === "'" ? escaped.replaceAll("'", "\\'") : escaped}${quote}`;
  }
  if (value === null) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (Array.isArray(value)) return `[${value.map(shown).join(", ")}]`;
  if (isObject(value))
    return `{${Object.entries(value)
      .map(([key, item]) => `${shown(key)}: ${shown(item)}`)
      .join(", ")}}`;
  return String(value);
}

const length = (value) => (typeof value === "string" ? [...value].length : value.length);
const tooShort = (value, least) =>
  length(value) < least && `${shown(value)} ${least === 1 ? "should be non-empty" : "is too short"}`;
const tooLong = (value, most) => length(value) > most && `${shown(value)} is too long`;
const unexpected = (names) =>
  `Additional properties are not allowed (${names.map(shown).join(", ")} ${names.length === 1 ? "was" : "were"} unexpected)`;

// One entry per keyword: the sentences for what is wrong, or nothing.
const KEYWORDS = {
  type: (value, type) => !TYPES[type](value) && `${shown(value)} is not of type '${type}'`,
  enum: (value, allowed) => !allowed.includes(value) && `${shown(value)} is not one of ${shown(allowed)}`,
  required: (value, names) =>
    isObject(value) &&
    names.filter((name) => !Object.hasOwn(value, name)).map((name) => `${shown(name)} is a required property`),
  additionalProperties: (value, allowed, schema) => {
    if (allowed || !isObject(value)) return false;
    const extra = Object.keys(value).filter((name) => !Object.hasOwn(schema.properties, name));
    return extra.length > 0 && unexpected(extra);
  },
  minLength: (value, least) => typeof value === "string" && tooShort(value, least),
  maxLength: (value, most) => typeof value === "string" && tooLong(value, most),
  minItems: (value, least) => Array.isArray(value) && tooShort(value, least),
  maxItems: (value, most) => Array.isArray(value) && tooLong(value, most),
  minimum: (value, least) =>
    typeof value === "number" && value < least && `${value} is less than the minimum of ${least}`,
  maximum: (value, most) =>
    typeof value === "number" && value > most && `${value} is greater than the maximum of ${most}`,
};

const step = (path, name) => (/^[a-zA-Z_]\w*$/.test(name) ? `${path}.${name}` : `${path}['${name}']`);

// Walks the schema's keywords in order, as jsonschema does.
export function problemsWith(value, schema, path = "$") {
  return Object.entries(schema).flatMap(([keyword, rule]) => {
    if (keyword === "properties" && isObject(value))
      return Object.entries(rule)
        .filter(([name]) => Object.hasOwn(value, name))
        .flatMap(([name, inner]) => problemsWith(value[name], inner, step(path, name)));
    if (keyword === "items" && Array.isArray(value))
      return value.flatMap((item, at) => problemsWith(item, rule, `${path}[${at}]`));
    const found = KEYWORDS[keyword]?.(value, rule, schema);
    return found ? [found].flat().map((message) => ({ path, message })) : [];
  });
}
