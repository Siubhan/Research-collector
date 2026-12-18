// Rebuild imported records from known fields. Never reuse IDs or remote favicons.
function readBackup(input) {
  const sources = input?.format === "research-collector-v1" ? input.works : [input];
  function check(valid) {
    if (!valid) throw new Error("Некорректный файл Research Collector");
  }
  function color(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "";
  }
  function string(value) {
    check(value == null || typeof value === "string");
    return value || "";
  }
  check(Array.isArray(sources) && sources.length);
  return sources.map(work => {
    check(string(work?.name).trim() && Array.isArray(work.entries));
    return {
      id: generateId(), pinned: work.pinned === true, name: work.name, color: color(work.color) || "#7c6af7",
      createdAt: Number.isFinite(work.createdAt) ? work.createdAt : Date.now(),
      entries: work.entries.map(entry => {
        check(typeof entry?.text === "string" && typeof entry.url === "string");
        if (entry.url) check(["http:", "https:", "file:", "about:", "moz-extension:"].includes(new URL(entry.url).protocol));
        check(entry.tags == null || Array.isArray(entry.tags));
        return {
          id: generateId(), text: entry.text, url: entry.url,
          title: string(entry.title), pageTitle: string(entry.pageTitle),
          ...(entry.url && entry.bibliography ? { bibliography: {
            title: string(entry.bibliography.title), author: string(entry.bibliography.author),
            publisher: string(entry.bibliography.publisher), year: string(entry.bibliography.year)
          }} : {}),
          section: string(entry.section), page: string(entry.page), used: entry.used === true,
          comment: string(entry.comment), color: color(entry.color),
          savedAt: Number.isFinite(entry.savedAt) ? entry.savedAt : null,
          tags: (entry.tags || []).map(string), favorite: entry.favorite === true
        };
      })
    };
  });
}

async function restoreBackup(input) {
  const works = readBackup(input);
  const data = await getData();
  const names = new Set(Object.values(data.sessions).map(s => s.name));
  for (const work of works) {
    const original = work.name;
    let n = 1;
    while (names.has(work.name)) work.name = original + " (" + (++n) + ")";
    names.add(work.name);
    data.sessions[work.id] = work;
  }
  data.activeSession = works[0].id;
  await setData(data);
  return { ok: true, count: works.length };
}
