import { useEffect, useState } from "react";

export type AppLanguage = "vi" | "en" | "zh";

const LANG_STORAGE_KEY = "clai-ui-language-v1";
const LANG_EVENT = "clai:language:change";

export const LANGUAGE_OPTIONS: Array<{ code: AppLanguage; short: string; label: string }> = [
  { code: "vi", short: "VI", label: "Tiếng Việt" },
  { code: "en", short: "EN", label: "English" },
  { code: "zh", short: "ZH", label: "中文" },
];

export function getAppLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "vi" || saved === "en" || saved === "zh") return saved;
  } catch {
    // ignore storage errors
  }
  return "vi";
}

export function setAppLanguage(lang: AppLanguage) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<AppLanguage>(LANG_EVENT, { detail: lang }));
}

export function useAppLanguage() {
  const [lang, setLangState] = useState<AppLanguage>(getAppLanguage);

  useEffect(() => {
    const handler = (event: Event) => {
      setLangState((event as CustomEvent<AppLanguage>).detail);
    };
    window.addEventListener(LANG_EVENT, handler);
    return () => window.removeEventListener(LANG_EVENT, handler);
  }, []);

  return {
    lang,
    setLang: setAppLanguage,
  };
}
