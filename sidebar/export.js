// Blob URLs require a document and are unavailable in MV3 service workers.
async function saveExport(blob, name, extension) {
  const url = URL.createObjectURL(blob);
  const safeName = name.replace(/[\\/:*?"<>|\s]+/g, "_");
  try {
    await browser.downloads.download({ url, filename: safeName + "_sources." + extension, saveAs: true });
  } catch {
    notify(t("Экспорт отменён или не удался", "Export cancelled or failed"));
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

function exportJson(session) {
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
  return saveExport(blob, session.name, "json");
}

function exportTxt(session) {
  const text = session.entries.map((e, i) => {
    let out = `[${i + 1}]${e.title ? " " + e.title : ""}\n${e.text}${e.url ? `\n    — ${e.bibliography?.title || e.pageTitle || ""}${pageLabel(e)}\n    ${sourceUrl(e.url)}` : ""}\n    (сохранено: ${new Date(e.savedAt).toLocaleString("ru")})`;
    if (e.comment) out += `\n    Комментарий: ${e.comment}`;
    return out;
  }).join("\n\n");

  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  return saveExport(blob, session.name, "txt");
}

function exportMarkdown(session) {
  const date = new Date().toLocaleDateString("ru");

  let md = `# ${session.name}\n\n_Экспорт: ${date}_\n\n---\n\n`;

  session.entries.forEach((e, i) => {
    if (e.title) md += `## ${e.title}\n\n`;
    if (e.url) {
      md += `> ${e.text.replace(/\n/g, "\n> ")}\n\n`;
      const sourceLabel = e.bibliography?.title || e.pageTitle || sourceUrl(e.url);
      md += `**Источник:** [${sourceLabel}](${sourceUrl(e.url)})${pageLabel(e)}\n\n`;
    } else {
      md += e.text + "\n\n";
    }
    if (e.comment) md += `**Комментарий:** ${e.comment}\n\n`;
    md += `---\n\n`;
  });

  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  return saveExport(blob, session.name, "md");
}
