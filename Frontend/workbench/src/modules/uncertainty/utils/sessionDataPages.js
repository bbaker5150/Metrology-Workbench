import {
  PDFArray,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  rgb,
} from "pdf-lib";

// Firepit rebuilds every downloaded PDF from page images and visible text, and
// deliberately drops attachments and metadata. These pages therefore print the
// session as ordinary, readable text at the end of the report. Nothing is
// hidden or encoded to get past that rebuild: images and Word documents, which
// Firepit checks in their own formats, are left out and listed on the page.

const TITLE = "Session data";
const INTRO =
  "This is the saved session behind the report. Import this PDF in Uncertalytics to restore it, so keep these pages with the report.";
const MARKER = "UNCERTALYTICS-SESSION-DATA v1";
const PAGE = { width: 612, height: 792, margin: 36 };
const FONT_SIZE = 6;
const LINE_HEIGHT = 7;
const LINE_CHARS = 140;
const FIRST_LINE_Y = PAGE.height - 78;
const LINES_PER_PAGE = Math.floor((FIRST_LINE_Y - 34) / LINE_HEIGHT);

// Firepit 9.2 PDF limits: 100 pages and 100 million rendered pixels, with each
// page drawn at up to 2x and 2.5 million pixels.
const MAX_PAGES = 100;
const MAX_PIXELS = 100_000_000;
const MAX_PAGE_PIXELS = 2_500_000;

const SHARED_KEY = "$same";
const MIN_SHARED_LENGTH = 60;
const MAX_RESTORED_VALUES = 5_000_000;

const checksum = (text) => {
  let crc = 0xffffffff;
  for (let index = 0; index < text.length; index += 1) {
    crc ^= text.charCodeAt(index);
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
};

const JSON_STRING = /"(?:[^"\\]|\\.)*"/g;
const LINK_TEXT = /[@#]|\/\/|www\.|\b(?:mailto|tel|sms|javascript|data|blob|ms-word|ms-excel|ms-powerpoint):/i;

// Firepit swaps ':', '.' and '@' for '#' inside web and email addresses. This
// second checksum ignores that swap only in strings that hold such text. A
// number or an ordinary string that was changed still fails.
const linkNeutralChecksum = (text) => checksum(text.replace(JSON_STRING, (string) =>
  LINK_TEXT.test(string) ? string.replace(/[:.@]/g, "#") : string));

const isObject = (value) => value !== null && typeof value === "object";

/** Write repeated objects once. Points often repeat whole instrument records. */
const packSession = (session) => {
  const counts = new Map();
  const count = (value) => {
    if (!isObject(value)) return;
    const text = JSON.stringify(value);
    if (text.length >= MIN_SHARED_LENGTH) {
      const seen = counts.get(text) || 0;
      counts.set(text, seen + 1);
      if (seen) return;
    }
    Object.values(value).forEach(count);
  };
  count(session);

  const shared = [];
  const sharedIndexes = new Map();
  const pack = (value) => {
    if (!isObject(value)) return value;
    if (Object.hasOwn(value, SHARED_KEY)) {
      throw new Error("The session uses a reserved field name and cannot be printed in the report.");
    }
    const text = JSON.stringify(value);
    if (sharedIndexes.has(text)) return { [SHARED_KEY]: sharedIndexes.get(text) };
    const packed = Array.isArray(value)
      ? value.map(pack)
      : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, pack(item)]));
    if ((counts.get(text) || 0) < 2) return packed;
    sharedIndexes.set(text, shared.length);
    shared.push(packed);
    return { [SHARED_KEY]: sharedIndexes.get(text) };
  };
  const packed = pack(session);
  return { shared, session: packed };
};

const unpackSession = ({ shared, session }) => {
  let values = 0;
  const unpack = (value, limit) => {
    values += 1;
    if (values > MAX_RESTORED_VALUES) throw new Error("too many values");
    if (!isObject(value)) return value;
    if (Array.isArray(value)) return value.map((item) => unpack(item, limit));
    if (Object.hasOwn(value, SHARED_KEY)) {
      const index = value[SHARED_KEY];
      // An entry can only use earlier entries, so a damaged file cannot loop.
      if (!Number.isInteger(index) || index < 0 || index >= limit) throw new Error("bad reference");
      return unpack(shared[index], index);
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item, limit)]));
  };
  return unpack(session, shared.length);
};

// Standard JSON escapes keep the text printable. PDF readers collapse repeated
// spaces, so the second space of a run is escaped as well. Firepit reads a web
// address up to the next space, so each string is followed by one. Otherwise its
// punctuation change would run on into the next fields.
const toPrintableJson = (value) =>
  JSON.stringify(value)
    .replace(/[^\x20-\x7e]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`)
    .replace(/ (?= )/g, "\\u0020")
    .replace(/(\\[nrt]) /g, "$1\\u0020")
    .replace(JSON_STRING, "$& ")
    .trimEnd();

const splitLines = (text) => {
  const lines = [];
  for (let start = 0; start < text.length; ) {
    let end = Math.min(text.length, start + LINE_CHARS);
    // A new line in the notes starts a new printed line, which also ends any
    // web address before it.
    const lineBreak = /\\[nrt]/.exec(text.slice(start, end));
    if (lineBreak) end = start + lineBreak.index + 2;
    // A space at the edge of a printed line would be lost.
    while (end < text.length && (text[end] === " " || text[end - 1] === " ")) end -= 1;
    lines.push(text.slice(start, end));
    start = end;
  }
  return lines;
};

const EMBEDDED_DATA = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=._-]+)*;base64,[A-Za-z0-9+/=]*/gi;

/**
 * Copy the session without content that is not plain text.
 * `notesText` is the text of a Word-format note, supplied by the caller,
 * or null when that note could not be read.
 */
export const toPrintableSession = (session, { notesText } = {}) => {
  const omitted = [];
  const source = { ...session };
  if (source.noteImages?.length) omitted.push("note images");
  if (source.noteImages) source.noteImages = [];
  if (notesText !== undefined) {
    source.notes = notesText ?? "";
    omitted.push(notesText === null ? "notes" : "notes formatting");
  }
  let removedData = false;
  const printable = JSON.parse(JSON.stringify(source), (key, value) => {
    if (typeof value !== "string" || !value.includes(";base64,")) return value;
    return value.replace(EMBEDDED_DATA, () => {
      removedData = true;
      return "";
    });
  });
  if (removedData) omitted.push("embedded files");
  return { session: printable, omitted };
};

const pagePixels = ({ width, height }) => Math.min(MAX_PAGE_PIXELS, width * height * 4);

/**
 * Add the data pages after the report. Returns false, leaving the report
 * unchanged, when the result would be larger than Firepit accepts.
 */
export const appendSessionDataPages = async (pdfDoc, session, options) => {
  const { session: printable, omitted } = toPrintableSession(session, options);
  const text = toPrintableJson({ omitted, ...packSession(printable) });
  const lines = splitLines(text);
  const pageCount = Math.ceil(lines.length / LINES_PER_PAGE);
  const existing = pdfDoc.getPages().map((page) => page.getSize());
  const pixels = existing.reduce((sum, size) => sum + pagePixels(size), 0) + pageCount * pagePixels(PAGE);
  if (existing.length + pageCount > MAX_PAGES || pixels > MAX_PIXELS) return false;

  const mono = await pdfDoc.embedFont(StandardFonts.Courier);
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.13, 0.16, 0.2);
  const muted = rgb(0.38, 0.43, 0.5);
  const left = PAGE.margin;
  const check = `${checksum(text)}-${linkNeutralChecksum(text)}`;

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const page = pdfDoc.addPage([PAGE.width, PAGE.height]);
    const draw = (value, y, size, font, color = ink) => page.drawText(value, { x: left, y, size, font, color });
    draw(`${TITLE}, page ${pageIndex + 1} of ${pageCount}`, PAGE.height - 38, 11, bold);
    draw(INTRO, PAGE.height - 50, 6.5, regular, muted);
    if (omitted.length) {
      draw(`Not included: ${omitted.join(", ")}. They remain in the session saved in Uncertalytics.`, PAGE.height - 59, 6.5, regular, muted);
    }
    draw(`${MARKER} lines ${lines.length} check ${check}`, PAGE.height - 69, FONT_SIZE, mono, muted);
    const first = pageIndex * LINES_PER_PAGE;
    lines.slice(first, first + LINES_PER_PAGE).forEach((line, index) => {
      draw(`${String(first + index + 1).padStart(5, "0")} ${line}`, FIRST_LINE_Y - index * LINE_HEIGHT, FONT_SIZE, mono);
    });
  }
  return true;
};

const contentText = (pdfDoc, page) => {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray
    ? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index))
    : [contents];
  return streams
    .map((stream) => {
      if (!stream) return "";
      const bytes = stream instanceof PDFRawStream
        ? decodePDFRawStream(stream).decode()
        : stream.getUnencodedContents?.() ?? stream.contents;
      let text = "";
      for (let index = 0; index < bytes.length; index += 8192) {
        text += String.fromCharCode(...bytes.subarray(index, index + 8192));
      }
      return text;
    })
    .join("\n");
};

// Both this app and Firepit place each text run with "1 0 0 1 x y Tm" and show
// it as one-byte hex. ASCII codes are unchanged by Firepit's rebuild.
const TEXT_RUN = /1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9a-f]*)> Tj/gi;

const pageLines = (content) => {
  const rows = new Map();
  for (const [, x, y, hex] of content.matchAll(TEXT_RUN)) {
    const key = Math.round(Number(y));
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({
      x: Number(x),
      text: hex.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))),
    });
  }
  return [...rows.values()].map((runs) =>
    runs.sort((a, b) => a.x - b.x).map((run) => run.text).join("").trimEnd());
};

/**
 * Read the session back from the printed pages. Returns null when the PDF has
 * none, and throws when pages are missing or their text has changed.
 */
export const readSessionDataPages = (pdfDoc) => {
  const lines = [];
  let header = null;
  for (const page of pdfDoc.getPages()) {
    const rows = pageLines(contentText(pdfDoc, page));
    const marker = rows.map((row) =>
      /^UNCERTALYTICS-SESSION-DATA v(\d+) lines (\d+) check ([0-9a-f]{8})-([0-9a-f]{8})$/.exec(row)).find(Boolean);
    if (!marker) continue;
    if (marker[1] !== "1") throw new Error("This report was made by a newer version of Uncertalytics. Update the app, then import it again.");
    if (header && header[0] !== marker[0]) throw new Error("This PDF combines more than one session report. Import each report separately.");
    header = marker;
    for (const row of rows) {
      const line = /^(\d{5}) (.*)$/.exec(row);
      if (line) lines[Number(line[1]) - 1] = line[2];
    }
  }
  if (!header) return null;

  const expected = Number(header[2]);
  let found = 0;
  lines.forEach(() => { found += 1; });
  if (found !== expected || lines.length !== expected) {
    throw new Error("Some session data pages are missing from this PDF. Import the complete report.");
  }
  const text = lines.join("");
  if (linkNeutralChecksum(text) !== header[4]) {
    throw new Error("The session data printed in this PDF has changed, so it was not imported. Use the original report.");
  }
  try {
    const packed = JSON.parse(text);
    return {
      session: unpackSession(packed),
      omitted: packed.omitted,
      linksChanged: checksum(text) !== header[3],
    };
  } catch {
    throw new Error("The session data printed in this PDF could not be read. Export the report again from the original session.");
  }
};
