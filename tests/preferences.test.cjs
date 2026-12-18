const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

test("appearance settings persist and update all open views", async () => {
  const values = { theme: "dark" };
  const listeners = [];
  const browser = { storage: {
    local: {
      get: async () => ({ ...values }),
      set(changes) {
        Object.assign(values, changes);
        for (const [key, newValue] of Object.entries(changes)) {
          for (const fn of listeners) fn({ [key]: { newValue } }, "local");
        }
      }
    },
    onChanged: { addListener(fn) { listeners.push(fn); } }
  } };
  const script = fs.readFileSync(require.resolve("../ui.js"), "utf8");
  async function open(controls = {}) {
    const dataset = {};
    const document = { documentElement: { dataset }, getElementById: id => controls[id] };
    vm.runInNewContext(script, { isRussian: true, browser, document });
    await new Promise(resolve => setImmediate(resolve));
    return dataset;
  }
  const sidebar = await open();
  const library = await open();
  const options = { density: {}, textSize: {}, theme: {} };
  await open(options);
  assert.deepEqual(sidebar, { theme: "dark", density: "regular", textSize: "normal" });
  options.density.value = "compact";
  options.density.onchange();
  options.textSize.value = "larger";
  options.textSize.onchange();
  for (const view of [library, sidebar, await open()]) {
    assert.deepEqual(view, { theme: "dark", density: "compact", textSize: "larger" });
  }
});
