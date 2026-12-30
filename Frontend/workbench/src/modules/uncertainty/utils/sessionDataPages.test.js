import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, decodePDFRawStream } from "pdf-lib";
import { appendSessionDataPages, readSessionDataPages } from "./sessionDataPages";
import { createSessionPdfBytes, parseSessionPdf } from "./fileIo";

const instrument = { id: "tmde-1", name: "Fluke 5790B", ranges: [{ min: 0, max: 2.2, unit: "V" }, { min: 2.2, max: 22, unit: "V" }] };
const makeSession = (points = 40) => ({
  id: "session-1",
  name: "Bench  µV ±5 Ω 😀",
  notes: "First line\nTwo  spaces and a \"quote\" \\ slash ",
  testPoints: Array.from({ length: points }, (_, index) => ({
    id: index, value: 1.0000000000000002 * index, instrument, empty: null, flag: false, label: `Point ${index}`,
  })),
});
const printed = async (session, options) => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const added = await appendSessionDataPages(pdf, session, options);
  return { added, bytes: await pdf.save() };
};

// The replacements Firepit 9.2 makes in each page's text, with its line breaks.
const firepitLinkText = (text) => text
  .replace(/([a-z][a-z0-9+.-]{0,31}):(?=\/\/)/gi, "$1#")
  .replace(/\b(mailto|tel|sms|javascript|data|blob|ms-word|ms-excel|ms-powerpoint):/gi, "$1#")
  .replace(/([a-z][a-z0-9+.-]{0,31})#\/\/([^\s/?#]+)/gi, (_, scheme, host) => `${scheme}#//${host.replace(/[.@]/g, "#")}`)
  .replace(/\bwww\.[^\s/?#]+/gi, (value) => value.replace(/\./g, "#"))
  .replace(/\b([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})\b/gi, (_, mailbox, host) => `${mailbox}#${host.replace(/\./g, "#")}`);
const applyFirepitLinkText = async (bytes) => {
  const pdf = await PDFDocument.load(bytes);
  for (const page of pdf.getPages().slice(1)) {
    const contents = page.node.Contents();
    const stream = contents.size ? contents.lookup(0) : contents;
    const source = new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
    const lines = [...source.matchAll(/<([0-9A-F]+)> Tj/g)].map(([, hex]) => Buffer.from(hex, "hex").toString("latin1"));
    const changed = firepitLinkText(lines.join("\n")).split("\n");
    let index = 0;
    const output = source.replace(/<[0-9A-F]+> Tj/g, () => `<${Buffer.from(changed[index++], "latin1").toString("hex")}> Tj`);
    page.node.set(PDFName.of("Contents"), pdf.context.register(pdf.context.stream(output)));
  }
  return pdf.save();
};
const read = async (bytes) => readSessionDataPages(await PDFDocument.load(bytes));

describe("session data pages", () => {
  it("restores every value exactly, over several pages", async () => {
    const session = makeSession(400);
    const { added, bytes } = await printed(session);
    expect(added).toBe(true);
    const result = await read(bytes);
    expect(result).toEqual({ session, omitted: [], linksChanged: false });
    // Shared records come back as separate objects, as in a normal session.
    expect(result.session.testPoints[0].instrument).not.toBe(result.session.testPoints[1].instrument);
  });

  it("leaves out images and Word files, and names them", async () => {
    const image = "data:image/png;base64,AQIDBAUG";
    const session = { ...makeSession(1), notes: "uncertainty-docx:v1;base64,UEsDBA==", noteImages: [{ id: 1, fileObject: image }], extra: `<img src="${image}">` };
    const result = await read((await printed(session, { notesText: "Plain notes" })).bytes);
    expect(result.session).toEqual({ ...session, notes: "Plain notes", noteImages: [], extra: '<img src="">' });
    expect(result.omitted).toEqual(["note images", "notes formatting", "embedded files"]);
    const unread = await read((await printed(session, { notesText: null })).bytes);
    expect(unread.session.notes).toBe("");
    expect(unread.omitted).toContain("notes");
  });

  it("rejects missing pages instead of importing part of a session", async () => {
    const pdf = await PDFDocument.load((await printed(makeSession(400))).bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(3);
    pdf.removePage(2);
    await expect(pdf.save().then(read)).rejects.toThrow("missing");
  });

  it("rejects changed values but accepts Firepit's link punctuation", async () => {
    const session = { id: 1, testPoints: [], link: "https://example.test/a", reading: "12345", limit: "67.25" };
    const { bytes } = await printed(session);
    const edit = async (from, to) => {
      const pdf = await PDFDocument.load(bytes);
      const page = pdf.getPages()[1];
      const hex = (text) => [...text].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("").toUpperCase();
      const contents = page.node.Contents();
      const stream = contents.size ? contents.lookup(0) : contents;
      const text = new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
      expect(text).toContain(hex(from));
      page.node.set(PDFName.of("Contents"), pdf.context.register(pdf.context.stream(text.replace(hex(from), hex(to)))));
      return pdf;
    };
    const relinked = readSessionDataPages(await edit("https://example.test", "https#//example#test"));
    expect(relinked.linksChanged).toBe(true);
    expect(relinked.session.link).toBe("https#//example#test/a");
    // The same swap outside an address is damage, not link punctuation.
    await expect(edit("67.25", "67#25").then(readSessionDataPages)).rejects.toThrow("has changed");
    await expect(edit("12345", "12346").then(readSessionDataPages)).rejects.toThrow("has changed");
  });

  it.each([
    "https://example.com", "www.example.com", "lab@example.com", "https://lab.example.com:8443",
  ])("keeps the fields after %s unchanged", async (link) => {
    const session = {
      id: 1, testPoints: [], link, reading: 1.25, list: [link, "1.25", "10.5", 2.5], tag: "A.B:C",
      notes: `See ${link}\n1.25 V\t${link}\t10.5 V\n  indented 3.5`,
    };
    const result = await read(await applyFirepitLinkText((await printed(session)).bytes));
    expect(result.linksChanged).toBe(true);
    const { link: readLink, list, notes, ...rest } = result.session;
    expect(rest).toEqual({ id: 1, testPoints: [], reading: 1.25, tag: "A.B:C" });
    expect(list.slice(1)).toEqual(["1.25", "10.5", 2.5]);
    // Only the address changes. One split over two lines is changed in part.
    const neutral = (text) => text.replace(/[:.@]/g, "#");
    const addresses = notes.split(/\s+/).filter((word) => neutral(word) === neutral(link));
    expect([readLink, list[0], ...addresses].map(neutral)).toEqual(Array(4).fill(neutral(link)));
    expect(addresses.reduce((text, word) => text.replace(word, link), notes)).toBe(session.notes);
  });

  it("does not print a session that would exceed Firepit's limits", async () => {
    const session = { id: 1, testPoints: Array.from({ length: 9000 }, (_, id) => ({ id, text: `${id}-`.repeat(30) })) };
    const pdf = await PDFDocument.create();
    expect(await appendSessionDataPages(pdf, session)).toBe(false);
    expect(pdf.getPageCount()).toBe(0);
  });

  it("is imported when the report has no attachment, and ignored otherwise", async () => {
    const session = { ...makeSession(3), noteImages: [] };
    const { pdfBytes, restorable } = await createSessionPdfBytes(session, new Map(), { includeDataPages: true });
    expect(restorable).toBe(true);
    const original = await PDFDocument.load(pdfBytes);
    const stripped = await PDFDocument.create();
    (await stripped.copyPages(original, original.getPageIndices())).forEach((page) => stripped.addPage(page));
    const bytes = await stripped.save();
    const result = await parseSessionPdf({ arrayBuffer: async () => bytes });
    expect(result.session).toEqual(session);
    expect(result.omitted).toEqual([]);

    const plain = await createSessionPdfBytes(session, new Map());
    expect((await PDFDocument.load(plain.pdfBytes)).getPageCount()).toBeLessThan(original.getPageCount());
  });
});
