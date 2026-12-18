// Generate Opera's MV3 manifest inside a temporary copy of the Firefox package.
const fs = require("node:fs");
const path = require("node:path");
const dir = process.argv[2];
const file = name => path.join(dir, name);
const source = require("../manifest.json");
const manifest = {
  manifest_version: 3,
  name: source.name,
  version: source.version,
  description: source.description,
  default_locale: source.default_locale,
  icons: { ...source.icons, 128: "icons/icon-128.png" },
  permissions: source.permissions,
  background: { service_worker: "worker.js" },
  action: source.browser_action,
  options_page: source.options_ui.page
};
function write(name, data) {
  fs.writeFileSync(file(name), JSON.stringify(data, null, 2) + "\n");
}
write("manifest.json", manifest);
fs.copyFileSync(path.join(__dirname, "../opera/worker.js"), file("worker.js"));
fs.copyFileSync(path.join(__dirname, "../opera/icon-128.png"), file("icons/icon-128.png"));
const descriptions = {
  en: "Save quotes and sources, add notes and organize research in a separate window.",
  ru: "Сохраняйте цитаты с источниками, добавляйте заметки и собирайте материалы в отдельном окне."
};
for (const [lang, message] of Object.entries(descriptions)) {
  write(`_locales/${lang}/messages.json`, { description: { message } });
}
