// An object that must have every one of these properties, and no other.
export const objectSchema = (properties) => ({
  type: "object",
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});
