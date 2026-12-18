// Minimal uncompressed ZIP for the three UTF-8 OOXML parts. All paths are fixed.
function wordPackage(files) {
  const encoder = new TextEncoder();
  const records = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path);
    const bytes = encoder.encode(content);
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // DOS date, 1980-01-01
    local.setUint32(14, ~crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, name.length, true);
    records.push(local, name, bytes);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    new Uint8Array(header.buffer).set(new Uint8Array(local.buffer, 4), 6);
    header.setUint32(42, offset, true);
    directory.push(header, name);
    directorySize += header.byteLength + name.length;
    offset += local.byteLength + name.length + bytes.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...records, ...directory, end], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  });
}

function wordParagraph(text, size = 24, bold = false) {
  const xml = String(text).toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/\r\n?|\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
  return `<w:p><w:pPr><w:spacing w:after="140"/></w:pPr><w:r><w:rPr>
    <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>
    ${bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml}</w:t></w:r></w:p>`;
}

function exportWord(session) {
  const { lines, numbers } = references(session.entries);
  const paragraphs = [wordParagraph(session.name, 36, true)];
  const sections = new Map();
  for (const entry of session.entries) {
    const name = entry.section || "";
    if (!sections.has(name)) sections.set(name, []);
    sections.get(name).push(entry);
  }
  for (const [name, entries] of sections) {
    if (name || sections.size > 1) paragraphs.push(wordParagraph(name || t("Без раздела", "Unfiled"), 30, true));
    for (const entry of entries) {
      if (entry.title) paragraphs.push(wordParagraph(entry.title, 26, true));
      const number = numbers.get(publicationUrl(entry));
      const citation = number ? " [" + number + pageLabel(entry) + "]" : "";
      paragraphs.push(wordParagraph(entry.text + citation, 28));
      if (entry.comment) paragraphs.push(wordParagraph(t("Комментарий — ", "Comment — ") + entry.comment));
    }
  }
  if (lines.length) {
    paragraphs.push(wordParagraph(t("Список литературы", "References"), 30, true));
    for (const line of lines) paragraphs.push(wordParagraph(line));
  }
  const blob = wordPackage({
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join("")}<w:sectPr/></w:body></w:document>`
  });
  return saveExport(blob, session.name, "docx");
}
