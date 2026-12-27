// Bytes to base64 text, a piece at a time: handing a whole file to
// String.fromCharCode at once overflows the call stack.
export function toBase64(bytes) {
  const view = new Uint8Array(bytes);
  let text = "";
  for (let at = 0; at < view.length; at += 0x8000) text += String.fromCharCode(...view.subarray(at, at + 0x8000));
  return btoa(text);
}
