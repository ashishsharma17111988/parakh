# 0007: A vendored PDF reader for resume upload

Status: accepted

## Context

Most people keep their resume as a PDF, so asking them to paste text would lose many users. Reading PDF text by hand is not realistic. AGENTS.md says there are no runtime dependencies unless an ADR gives a reason. Word files and plain text need no library.

## Decision

- Add Mozilla pdf.js (`pdfjs-dist`) as a vendored copy in `src/vendor/pdfjs`, with its licence. It is a dev dependency used only by `npm run vendor:pdfjs`, which copies two files and writes their SHA-256 hashes to `VENDORED.json`.
- Load it only from `src/resume/pdf-text.js`, on the settings page, with `isEvalSupported: false`. Nothing is loaded from a URL: the page hands it the bytes of the file the user chose.
- Run it as a worker from the extension's own files, which the strict content security policy already allows (`script-src 'self'`).
- Word files are read without a library (a zip file read with the browser's DecompressionStream, size capped).

## Consequences

- The extension gets bigger by about 1.6 MB.
- The no network rule still holds for our code. Vendored files are excluded from the source scans, so a static test pins their hashes, and another test allows only one file to import them.
- Updating pdf.js is a deliberate step: run the vendor script, review the diff, update this record.
- Scanned PDFs have no text. Parakh says so and asks the user to paste instead. OCR is out of scope.
