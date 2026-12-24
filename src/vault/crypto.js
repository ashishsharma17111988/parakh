// The only file that does cryptography. Platform Web Crypto only, no custom
// primitives. A random data key encrypts the user's data. The passphrase never
// touches the data: it derives a second key (PBKDF2) that wraps the data key,
// so changing the passphrase does not mean re-encrypting everything.
//
// Every encryption uses a fresh random 12 byte IV, and the name of the stored
// item is bound in as additional authenticated data, so a blob copied from one
// item to another fails to decrypt.

export const ITERATIONS = 600_000;
const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const random = (length) => globalThis.crypto.getRandomValues(new Uint8Array(length));

async function aesKey(raw, usage) {
  return subtle.importKey("raw", raw, "AES-GCM", false, [usage]);
}

async function seal(rawKey, aad, bytes) {
  const iv = random(12);
  const ct = await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(aad) },
    await aesKey(rawKey, "encrypt"),
    bytes,
  );
  return { iv: toB64(iv), ct: toB64(ct) };
}

async function open(rawKey, aad, { iv, ct }) {
  const plain = await subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(iv), additionalData: encoder.encode(aad) },
    await aesKey(rawKey, "decrypt"),
    fromB64(ct),
  );
  return new Uint8Array(plain);
}

async function deriveWrappingKey(passphrase, salt, iterations) {
  const base = await subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256));
}

const WRAP_AAD = "parakh:vault:v1";
const itemAad = (name) => `parakh:item:v1:${name}`;

async function wrap(dek, passphrase, iterations) {
  const salt = random(16);
  const wrapping = await deriveWrappingKey(passphrase, salt, iterations);
  return {
    v: 1,
    kdf: { name: "PBKDF2-SHA-256", iterations, salt: toB64(salt) },
    wrapped: await seal(wrapping, WRAP_AAD, dek),
  };
}

// Makes a brand new vault: a random data key wrapped by the passphrase.
export async function createVault(passphrase, { iterations = ITERATIONS } = {}) {
  const dek = random(32);
  return { record: await wrap(dek, passphrase, iterations), dek: toB64(dek) };
}

// Returns the data key (base64) or null when the passphrase is wrong.
export async function unlockVault(passphrase, record) {
  try {
    const wrapping = await deriveWrappingKey(passphrase, fromB64(record.kdf.salt), record.kdf.iterations);
    return toB64(await open(wrapping, WRAP_AAD, record.wrapped));
  } catch {
    return null;
  }
}

export async function rewrapVault(dek, newPassphrase, { iterations = ITERATIONS } = {}) {
  return wrap(fromB64(dek), newPassphrase, iterations);
}

export async function encryptItem(dek, name, value) {
  return { v: 1, ...(await seal(fromB64(dek), itemAad(name), encoder.encode(JSON.stringify(value)))) };
}

export async function decryptItem(dek, name, blob) {
  return JSON.parse(decoder.decode(await open(fromB64(dek), itemAad(name), blob)));
}

export const isBlob = (value) =>
  value !== null &&
  typeof value === "object" &&
  value.v === 1 &&
  typeof value.iv === "string" &&
  typeof value.ct === "string";
