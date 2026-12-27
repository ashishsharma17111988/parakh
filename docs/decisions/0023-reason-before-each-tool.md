# 0023: The model gives its reason before each tool call

Status: accepted

## Context

The trace showed which tools the model called, but not why. Models often send a tool call with no text beside it, and the default OpenAI model runs with its own reasoning switched off. The trace also cut each input and result at 1,500 characters, so a job with a dozen skills lost the end of its rating.

## Decision

- Every tool takes a `reason`: one short sentence for the person, listed first and marked required, so the model writes it before the other values. The registry adds it to each tool in one place, so a new tool gets it too. Drafting a resume line, which is a single call without the loop, uses the same helper.
- The registry takes the reason out before it checks the arguments and runs the tool, so no tool has to know about it.
- A call without a reason still runs. Refusing it would cost another model call only to fill in a sentence.
- The trace shows the reason under the tool's name, above what the tool answered. It goes through the same masking as other model text (ADR 0018).
- The trace keeps up to 24,000 characters of each input and result, enough for the longest job text and a rating of 40 skills.

## Alternatives

- Ask for a sentence of text beside the tool calls. It is only a request, and models that go straight to the tools skip it.
- Turn on the model's own reasoning. It costs more, and OpenAI does not return it on this API.

## Consequences

- Each tool call costs one more short sentence of output, and the tool definitions are a little longer.
- The reason is what the model says, not proof of how it decided. The score still comes from code (ADR 0004).
- Reasons for finding skills, drafting details and form answers are asked for but not shown yet, because the trace covers job reviews only.
