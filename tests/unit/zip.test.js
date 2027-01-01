import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, inflateRawSync } from "node:zlib";
import { zip } from "../../scripts/zip.mjs";

test("the zip lists every file, and each one unpacks to what went in", () => {
  const files = [
    { name: "manifest.json", data: Buffer.from('{"name":"Parakh"}') },
    { name: "icons/परख.txt", data: Buffer.from("x".repeat(5000)) },
  ];
  const packed = zip(files);
  const end = packed.length - 22;
  assert.equal(packed.readUInt32LE(end), 0x06054b50);
  assert.equal(packed.readUInt16LE(end + 10), files.length);

  let at = packed.readUInt32LE(end + 16);
  for (const { name, data } of files) {
    assert.equal(packed.readUInt32LE(at), 0x02014b50);
    const nameLength = packed.readUInt16LE(at + 28);
    assert.equal(packed.toString("utf8", at + 46, at + 46 + nameLength), name);
    assert.equal(packed.readUInt32LE(at + 16), crc32(data));
    const local = packed.readUInt32LE(at + 42);
    const body = local + 30 + packed.readUInt16LE(local + 26);
    assert.deepEqual(inflateRawSync(packed.subarray(body, body + packed.readUInt32LE(at + 20))), data);
    at += 46 + nameLength;
  }
});
