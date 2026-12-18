const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const ctx = vm.createContext({ URL, document: { getElementById: () => ({}) } });
for (const file of ["background/source.js", "sidebar/tools.js"]) {
  vm.runInContext(fs.readFileSync(require.resolve("../" + file), "utf8"), ctx);
}
const base = "https://example.org/article?x=1#chapter";
test("references keep anchors and omit browser directives", () => {
  const url = base + ":~:text=abc&text=xyz";
  assert.equal(ctx.reference({ pageTitle: "Book", url }), "Book. URL: " + base + ".");
  assert.equal(ctx.sourceUrl("https://a.org/#:~:text=abc"), "https://a.org/");
  assert.equal(ctx.sourceUrl("https://a.org/?q=:~:text=x"), "https://a.org/?q=:~:text=x");
});
test("navigation preserves anchors, escapes delimiters and handles paragraph breaks", () => {
  assert.equal(ctx.buildSourceUrl("a-b, c", base + ":~:text=old"), base + ":~:text=a%2Db%2C%20c");
  assert.equal(ctx.buildSourceUrl("first\nsecond", base), base + ":~:text=first,second");
  const pdf = "https://example.org/a.pdf#page=5";
  assert.equal(ctx.buildSourceUrl("quote", pdf), pdf);
});
test("legacy ranges use complete words unless the quote was edited", () => {
  const text = Array.from({length: 20}, (_, i) => "word" + i).join(" ");
  const url = "https://a.org/#:~:text=" + [text.slice(0,50),text.slice(-50)].map(s => encodeURIComponent(s.trim())).join(",");
  assert.equal(decodeURIComponent(ctx.navigationUrl({url,text})), "https://a.org/#:~:text=word0 word1 word2 word3 word4 word5,word14 word15 word16 word17 word18 word19");
  assert.equal(ctx.navigationUrl({url,text:"edited"}), url);
});

test("text and Markdown keep notes source-free and include quote pages", async () => {
  const sandbox = vm.createContext({ Blob, t: ru => ru, document: { getElementById: () => ({}) } });
  for (const file of ["background/source.js", "sidebar/tools.js", "sidebar/export.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve("../" + file), "utf8"), sandbox);
  }
  sandbox.saveExport = blob => blob.text();
  const session = { name: "Study", entries: [
    { text: "Idea", url: "", savedAt: 1 },
    { text: "Quote", page: "12–14", pageTitle: "Book", url: base + ":~:text=Quote", savedAt: 1 }
  ] };
  for (const format of [sandbox.exportTxt, sandbox.exportMarkdown]) {
    const output = await format(session);
    assert.match(output, /Idea/);
    assert.match(output, /с\. 12–14/);
    assert.ok(output.includes(base));
    assert.doesNotMatch(output, /undefined|:~:text=|\[\]\(\)|> Idea/);
  }
});
