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
  const works = sources.map(work => {
    check(string(work?.name).trim() && Array.isArray(work.entries));
    return {
      id: generateId(), archived: work.archived === true, pinned: work.pinned === true, name: work.name, color: color(work.color) || "#7c6af7",
      createdAt: Number.isFinite(work.createdAt) ? work.createdAt : Date.now(),
      entries: work.entries.map(entry => {
        check(typeof entry?.text === "string" && typeof entry.url === "string");
        if (entry.url) check(["http:", "https:", "file:", "about:", "moz-extension:"].includes(new URL(entry.url).protocol));
        check(entry.tags == null || Array.isArray(entry.tags));
        return {
          pinned: entry.pinned === true, formatted: entry.formatted === true,
          history: (entry.history || []).slice(0, 10).map(v => ({
            text: string(v.text), title: string(v.title), comment: string(v.comment),
            at: Number.isFinite(v.at) ? v.at : 0, formatted: v.formatted === true
          })),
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
  const ids = new Map();
  sources.forEach((work, i) => work.entries.forEach((e, j) => {
    if (typeof e.id === "string" && e.id) ids.set(e.id, works[i].entries[j].id);
  }));
  works.forEach((work, i) => work.entries.forEach((e, j) => {
    const links = sources[i].entries[j].links || [];
    check(Array.isArray(links));
    e.links = [...new Set(links.map(id => ids.get(id)).filter(id => id && id !== e.id))];
  }));
  return works;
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
  data.activeSession = works.find(w => !w.archived)?.id || data.activeSession;
  await setData(data);
  return { ok: true, count: works.length };
}
