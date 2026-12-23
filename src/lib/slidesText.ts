// Reads the words out of a presentation file the learner picked, on their own device (nothing is uploaded
// to read it): a PowerPoint file (.pptx) or a plain text file. A .pptx is a zip of XML pages; the browser's
// own decompression opens it, so no library is added for this. Where that is not available (the phone
// apps, old browsers) the screen offers pasting the text instead.
// A PDF is not read: its text cannot be taken out reliably without a large library.

export const canReadFiles = typeof DecompressionStream !== 'undefined' && typeof document !== 'undefined';

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The text of every slide of a .pptx, slide by slide. Throws when the file is not a readable .pptx. */
// A real slide is a few dozen kilobytes. A far bigger one would freeze the page while it unpacks: it is skipped.
const MAX_SLIDE = 2_000_000;

export async function pptxText(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf);
  // The list of files is at the end of a zip.
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (u32(v, i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('not a zip');
  const count = u16(v, end + 10);
  let at = u32(v, end + 16);
  const slides: { n: number; method: number; size: number; local: number }[] = [];
  const dec = new TextDecoder();
  for (let k = 0; k < count && at + 46 <= buf.byteLength; k++) {
    if (u32(v, at) !== 0x02014b50) break;
    const nameLen = u16(v, at + 28);
    const name = dec.decode(new Uint8Array(buf, at + 46, nameLen));
    const m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name);
    if (m && u32(v, at + 24) <= MAX_SLIDE) slides.push({ n: Number(m[1]), method: u16(v, at + 10), size: u32(v, at + 20), local: u32(v, at + 42) });
    at += 46 + nameLen + u16(v, at + 30) + u16(v, at + 32);
  }
  if (!slides.length) throw new Error('no slides');
  slides.sort((a, b) => a.n - b.n);
  const out: string[] = [];
  for (const s of slides.slice(0, 60)) {
    const start = s.local + 30 + u16(v, s.local + 26) + u16(v, s.local + 28);
    const raw = new Uint8Array(buf, start, s.size);
    const xml = dec.decode(s.method === 8 ? await inflate(raw) : raw);
    // One line for each paragraph, made of its text runs.
    const lines = (xml.match(/<a:p[ >][\s\S]*?<\/a:p>/g) || [])
      .map((p) => (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((x) => unescape(x.slice(5, -6))).join('').trim())
      .filter(Boolean);
    if (lines.length) out.push(`${s.n}. ${lines.join('\n')}`);
  }
  if (!out.length) throw new Error('no text');
  return out.join('\n\n');
}

/** Lets the person pick a .pptx or text file and returns its words. Null when they pick nothing. */
export function pickSlides(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pptx,.txt,.md';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        if (file.size > 40_000_000) throw new Error('too large');
        const text = /\.pptx$/i.test(file.name) ? await pptxText(await file.arrayBuffer()) : /\.(txt|md)$/i.test(file.name) ? (await file.text()).trim() : '';
        if (!text) throw new Error('no text');
        resolve({ name: file.name, text });
      } catch (e) {
        reject(e);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
