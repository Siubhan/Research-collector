const labels = {
  "Экспорт": "Export",
  "Данные": "Data",
  "Настройки": "Settings",
  "Выбрать работу": "Choose a project",
  "Найти работу…": "Find a project…",
  "Найти работу": "Find a project",
  "Создать работу": "Create project",
  "＋ Новая": "＋ New",
  "Цитаты": "Quotes",
  "Все работы": "All projects",
  "Выбрать": "Select",
  "Все": "All",
  "Перенести…": "Move…",
  "Поиск по цитатам…": "Search quotes…",
  "Поиск по тексту, заметкам и источникам": "Search text, notes and sources",
  "Только избранные": "Favorites only",
  "Сортировка цитат": "Sort quotes",
  "Новые": "Newest",
  "Старые": "Oldest",
  "Источник": "Source",
  "Цвет": "Color",
  "Сбросить фильтры": "Reset filters",
  "Цитата": "Quote",
  "Редактировать": "Edit",
  "Копировать с источником": "Copy with source",
  "Копировать ссылку по ГОСТ": "Copy GOST reference",
  "Заголовок": "Title",
  "(необязательно)": "(optional)",
  "Например: Ключевой аргумент…": "For example, key argument…",
  "Текст": "Text",
  "Без цвета": "No color",
  "Комментарий": "Comment",
  "Добавьте заметку к цитате…": "Add a note…",
  "Теги через запятую": "Comma-separated tags",
  "Теория, глава 2": "Theory, chapter 2",
  "Сохранить": "Save",
  "Удалить": "Delete",
  "Перенести в…": "Move to…",
  "Новая работа": "New project",
  "Название": "Name",
  "Диплом — глава 2": "Thesis — chapter 2",
  "Отмена": "Cancel",
  "Объект можно будет восстановить через кнопку «Корзина».": "You can restore this item using the Trash button.",
  "Управление данными": "Manage data",
  "Закрыть": "Close",
  "Статистика работы": "Project statistics",
  "Резервная копия": "Backup",
  "Все работы и цитаты, кроме корзины. Храните файл в надёжном месте.": "Includes all projects and quotes except the trash. Keep this file safe.",
  "Скачать JSON": "Download JSON",
  "Импорт добавит работы из копии или экспорта JSON. Существующие работы сохранятся.": "Import adds projects from a backup or JSON export. Existing projects are preserved.",
  "Импортировать JSON": "Import JSON",
  "Корзина": "Trash",
  "Если исходная работа удалена, цитата вернётся в активную работу.": "If the original project was deleted, the quote will return to the active project.",
  "Отменить": "Undo",
  "Выделите текст на странице и откройте контекстное меню. Выберите сохранение цитаты или сохранение с комментарием.": "Select text on a page and right-click to save a quote with or without a comment.",
  "Нажмите название работы, чтобы переключиться. В разделе «Данные» доступны статистика и резервная копия. Удалённые записи ищите в «Корзине».": "Click the project name to switch projects. Open Data for statistics and backups. Open Trash to restore deleted items.",
  "Начать": "Get started",
  "Сохранить в": "Save to",
  "Вставьте цитату…": "Paste a quote…",
  "Заголовок (необязательно)": "Title (optional)",
  "Комментарий (необязательно)": "Comment (optional)",
  "Сохранить цитату": "Save quote",
  "Открыть боковую панель": "Open sidebar",
  "Записи": "Entries",
  "Раздел": "Section",
  "Например, Глава 1": "For example, Chapter 1",
  "Источники": "Sources",
  "Данные источника": "Source details",
  "Изменения применятся ко всем цитатам этого источника в работе.": "Changes apply to all quotes from this source in this project.",
  "Название источника": "Source title",
  "Автор": "Author",
  "Издательство или сайт": "Publisher or website",
  "Год издания": "Publication year",
  "Список литературы": "References",
  "Копировать список": "Copy references",
  "Шаблон по ГОСТ для электронных источников. Проверьте данные перед сдачей.": "GOST template for electronic sources. Verify details before submission.",
  "Страница": "Page",
  "Поиск по записям…": "Search entries…",
  "+ Заметка": "+ Note",
  "Использовано в работе": "Used in project",
  "Библиотека": "Library",
  "Библиотека во вкладке ↗": "Open library in a tab ↗",
  "Открыть в новой вкладке": "Open in a new tab",
  "Выберите запись": "Select an entry",
  "Откройте запись слева или создайте заметку.": "Open an entry on the left or create a note.",
  "Вид списка": "List view",
  "Подробный": "Detailed",
  "Компактный": "Compact",
  "Размер текста записей": "Entry text size",
  "Мелкий": "Small",
  "Обычный": "Default",
  "Крупный": "Large",
  "Очень крупный": "Extra large",
  "Тема": "Theme",
  "Системная": "System",
  "Светлая": "Light",
  "Тёмная": "Dark",
  "Горячие клавиши": "Keyboard shortcuts",
  "Поиск в библиотеке": "Search in the library",
  "Закрыть окно или завершить выделение": "Close dialog or end selection"
};

// Translate only the initial template, before rendering user content.
if (!isRussian) {
  document.documentElement.lang = "en";
  for (const element of document.body.querySelectorAll("*")) {
    for (const node of element.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const key = node.data.trim();
      if (Object.hasOwn(labels, key)) node.data = node.data.replace(key, labels[key]);
    }
    for (const attr of ["placeholder", "title", "aria-label"]) {
      const key = element.getAttribute(attr);
      if (Object.hasOwn(labels, key)) element.setAttribute(attr, labels[key]);
    }
  }
}

const appearance = { theme: "auto", density: "regular", textSize: "normal" };
function applyPreference(key, value = appearance[key]) {
  document.documentElement.dataset[key] = value;
  const picker = document.getElementById(key);
  if (picker) picker.value = value;
}
for (const key of Object.keys(appearance)) {
  const picker = document.getElementById(key);
  if (picker) picker.onchange = () => browser.storage.local.set({ [key]: picker.value });
}
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const key of Object.keys(appearance)) {
    if (changes[key]) applyPreference(key, changes[key].newValue);
  }
});
browser.storage.local.get([...Object.keys(appearance), "welcomed"]).then(settings => {
  for (const key of Object.keys(appearance)) applyPreference(key, settings[key]);
  const welcome = document.getElementById("welcome");
  if (welcome && !settings.welcomed) {
    welcome.showModal();
    welcome.onclose = () => browser.storage.local.set({ welcomed: true });
  }
});
