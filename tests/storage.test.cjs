const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function start() {
  let data = {};
  let listener;
  const browser = {
    storage: { local: {
      get: async () => structuredClone(data),
      set: async changes => Object.assign(data, structuredClone(changes))
    } },
    contextMenus: { create() {}, onClicked: { addListener() {} } },
    runtime: { onMessage: { addListener(fn) { listener = fn; } } }
  };
  const ctx = vm.createContext({ browser, URL });
  for (const script of require("../manifest.json").background.scripts) {
    vm.runInContext(fs.readFileSync(require.resolve("../" + script), "utf8"), ctx);
  }
  return (type, fields = {}) => new Promise(resolve => listener({ type, ...fields }, null, resolve));
}

const entry = { text: "Quote", url: "https://example.org", tags: ["A"], favorite: true };
const work = { name: "Study", entries: [entry] };

test("single and multi-work imports preserve existing entries and assign fresh IDs", async () => {
  const send = start();
  await send("ADD_ENTRY", { entry });
  await send("RESTORE_BACKUP", { input: work });
  await send("RESTORE_BACKUP", { input: { format: "research-collector-v1", works: [work, work] } });
  const works = Object.values((await send("GET_SESSIONS")).sessions);
  assert.equal(new Set(works.map(w => w.name)).size, 4);
  assert.equal(new Set(works.map(w => w.entries[0].id)).size, 4);
  assert.ok(works.every(w => w.entries[0].favorite && w.entries[0].tags[0] === "A"));
});

test("bad URL rejects the whole batch", async () => {
  const send = start();
  const bad = { ...work, entries: [{ ...entry, url: "javascript:void(0)" }] };
  const input = { format: "research-collector-v1", works: [work, bad] };
  assert.equal((await send("RESTORE_BACKUP", { input })).ok, false);
  assert.equal(Object.keys((await send("GET_SESSIONS")).sessions).length, 1);
});

test("trash restores a quote and purges a work", async () => {
  const send = start();
  await send("RESTORE_BACKUP", { input: work });
  const { sessions, activeSession } = await send("GET_SESSIONS");
  const id = sessions[activeSession].entries[0].id;
  await send("DELETE_ENTRY", { entryId: id });
  assert.equal((await send("GET_TRASH"))[0].entry.id, id);
  await send("CHANGE_TRASH", { id, restore: true });
  await send("DELETE_SESSION", { sessionId: activeSession });
  assert.equal((await send("GET_TRASH"))[0].work.entries[0].id, id);
  await send("CHANGE_TRASH", { id: activeSession, restore: false });
  assert.equal((await send("GET_TRASH")).length, 0);
  assert.equal((await send("GET_SESSIONS")).sessions[activeSession], undefined);
});
