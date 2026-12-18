const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

test("DOCX references one source twice and escapes user text", async t => {
  const ctx = vm.createContext({ TextEncoder, Blob, t: ru => ru, saveExport: blob => blob,
    document: { getElementById: () => ({}) } });
  for (const file of ["background/source.js", "sidebar/tools.js", "sidebar/word.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve("../" + file), "utf8"), ctx);
  }
  const entries = [
    { text: "A & B", pageTitle: "Book", url: "https://example.org/#page=2", page: "2" },
    { text: "C", pageTitle: "Book", url: "https://example.org/#:~:text=C", page: "3" },
    { text: "<note>", url: "" }
  ];
  assert.equal(ctx.references(entries).lines.length, 1);
  assert.equal(ctx.references(["a", "b"].map(x => ({pageTitle:x, url:"https://example.org/#/" + x}))).lines.length, 2);
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "word-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "test.docx");
  fs.writeFileSync(file, Buffer.from(await ctx.exportWord({ name: "Study", entries }).arrayBuffer()));
  execFileSync("unzip", ["-tq", file]);
  const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
  assert.match(xml, /A &amp; B \[1, с\. 2\]/);
  assert.match(xml, /C \[1, с\. 3\]/);
  assert.match(xml, /&lt;note&gt;<\/w:t>/);
  assert.doesNotMatch(xml, /:~:text=|#page=/);
});
