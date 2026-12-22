# 0003: Read page text, not screenshots

Status: accepted

## Context

A screenshot is one way to feed a job page to a model. Another is to read the visible text from the page.

## Decision

Extract visible text with `scripting.executeScript`. No screenshots.

## Reasons

- Text is more accurate for skills and years of experience than OCR of an image.
- Text is far cheaper in tokens than an image.
- Screenshots need a vision model and often an extra permission.
- Text can be truncated, checked and marked as untrusted. Images cannot be inspected the same way.

## Consequences

- Pages that render job text inside images or canvas will not work. The tool returns an error that says so.
- Long pages are truncated to a fixed length. The tool reports when it did.
