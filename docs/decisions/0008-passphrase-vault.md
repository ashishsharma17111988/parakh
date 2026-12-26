# 0008: A required passphrase encrypts saved data

Status: accepted

## Context

Parakh stores a resume, LinkedIn text, job preferences, saved applications and an OpenAI key. `chrome.storage.local` is not encrypted, so anyone who could copy the browser profile could read all of it. Beej and Tab Phoenix already use a passphrase for the same reason.

## Decision

- Every user sets a passphrase before saving anything. Optional would mean two code paths and a privacy claim that is true only sometimes.
- A random data key encrypts each item (AES-GCM, new IV each time, item name as AAD). The passphrase derives a key (PBKDF2 SHA-256, 600,000 rounds) that wraps the data key.
- The unlocked data key lives in `chrome.storage.session` only. It locks after 30 minutes idle, checked on use, and when the browser closes. No new permission.
- No recovery. A forgotten passphrase means a reset that erases the protected data. This is stated where the passphrase is created.
- An optional hint (up to 100 characters) helps people who forget. It is stored unencrypted so it can show while locked, shown only after "Show my hint" is pressed, refused if it contains the passphrase, and erased by reset.
- Unlock, create, change and reset run on extension pages and call the vault directly. They are not worker messages.

## Consequences

- Stolen or copied profile data is unreadable without the passphrase.
- It does not protect against malware that controls the browser while Parakh is unlocked. The docs say so.
- A run cannot start while locked, so the popup asks for the passphrase first.
- Values saved before the vault existed are encrypted when the passphrase is created.
- The latest review sits in session storage: model messages, skills and the job text, but no resume text, and personal details are masked (ADR 0018). It is not encrypted, stays in memory only, and is cleared by a reset or when the browser closes. The popup does not show it while locked.
