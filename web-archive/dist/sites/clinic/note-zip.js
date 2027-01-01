"use strict";
(function (root) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n & 1) ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc32(data) { let n = 0xffffffff; for (const b of data) n = table[(n ^ b) & 255] ^ (n >>> 8); return (n ^ 0xffffffff) >>> 0; }
  function header(size, signature) {
    const bytes = new Uint8Array(size), view = new DataView(bytes.buffer); view.setUint32(0, signature, true); return [bytes, view];
  }
  function zip(files) {
    const encoder = new TextEncoder(), local = [], central = []; let offset = 0, centralSize = 0;
    for (const [name, content] of files) {
      if (name.includes("..") || name.startsWith("/")) throw new Error("无效文件名");
      const filename = encoder.encode(name), data = content instanceof Uint8Array ? content : encoder.encode(content), crc = crc32(data);
      const [l, lv] = header(30, 0x04034b50);
      lv.setUint16(4, 20, true); lv.setUint16(6, 0x800, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, filename.length, true);
      const [c, cv] = header(46, 0x02014b50);
      cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, filename.length, true); cv.setUint32(42, offset, true);
      local.push(l, filename, data); central.push(c, filename); offset += l.length + filename.length + data.length; centralSize += c.length + filename.length;
    }
    const [end, ev] = header(22, 0x06054b50); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: "application/zip" });
  }
  root.ZhenjianNoteZip = zip;
  if (typeof module !== "undefined") module.exports = zip;
})(globalThis);
