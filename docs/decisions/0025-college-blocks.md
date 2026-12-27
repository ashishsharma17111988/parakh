# 0025: One saved entry for each college

Status: accepted

## Context

A form asks for each college as its own block of boxes under the same names, such as two Degree dropdowns. One saved answer for "Degree" cannot tell them apart and would put the same degree under both.

## Decision

- Your details keeps an education list, one entry per college.
- Fill finds each block by its college name box and fills it from the entry of that name. An empty block gets the other entries, the latest first, unless a college on the form is not recognised, because it may be a saved one spelled another way.
- To match them, the page function returns what the college name box holds. It is the only box whose contents are read. It is used on this computer and never sent to the server.
- Block boxes are filled and remembered by code in the extension. No model is called for them.
- Parakh does not press the site's button that adds another block.

## Consequences

- A dropdown is filled only when a saved value reads the same as one of its options, so a degree written another way is asked once, and the pick is remembered.
- A block is only found when its college name box comes before its other boxes.
- Where Parakh named a block itself, the panel offers the other saved colleges. A swap replaces or empties only a box that still reads as what Parakh typed there, and only a real pick by the person starts it.
