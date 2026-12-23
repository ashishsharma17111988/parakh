// A small JSON schema checker. It supports only the keywords our tool
// descriptors use, so the code stays short and every case is tested.

const TYPE_NAMES = {
  string: "a string",
  number: "a number",
  integer: "an integer",
  boolean: "a boolean",
  object: "an object",
  array: "an array",
};

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function matchesType(value, type) {
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  return typeOf(value) === type;
}

function checkArray(value, schema, path, errors) {
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    errors.push(`${path} must have at least ${schema.minItems} item(s)`);
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    errors.push(`${path} must have at most ${schema.maxItems} item(s)`);
  }
  if (schema.items) {
    value.forEach((item, index) => check(item, schema.items, `${path}[${index}]`, errors));
  }
}

function checkObject(value, schema, path, errors) {
  for (const key of schema.required ?? []) {
    if (!(key in value)) errors.push(`${path}.${key} is required`);
  }
  const properties = schema.properties ?? {};
  for (const [key, child] of Object.entries(value)) {
    if (properties[key]) check(child, properties[key], `${path}.${key}`, errors);
    else if (schema.additionalProperties === false) errors.push(`${path}.${key} is not an allowed field`);
  }
}

function check(value, schema, path, errors) {
  if (schema.type && !matchesType(value, schema.type)) {
    errors.push(`${path} must be ${TYPE_NAMES[schema.type] ?? schema.type}, got ${typeOf(value)}`);
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of: ${schema.enum.join(", ")}`);
  }
  if (typeof value === "string" && schema.minLength !== undefined && value.length < schema.minLength) {
    errors.push(`${path} must be at least ${schema.minLength} character(s)`);
  }
  if (typeof value === "string" && schema.maxLength !== undefined && value.length > schema.maxLength) {
    errors.push(`${path} must be at most ${schema.maxLength} character(s)`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} must be at most ${schema.maximum}`);
  }
  if (Array.isArray(value)) checkArray(value, schema, path, errors);
  else if (typeOf(value) === "object") checkObject(value, schema, path, errors);
}

export function validate(value, schema, path = "arguments") {
  const errors = [];
  check(value, schema, path, errors);
  return errors;
}
