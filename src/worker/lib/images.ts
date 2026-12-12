// The phone resizes photos before upload. The server still checks them and refuses hidden metadata,
// because photo metadata (EXIF) can reveal where someone was standing.
export type ImageMime = 'image/jpeg' | 'image/webp';

export function inspectImage(b: Uint8Array): { mime: ImageMime; hasMetadata: boolean } | null {
  const ascii = (at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2, hasMetadata = false;
    while (i + 4 <= b.length && b[i] === 0xff) {
      const marker = b[i + 1]!;
      if (marker === 0xda) return { mime: 'image/jpeg', hasMetadata }; // picture data starts
      if (marker === 0xe1 || marker === 0xed) hasMetadata = true;       // EXIF, XMP, IPTC
      i += 2 + ((b[i + 2]! << 8) | b[i + 3]!);
    }
    return null;
  }
  if (b.length > 20 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    let i = 12, hasMetadata = false;
    while (i + 8 <= b.length) {
      const type = ascii(i, 4);
      const size = (b[i + 4]! | (b[i + 5]! << 8) | (b[i + 6]! << 16) | (b[i + 7]! << 24)) >>> 0;
      if (type === 'EXIF' || type === 'XMP ') hasMetadata = true;
      i += 8 + size + (size % 2);
    }
    return { mime: 'image/webp', hasMetadata };
  }
  return null;
}
