/** Interface texts. The text inside the picture is the visitor's own and is not translated. */
export const TEXTS = {
  de: {
    title: "Meme-Generator",
    intro: "Trag Deine Zahlen ein und teil das Bild. Alles bleibt auf Deinem Gerät.",
    language: "Sprache",
    text: "Dein Text",
    fieldTitle: "Überschrift",
    fieldLabel: "Balken {n}",
    fieldValue: "Wert {n}",
    valueHint: "Werte von 0 bis 100.",
    fieldSource: "Quellenzeile",
    reset: "Zurücksetzen",
    size: "Größe",
    feed: "Feed 4:5",
    story: "Story 9:16",
    preview: "Vorschau",
    previewLabel: "Vorschau Deines Bildes: {text}",
    share: "Teilen",
    download: "PNG laden",
    copy: "Kopieren",
    copied: "Kopiert.",
    failed: "Das hat nicht geklappt. Lade das PNG stattdessen.",
    cta: "Slot frei? Schreib ihn aus.",
    legal: "Rechtliches",
    imprint: "Impressum",
    privacy: "Datenschutz",
    hosting: "Diese Seite liegt bei GitHub. Beim Aufruf erfährt GitHub Deine IP-Adresse.",
  },
  en: {
    title: "Meme generator",
    intro: "Enter your numbers and share the picture. Everything stays on your device.",
    language: "Language",
    text: "Your text",
    fieldTitle: "Heading",
    fieldLabel: "Bar {n}",
    fieldValue: "Value {n}",
    valueHint: "Values from 0 to 100.",
    fieldSource: "Source line",
    reset: "Reset",
    size: "Size",
    feed: "Feed 4:5",
    story: "Story 9:16",
    preview: "Preview",
    previewLabel: "Preview of your picture: {text}",
    share: "Share",
    download: "Download PNG",
    copy: "Copy",
    copied: "Copied.",
    failed: "That didn't work. Download the PNG instead.",
    cta: "Slot open? Post it.",
    legal: "Legal",
    imprint: "Imprint",
    privacy: "Privacy",
    hosting: "This page is hosted by GitHub. When you open it, GitHub learns your IP address.",
  },
};

/** The first of the browser's languages that the page speaks; English for everyone else. */
export function pickLanguage(preferred = []) {
  for (const tag of preferred) {
    const language = String(tag).toLowerCase().split("-")[0];
    if (language in TEXTS) return language;
  }
  return "en";
}

export const translate = (language, key, values = {}) =>
  TEXTS[language][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
