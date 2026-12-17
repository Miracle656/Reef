/**
 * The shared picture as a PDF: one page holding the JPEG as it is. Written by
 * hand so neither app needs a PDF library (or, on the phone, a native module).
 */

/** A JPEG's size in pixels and its number of colour channels, from its frame header. */
function jpegFrame(jpeg: Uint8Array): { width: number; height: number; channels: number } {
  if (jpeg[0] === 0xff && jpeg[1] === 0xd8) {
    for (let at = 2; at + 9 < jpeg.length && jpeg[at] === 0xff; ) {
      const marker = jpeg[at + 1]!;
      // SOF0 to SOF15, leaving out the three in that range that aren't frame headers
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (jpeg[at + 5]! << 8) | jpeg[at + 6]!;
        const width = (jpeg[at + 7]! << 8) | jpeg[at + 8]!;
        return { width, height, channels: jpeg[at + 9]! };
      }
      at += 2 + ((jpeg[at + 2]! << 8) | jpeg[at + 3]!);
    }
  }
  throw new Error("Not a JPEG");
}

const bytesOf = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

export function pdfOfPicture(jpeg: Uint8Array): Uint8Array<ArrayBuffer> {
  const { width, height, channels } = jpegFrame(jpeg);
  // half a point per pixel: a page about the size of a phone's screen held up to paper
  const page = [width / 2, height / 2] as const;
  const draw = `q ${page[0]} 0 0 ${page[1]} 0 0 cm /Picture Do Q`;
  const colors = channels === 1 ? "/DeviceGray" : "/DeviceRGB";

  const objects: (string | Uint8Array)[][] = [
    ["<< /Type /Catalog /Pages 2 0 R >>"],
    ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page[0]} ${page[1]}] /Resources << /XObject << /Picture 4 0 R >> >> /Contents 5 0 R >>`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${colors} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      "\nendstream",
    ],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`],
  ];

  const parts: Uint8Array[] = [];
  let length = 0;
  const put = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? bytesOf(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  put("%PDF-1.4\n");
  const offsets = objects.map((object, i) => {
    const at = length;
    put(`${i + 1} 0 obj\n`);
    object.forEach(put);
    put("\nendobj\n");
    return at;
  });
  // the table a reader uses to find each object; every entry is exactly 20 bytes
  const table = length;
  put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const at of offsets) put(`${String(at).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const pdf = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    pdf.set(part, at);
    at += part.length;
  }
  return pdf;
}
