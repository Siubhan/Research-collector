const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function start() {
  let data = {};
  let listener, onMenuClick, onChange;
  const menus = new Map();
  const browser = {
    storage: { onChanged: { addListener(fn) { onChange = fn; } }, local: {
      get: async () => structuredClone(data),
      remove: async keys => { for (const key of keys) delete data[key]; },
      set: async changes => {
        Object.assign(data, structuredClone(changes));
        onChange({ sessions: { newValue: data.sessions } }, "local");
      }
    } },
    contextMenus: {
      create(item) { menus.set(item.id, item); },
      update(id, fields) { Object.assign(menus.get(id), fields); },
      remove(id) {
        menus.delete(id);
        for (const item of menus.values()) if (item.parentId === id) menus.delete(item.id);
      },
      onClicked: { addListener(fn) { onMenuClick = fn; } }
    },
    runtime: { onMessage: { addListener(fn) { listener = fn; } } }
  };
  const ctx = vm.createContext({ browser, URL });
  for (const script of require("../manifest.json").background.scripts) {
    vm.runInContext(fs.readFileSync(require.resolve("../" + script), "utf8"), ctx);
  }
  const send = (type, fields = {}) => new Promise(resolve => listener({ type, ...fields }, null, resolve));
  send.menus = menus;
  send.select = menuItemId => onMenuClick({ menuItemId, selectionText: "Selected" }, { url: "https://example.org" });
  return send;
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
  assert.equal((await send("GET_SESSIONS")).trashCount, 0);
  await send("DELETE_SESSION", { sessionId: activeSession });
  assert.equal((await send("GET_SESSIONS")).trashCount, 1);
  assert.equal((await send("GET_TRASH"))[0].work.entries[0].id, id);
  await send("CHANGE_TRASH", { id: activeSession, restore: false });
  assert.equal((await send("GET_TRASH")).length, 0);
  assert.equal((await send("GET_SESSIONS")).sessions[activeSession], undefined);
});

test("one-off saves from popup and selection menu keep the active work", async () => {
  const send = start();
  const { activeSession: target } = await send("GET_SESSIONS");
  const { id } = await send("CREATE_SESSION", { name: "Current" });
  await send("RENAME_SESSION", { sessionId: target, name: "Other" });
  const item = "save-in:" + target;
  assert.equal(send.menus.get(item).title, "Other");
  await send("ADD_ENTRY", { sessionId: target, entry });
  await send.select(item);
  await send.select("save-quote");
  const state = await send("GET_SESSIONS");
  assert.equal(state.activeSession, id);
  assert.equal(state.sessions[target].entries.length, 2);
  assert.equal(state.sessions[id].entries.length, 1);
  await send("DELETE_SESSION", { sessionId: target });
  assert.equal(send.menus.has(item), false);
  assert.equal((await send("ADD_ENTRY", { sessionId: target, entry })).ok, false);
  assert.equal((await send("GET_SESSIONS")).sessions[id].entries.length, 1);
});

test("rapid saves serialize, warn on duplicates and allow explicit copies", async () => {
  const send = start();
  const results = await Promise.all(["a b", "a  b", "c"].map(text =>
    send("ADD_ENTRY", { entry: { ...entry, text } })));
  assert.equal(results[1].duplicate, true);
  await send("ADD_ENTRY", { entry: { ...entry, text: "a b" }, allowDuplicate: true });
  const state = await send("GET_SESSIONS");
  assert.equal(state.sessions[state.activeSession].entries.length, 3);
});

test("bulk move is atomic, undo returns each quote to its own pinned or unpinned project", async () => {
  const send = start();
  await send("ADD_ENTRY", { entry });
  const { activeSession: a } = await send("GET_SESSIONS");
  await send("PIN_WORK", { sessionId: a });
  const { id: b } = await send("CREATE_SESSION", { name: "B" });
  await send("ADD_ENTRY", { entry });
  const { id: target } = await send("CREATE_SESSION", { name: "C" });
  const { sessions } = await send("GET_SESSIONS");
  const moves = [a, b].map(key => ({ id: sessions[key].entries[0].id, target }));
  const bad = await send("MOVE_ENTRIES", { moves: [...moves, { id: "missing", target }] });
  assert.equal(bad.ok, false);
  assert.equal((await send("GET_SESSIONS")).sessions[target].entries.length, 0);
  const { undo } = await send("MOVE_ENTRIES", { moves });
  assert.equal((await send("GET_SESSIONS")).sessions[target].entries.length, 2);
  await send("MOVE_ENTRIES", { moves: undo });
  const restored = await send("GET_SESSIONS");
  assert.equal(restored.sessions[a].pinned, true);
  for (const key of [a, b]) assert.equal(restored.sessions[key].entries[0].id, sessions[key].entries[0].id);
});

test("notes, usage flags and page ranges survive export and import", async () => {
  const send = start();
  await send("ADD_ENTRY", { entry: { text: "Idea", section: "Ideas", url: "", pageTitle: "", tags: ["A"] } });
  await send("ADD_ENTRY", { entry: { ...entry, page: "12–14" } });
  const { sessions, activeSession } = await send("GET_SESSIONS");
  const entryId = sessions[activeSession].entries[0].id;
  await send("UPDATE_ENTRY", { entryId, fields: { used: true } });
  const input = (await send("GET_SESSIONS")).sessions[activeSession];
  await send("RESTORE_BACKUP", { input });
  const copy = Object.values((await send("GET_SESSIONS")).sessions).find(s => s.id !== activeSession);
  assert.equal(copy.entries[0].url, "");
  assert.equal(copy.entries[0].section, "Ideas");
  assert.equal(copy.entries[0].used, true);
  assert.equal(copy.entries[1].page, "12–14");
});

test("source edits are shared within the project and survive backup", async () => {
  const send = start();
  for (const text of ["first", "second"]) {
    await send("ADD_ENTRY", { entry: { text, url: entry.url + "/#:~:text=" + text } });
  }
  const { sessions, activeSession } = await send("GET_SESSIONS");
  const bibliography = { author: "A", title: "Study", year: "2026", publisher: "Press" };
  await send("UPDATE_ENTRY", { entryId: sessions[activeSession].entries[0].id, fields: { bibliography } });
  await send("ADD_ENTRY", { entry: { text: "third", url: entry.url + "/#chapter" } });
  const input = (await send("GET_SESSIONS")).sessions[activeSession];
  await send("RESTORE_BACKUP", { input });
  const works = Object.values((await send("GET_SESSIONS")).sessions);
  assert.equal(works.length, 2);
  assert.ok(works.every(w => w.entries.length === 3 && w.entries.every(e => e.bibliography.author === "A")));
});

test("archive keeps an active project and removes archived destinations", async () => {
  const send = start();
  const first = (await send("GET_SESSIONS")).activeSession;
  await send("CREATE_SESSION", { name: "Second" });
  const sessionId = (await send("GET_SESSIONS")).activeSession;
  assert.ok((await send("ARCHIVE_WORK", { sessionId })).ok);
  assert.equal((await send("GET_SESSIONS")).activeSession, first);
  assert.equal(send.menus.has("save-in"), false);
  for (const type of ["ADD_ENTRY", "SWITCH_SESSION"]) assert.equal((await send(type, { sessionId, entry })).ok, false);
  for (const type of ["ARCHIVE_WORK", "DELETE_SESSION"]) assert.equal((await send(type, { sessionId: first })).ok, false);
  assert.ok((await send("ARCHIVE_WORK", { sessionId })).ok);
  assert.ok(send.menus.has("save-in"));
});

test("manual order, pins, bounded history and remapped links survive backup", async () => {
  const send = start();
  const sessionId = (await send("GET_SESSIONS")).activeSession;
  for (const text of ["A","B","C"]) await send("ADD_ENTRY", { entry: { text, url: "" } });
  const read = async () => (await send("GET_SESSIONS")).sessions[sessionId];
  const [a,b,c] = (await read()).entries;
  const change = fields => send("UPDATE_ENTRY", { entryId: a.id, fields });
  await change({ links: [b.id], pinned: true });
  assert.equal((await read()).entries[0].history, undefined);
  const move = id => send("REORDER_ENTRY", { sessionId, id, target: b.id, after: false });
  assert.equal((await move(a.id)).ok, false);
  assert.ok((await move(c.id)).ok);
  for (let i=0; i<12; i++) await change({ text: String(i), formatted: true });
  await change({ used: true });
  await send("RESTORE_BACKUP", { input: await read() });
  const { sessions, activeSession } = await send("GET_SESSIONS");
  const [copy, second, third] = sessions[activeSession].entries;
  assert.equal(second.text, "C");
  assert.equal(third.text, "B");
  assert.notEqual(third.id, b.id);
  assert.equal(copy.links[0], third.id);
  assert.ok(copy.pinned && copy.formatted);
  assert.equal(copy.history.length, 10);
  assert.equal(copy.history[0].text, "10");
});
