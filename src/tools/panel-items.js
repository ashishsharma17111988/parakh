// What the panel on the page is told about one box. A box in a college block
// carries the block's name and the id the panel groups it by.

export const asQuestion = ({ id, label, type, options, required }, draft, block) => ({
  id,
  label,
  type,
  options,
  required,
  draft,
  ...(block && { block: block.id }),
});

export const asValue = (label, value, ai, block) => ({
  label: block ? `${label} \u00b7 ${block.title}` : label,
  value,
  ai,
  ...(block && { block: block.id }),
});
