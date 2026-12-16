const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

test("Opera ZIP boots a classic worker and rebuilds menus on restart", async t => {
  const root = path.resolve(__dirname, "..");
  const version = require("../manifest.json").version;
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "rc-opera-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync("unzip", ["-q", path.join(root, "web-ext-artifacts", "research-collector-opera-" + version + ".zip"), "-d", dir]);
  const read = file => fs.readFileSync(path.join(dir, file), "utf8");
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.browser_specific_settings, undefined);
  for (const file of [manifest.action.default_popup, manifest.options_page, "sidebar/sidebar.html"]) {
    for (const [,script] of read(file).matchAll(/<script src="([^"]+)"/g)) read(path.join(path.dirname(file), script));
  }
  const menus = new Map();
  let data = {};
  async function boot() {
    let handler, changed;
    const chrome = {
      i18n: { getUILanguage: () => "en" },
      runtime: { getManifest: () => manifest, onMessage: { addListener(fn) { handler = fn; } } },
      contextMenus: {
        removeAll(done) { menus.clear(); done(); },
        create(item) {
          assert.ok(!menus.has(item.id));
          menus.set(item.id, item);
        },
        onClicked: { addListener() {} }
      },
      storage: {
        local: {
          get: async () => structuredClone(data),
          set: async value => {
            data = structuredClone(value);
            changed({ sessions: { newValue: data.sessions } }, "local");
          }
        },
        onChanged: { addListener(fn) { changed = fn; } }
      }
    };
    const ctx = vm.createContext({ chrome, URL, importScripts(...files) {
      for (const file of files) vm.runInContext(read(file), ctx, { filename: file });
    } });
    vm.runInContext(read(manifest.background.service_worker), ctx);
    await new Promise(resolve => setImmediate(resolve));
    return msg => new Promise(resolve => handler(msg, {}, resolve));
  }
  const send = await boot();
  const { activeSession } = await send({ type: "GET_SESSIONS" });
  await send({ type: "CREATE_SESSION", name: "Second" });
  await send({ type: "ADD_ENTRY", sessionId: activeSession, entry: { text: "Sample", url: "https://example.org" } });
  const restarted = await boot();
  assert.equal(menus.get("save-in:" + activeSession).title, "New project");
  const result = await restarted({ type: "GET_SESSIONS" });
  assert.equal(result.sessions[activeSession].entries[0].text, "Sample");
  assert.notEqual(result.activeSession, activeSession);
});
