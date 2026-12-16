const isRussian = (browser.i18n?.getUILanguage() || "ru").startsWith("ru");
const t = (ru, en) => isRussian ? ru : en;
