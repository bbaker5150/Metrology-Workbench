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
    const session = { ...makeSession(1), link: "https://example.test/a", reading: "12345" };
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
    await expect(edit("12345", "12346").then(readSessionDataPages)).rejects.toThrow("has changed");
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
