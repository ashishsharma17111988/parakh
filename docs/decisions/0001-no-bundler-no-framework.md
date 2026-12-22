# 0001: No bundler, no agent framework

Status: accepted

## Context

The assignment asks for something simple. Agent frameworks and bundlers add setup, dependencies and a larger attack surface. The loop itself is about 40 lines.

## Decision

Plain ES modules, loaded directly by the browser. No bundler, no runtime dependencies, no agent framework. Dev dependencies for testing and linting are allowed.

## Consequences

- The loop is easy to read and to explain in the demo.
- No supply chain risk at runtime.
- We write our own small schema validator. It only needs the keywords our tools use.
- If a runtime dependency is ever needed (for example pdf.js for resume upload), it gets its own ADR.
