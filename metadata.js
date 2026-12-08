/**
 * Pure-JS Live Photo Metadata Engine (Browser Uint8Array)
 * Supports Apple Live Photo (MakerNote 0x0011 AssetIdentifier)
 * and Android Motion Photo 1.0 (GCamera:MotionPhoto + Container:Directory + MicroVideoOffset).
 */

window.LivePhotoMetadata = (() => {
  const te = new TextEncoder();

  function concatBytes(...arrays) {
    const total = arrays.reduce((sum, a) => sum + a.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  function u16BE(val) {
    return new Uint8Array([(val >> 8) & 0xff, val & 0xff]);
  }

  function u32BE(val) {
    return new Uint8Array([
      (val >>> 24) & 0xff,
      (val >>> 16) & 0xff,
      (val >>> 8) & 0xff,
      val & 0xff,
    ]);
  }

  function ifdEntryBE(tag, type, count, valueOrOffset) {
    return concatBytes(u16BE(tag), u16BE(type), u32BE(count), u32BE(valueOrOffset));
  }

  function generateAppleUUID() {
    if (crypto && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().toUpperCase();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx"
      .replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      })
      .toUpperCase();
  }

  function formatExifDateNow() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}\0`;
  }

  function buildAppleExifApp1(contentId) {
    const dtBytes = te.encode(formatExifDateNow());
    const softwareBytes = te.encode("Live Photo Web\0");
    const uuidBytes = te.encode(contentId.toUpperCase() + "\0");

    // Apple iOS MakerNote (offsets relative to MakerNote start)
    const mnHeader = concatBytes(te.encode("Apple iOS\0"), new Uint8Array([0x00, 0x01, 0x4d, 0x4d])); // 14 bytes
    const mnIfdCount = u16BE(1);
    const mnEntry = ifdEntryBE(0x0011, 2, uuidBytes.length, 32);
    const mnNextIfd = u32BE(0);
    const makerNoteBytes = concatBytes(mnHeader, mnIfdCount, mnEntry, mnNextIfd, uuidBytes);

    // Big-Endian TIFF ("MM")
    const ifd0Offset = 8;
    const ifd0Size = 2 + 3 * 12 + 4; // 42
    const softwareOffset = ifd0Offset + ifd0Size; // 50
    const exifIfdOffset = softwareOffset + softwareBytes.length;

    const exifIfdSize = 2 + 2 * 12 + 4; // 30
    const dtOffset = exifIfdOffset + exifIfdSize;
    const makerNoteOffset = dtOffset + dtBytes.length;

    const tiffHeader = concatBytes(te.encode("MM"), u16BE(0x002a), u32BE(ifd0Offset));

    // IFD0 entries: Orientation (0x0112)=1 left-aligned in 4 bytes (0x00010000), Software (0x0131), ExifIFD (0x8769)
    const eOrient = ifdEntryBE(0x0112, 3, 1, 0x00010000);
    const eSoft = ifdEntryBE(0x0131, 2, softwareBytes.length, softwareOffset);
    const eExif = ifdEntryBE(0x8769, 4, 1, exifIfdOffset);
    const ifd0 = concatBytes(u16BE(3), eOrient, eSoft, eExif, u32BE(0));

    // ExifIFD entries: DateTimeOriginal (0x9003), MakerNote (0x927C)
    const eDt = ifdEntryBE(0x9003, 2, dtBytes.length, dtOffset);
    const eMn = ifdEntryBE(0x927c, 7, makerNoteBytes.length, makerNoteOffset);
    const exifIfd = concatBytes(u16BE(2), eDt, eMn, u32BE(0));

    const tiffBytes = concatBytes(tiffHeader, ifd0, softwareBytes, exifIfd, dtBytes, makerNoteBytes);
    const app1Payload = concatBytes(te.encode("Exif\0\0"), tiffBytes);
    return concatBytes(new Uint8Array([0xff, 0xe1]), u16BE(app1Payload.length + 2), app1Payload);
  }

  function buildAndroidXmpApp1(mp4Size, presentationUs) {
    const xml = `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 5.1.0-jc003">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:GCamera="http://ns.google.com/photos/1.0/camera/"
      xmlns:Container="http://ns.google.com/photos/1.0/container/"
      xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
      GCamera:MotionPhoto="1"
      GCamera:MotionPhotoVersion="1"
      GCamera:MotionPhotoPresentationTimestampUs="${presentationUs}"
      GCamera:MicroVideo="1"
      GCamera:MicroVideoVersion="1"
      GCamera:MicroVideoOffset="${mp4Size}"
      GCamera:MicroVideoPresentationTimestampUs="${presentationUs}">
      <Container:Directory>
        <rdf:Seq>
          <rdf:li rdf:parseType="Resource">
            <Container:Item
              Item:Mime="image/jpeg"
              Item:Semantic="Primary"
              Item:Length="0"
              Item:Padding="0"/>
          </rdf:li>
          <rdf:li rdf:parseType="Resource">
            <Container:Item
              Item:Mime="video/mp4"
              Item:Semantic="MotionPhoto"
              Item:Length="${mp4Size}"
              Item:Padding="0"/>
          </rdf:li>
        </rdf:Seq>
      </Container:Directory>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>`;
    const payload = concatBytes(te.encode("http://ns.adobe.com/xap/1.0/\0"), te.encode(xml));
    return concatBytes(new Uint8Array([0xff, 0xe1]), u16BE(payload.length + 2), payload);
  }

  function startsWithAscii(bytes, offset, str) {
    if (offset + str.length > bytes.length) return false;
    for (let i = 0; i < str.length; i++) {
      if (bytes[offset + i] !== str.charCodeAt(i)) return false;
    }
    return true;
  }

  function injectJpegApp1Segments(jpegBytes, newSegments) {
    if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
      throw new Error("无效的 JPEG 数据");
    }

    let pos = 2;
    let restStart = 2;
    const kept = [];
    const n = jpegBytes.length;

    while (pos + 4 <= n) {
      if (jpegBytes[pos] !== 0xff) {
        restStart = pos;
        break;
      }
      const marker = jpegBytes[pos + 1];
      if (marker === 0xda || marker === 0xd9) {
        restStart = pos;
        break;
      }
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
        kept.push(jpegBytes.slice(pos, pos + 2));
        pos += 2;
        restStart = pos;
        continue;
      }
      const segLen = (jpegBytes[pos + 2] << 8) | jpegBytes[pos + 3];
      const segEnd = pos + 2 + segLen;
      if (segEnd > n) {
        restStart = pos;
        break;
      }
      const isOldExif = marker === 0xe1 && startsWithAscii(jpegBytes, pos + 4, "Exif\0\0");
      const isOldXmp = marker === 0xe1 && startsWithAscii(jpegBytes, pos + 4, "http://ns.adobe.com/xap/1.0/\0");
      if (!isOldExif && !isOldXmp) {
        kept.push(jpegBytes.slice(pos, segEnd));
      }
      pos = segEnd;
      restStart = pos;
    }

    return concatBytes(new Uint8Array([0xff, 0xd8]), ...newSegments, ...kept, jpegBytes.slice(restStart));
  }

  return {
    generateAppleUUID,
    buildAppleExifApp1,
    buildAndroidXmpApp1,
    injectJpegApp1Segments,
    concatBytes,
  };
})();
