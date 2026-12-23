// Reading the words out of a PowerPoint file on the device: a small zip is built here and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { pptxText } from '../src/lib/slidesText.ts';

/** A zip with the given files. `deflate` files are compressed, the others stored. */
function zip(files: { name: string; text: string; deflate?: boolean }[]): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = enc.encode(f.text);
    const data = f.deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(8, f.deflate ? 8 : 0, true);
    local.setUint32(18, data.length, true); local.setUint32(22, raw.length, true); local.setUint16(26, name.length, true);
    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true); head.setUint16(10, f.deflate ? 8 : 0, true);
    head.setUint32(20, data.length, true); head.setUint32(24, raw.length, true); head.setUint16(28, name.length, true); head.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out.buffer;
}

const slide = (...lines: string[]) => `<p:sld><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}<a:p ><a:endParaRPr/></a:p></p:txBody></p:sld>`;

test('reads the text of each slide, in slide order, stored or compressed', async () => {
  const buf = zip([
    { name: '[Content_Types].xml', text: '<Types/>' },
    { name: 'ppt/slides/slide2.xml', text: slide('Costs &amp; risks', 'Three months'), deflate: true },
    { name: 'ppt/slides/slide10.xml', text: slide('Thank you'), deflate: true },
    { name: 'ppt/slides/slide1.xml', text: slide('Why we launch in March') },
    { name: 'ppt/slides/_rels/slide1.xml.rels', text: '<Relationships/>' },
  ]);
  assert.equal(await pptxText(buf), '1. Why we launch in March\n\n2. Costs & risks\nThree months\n\n10. Thank you');
});

test('a file that is not a presentation is refused, never guessed', async () => {
  await assert.rejects(pptxText(new TextEncoder().encode('just some text, long enough to look at').buffer as ArrayBuffer));
  await assert.rejects(pptxText(zip([{ name: 'word/document.xml', text: '<w:t>hello</w:t>' }])));
});
