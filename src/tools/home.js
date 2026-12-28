// The country and state a form asks for, worked out from the person's city,
// such as "Gurugram, Haryana, India". A form often arrives with another country
// already picked, so these two may replace what the site chose.

import { placeLabel } from "./cities.js";

const ASKED = {
  country: ["country", "country region", "country territory", "country of residence", "current country"],
  state: ["state", "province", "state province", "state or province", "state region", "state region province"],
};

const plain = (label) =>
  String(label ?? "")
    .toLowerCase()
    .replace(/\((required|optional)\)/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

function homeOf(city) {
  const parts = placeLabel(city ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return {};
  return { country: parts.at(-1), ...(parts.length > 2 && { state: parts.at(-2) }) };
}

// The item to type for the form's country or state box, or null. An answer the
// person saved for that question counts before their city.
export function planHome(fields, saved, part) {
  const field = fields.find((one) => ASKED[part].includes(plain(one.label)) && (!one.filled || one.preset));
  if (!field || !["select", "text"].includes(field.type)) return null;
  const answer = Object.entries(saved?.answers ?? {}).find(([question]) => plain(question) === plain(field.label));
  const wanted = answer?.[1] ?? homeOf(saved?.details.city)[part];
  if (!wanted) return null;
  const value = field.type === "select" ? field.options.find((o) => o.toLowerCase() === wanted.toLowerCase()) : wanted;
  return value ? { id: field.id, value, ...(field.filled && { replace: true }) } : null;
}
