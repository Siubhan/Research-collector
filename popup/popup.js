async function init() {
  const send = msg => browser.runtime.sendMessage(msg);
  const { sessions, activeSession } = await send({ type: "GET_SESSIONS" });
  const destination = document.getElementById("destination");
  const text = document.getElementById("input-text");
  const title = document.getElementById("input-title");
  const comment = document.getElementById("input-comment");
  const btn = document.getElementById("btn-save");
  const status = document.getElementById("status");
  const duplicate = t("Такая цитата уже есть. Сохранить ещё раз?", "This quote already exists. Save another copy?");
  const failed = t("Не сохранено. Проверьте работу и свободное место.", "Not saved. Check the project and available storage.");
  destination.add(new Option(t("Текущая · ", "Current · ") + sessions[activeSession].name, ""));
  for (const work of Object.values(sessions)) {
    if (!work.archived && work.id !== activeSession) destination.add(new Option(work.name, work.id));
  }
  const draft = location.hash && await send({ type: "GET_DRAFT", key: location.hash.slice(1) });
  if (location.hash && !draft) {
    status.textContent = t("Выделите текст ещё раз.", "Select the text again.");
    btn.disabled = true;
    return;
  }
  let source = draft ? draft.entry : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  if (draft) {
    text.value = draft.entry.text;
    if (draft.sessionId && draft.sessionId !== activeSession) destination.value = draft.sessionId;
    status.textContent = draft.duplicate ? duplicate : draft.failed ? failed : "";
    comment.focus();
  }
  const tabSource = source;
  const { quickDraft } = await browser.storage.local.get("quickDraft");
  const quickId = !draft && quickDraft ? quickDraft.id : crypto.randomUUID();
  const discard = document.getElementById("discard-draft");
  if (!draft && quickDraft) {
    source = quickDraft.source;
    text.value = quickDraft.text;
    title.value = quickDraft.title;
    comment.value = quickDraft.comment;
    destination.value = quickDraft.sessionId === activeSession ? "" : quickDraft.sessionId;
    discard.hidden = false;
    discard.textContent = t("Удалить черновик", "Discard draft");
    discard.onclick = async () => {
      await browser.storage.local.remove("quickDraft");
      source = tabSource;
      text.value = title.value = comment.value = destination.value = "";
      discard.hidden = true;
      status.textContent = "";
      text.focus();
    };
  }
  function showSource() {
    status.textContent = discard.hidden ? "" : t("Черновик", "Draft") + " · " + (source.title || source.url || "—");
  }
  if (!draft) showSource();
  async function persist() {
    if (!text.value && !title.value && !comment.value) return browser.storage.local.remove("quickDraft");
    await browser.storage.local.set({ quickDraft: {
      id: quickId, text: text.value, title: title.value, comment: comment.value,
      sessionId: destination.value || activeSession,
      source: { url: source?.url || "", title: (draft ? source.pageTitle : source?.title) || "" }
    } });
  }
  for (const field of [text, title, comment, destination]) {
    field.addEventListener("input", () => persist().catch(() => { status.textContent = failed; }));
  }
  if (draft && !quickDraft) await persist();
  function signature() {
    return JSON.stringify([destination.value, text.value]);
  }
  let approved = draft?.duplicate ? signature() : null;
  for (const input of [text, destination]) input.oninput = () => {
    approved = null;
    showSource();
  };
  btn.onclick = async () => {
    if (destination.selectedIndex < 0) return destination.focus();
    if (!text.value.trim()) return text.focus();
    const entry = {
      text: text.value.trim(), url: source?.url || "",
      pageTitle: (draft ? source.pageTitle : source?.title) || "",
      title: title.value.trim(), comment: comment.value.trim()
    };
    btn.disabled = true;
    try {
      const result = await send({
        type: "ADD_ENTRY", sessionId: destination.value || activeSession,
        entry, allowDuplicate: approved === signature()
      });
      if (result.duplicate) {
        approved = signature();
        status.textContent = duplicate;
      } else if (!result.ok) status.textContent = failed;
      else {
        const stored = (await browser.storage.local.get("quickDraft")).quickDraft;
        if (stored?.id === quickId) await browser.storage.local.remove("quickDraft");
        source = tabSource;
        discard.hidden = true;
        text.value = title.value = comment.value = destination.value = "";
        approved = null;
        status.textContent = t("Сохранено ✓", "Saved ✓");
        if (draft) window.close();
      }
    } catch {
      status.textContent = failed;
    } finally {
      btn.disabled = false;
    }
  };
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") btn.click();
  });
  const open = document.getElementById("btn-sidebar");
  const useSidebar = browser.runtime.getManifest().manifest_version === 2 && browser.sidebarAction;
  if (!useSidebar) open.textContent = t("Библиотека в отдельном окне", "Open library in a window");
  open.onclick = async () => {
    try {
      if (useSidebar) await browser.sidebarAction.open();
      else await openLibrary();
      window.close();
    } catch {
      status.textContent = t("Не удалось открыть библиотеку", "Could not open the library");
    }
  };
}

async function openLibrary() {
  const url = browser.runtime.getURL("sidebar/sidebar.html");
  if (browser.runtime.getContexts) {
    const contexts = await browser.runtime.getContexts({ documentUrls: [url] });
    const existing = contexts.find(context => context.windowId >= 0);
    if (existing) {
      try {
        await browser.windows.update(existing.windowId, { focused: true });
        return;
      } catch {
        // The window may have closed while its context was being resolved.
      }
    }
  }
  await browser.windows.create({ type: "popup", url, width: 460, height: 760 });
}

init();
