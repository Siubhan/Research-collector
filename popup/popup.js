async function send(msg) {
  return browser.runtime.sendMessage(msg);
}

async function init() {
  const { sessions, activeSession } = await send({ type: "GET_SESSIONS" });
  const session = sessions[activeSession];
  if (!session) return;

  const destination = document.getElementById("destination");
  destination.add(new Option("Текущая · " + session.name, ""));
  for (const work of Object.values(sessions)) {
    if (work.id !== activeSession) destination.add(new Option(work.name, work.id));
  }
  const btn = document.getElementById("btn-save");
  btn.addEventListener("click", async () => {
    const text = document.getElementById("input-text").value.trim();
    if (!text) return;

    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    const url = tab ? tab.url : "";
    const pageTitle = tab ? tab.title : "";
    const title = document.getElementById("input-title").value.trim();
    const comment = document.getElementById("input-comment").value.trim();

    const result = await send({
      type: "ADD_ENTRY", sessionId: destination.value || activeSession,
      entry: { text, url, pageTitle, title, comment }
    });
    if (!result.ok) {
      btn.textContent = "Не сохранено. Проверьте работу";
      return;
    }
    destination.value = "";

    document.getElementById("input-text").value = "";
    document.getElementById("input-title").value = "";
    document.getElementById("input-comment").value = "";

    btn.textContent = "Сохранено ✓";
    setTimeout(() => { btn.textContent = "Сохранить цитату"; }, 1500);
  });

  document.getElementById("btn-sidebar").addEventListener("click", () => {
    browser.sidebarAction.open();
    window.close();
  });
}

init();
