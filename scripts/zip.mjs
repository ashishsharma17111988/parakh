// A zip writer with Node's own compression, since npm scripts here must run on
// Windows with no zip program. Plain zip only: no folders listed, no zip64.
import { crc32, deflateRawSync } from "node:zlib";

const UTF8_NAMES = 0x0800;
const DEFLATE = 8;
const VERSION = 20;
// 1 January 1980, so the same files always give the same zip.
const DATE = 0x0021;

// files: [{ name, data }], the name with forward slashes.
export function zip(files) {
  const bodies = [];
  const index = [];
  let offset = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name, "utf8");
    const packed = deflateRawSync(data, { level: 9 });
    // The part both headers share, from the version needed to the name's length.
    const common = Buffer.alloc(24);
    common.writeUInt16LE(VERSION, 0);
    common.writeUInt16LE(UTF8_NAMES, 2);
    common.writeUInt16LE(DEFLATE, 4);
    common.writeUInt16LE(DATE, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(path.length, 22);

    const local = Buffer.concat([Buffer.from("PK\x03\x04"), common, Buffer.alloc(2), path, packed]);
    const tail = Buffer.alloc(16);
    tail.writeUInt32LE(offset, 12);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02"), Buffer.from([VERSION, 0]), common, tail, path]));
    bodies.push(local);
    offset += local.length;
  }
  const entries = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(entries.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, entries, end]);
}
