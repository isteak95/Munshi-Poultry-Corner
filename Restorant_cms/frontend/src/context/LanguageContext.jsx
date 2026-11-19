import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { translations, phraseMap } from "../locales/translations.js";

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    return localStorage.getItem("erp_lang") || "bn";
  });

  const setLang = useCallback((newLang) => {
    const valid = newLang === "en" ? "en" : "bn";
    setLangState(valid);
    localStorage.setItem("erp_lang", valid);
    // Update html lang attribute for accessibility and printing
    document.documentElement.lang = valid;
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "bn" ? "en" : "bn");
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  /**
   * Universal translation helper
   * Handles dot paths (e.g. "nav.dashboard"), phrase dictionary matches,
   * and clean mixed string normalization.
   */
  const t = useCallback(
    (keyOrText, fallback) => {
      if (keyOrText === null || keyOrText === undefined) return "";
      if (typeof keyOrText !== "string") return keyOrText;

      const trimmed = keyOrText.trim();
      if (!trimmed) return "";

      // 1. Direct Dot Path lookup (e.g. "nav.sales", "common.save")
      if (trimmed.includes(".")) {
        const parts = trimmed.split(".");
        let current = translations[lang];
        let found = true;
        for (const p of parts) {
          if (current && current[p] !== undefined) {
            current = current[p];
          } else {
            found = false;
            break;
          }
        }
        if (found && typeof current === "string") {
          return current;
        }
      }

      // 2. Exact match in phraseMap
      if (phraseMap[trimmed] && phraseMap[trimmed][lang]) {
        return phraseMap[trimmed][lang];
      }

      // Case-insensitive lookup in phraseMap
      const lower = trimmed.toLowerCase();
      for (const [phraseKey, mapping] of Object.entries(phraseMap)) {
        if (phraseKey.toLowerCase() === lower) {
          return mapping[lang];
        }
      }

      // 3. Check common or nav in translations
      if (translations[lang].common?.[trimmed] !== undefined) {
        return translations[lang].common[trimmed];
      }
      if (translations[lang].nav?.[trimmed] !== undefined) {
        return translations[lang].nav[trimmed];
      }

      // 4. Smart cleaner for mixed strings with parentheses, e.g. "Mobile (মোবাইল)" or "এডিট (Edit)"
      // If it contains both Bengali characters and Latin characters:
      const hasBengali = /[\u0980-\u09FF]/.test(trimmed);
      const hasLatin = /[a-zA-Z]/.test(trimmed);

      if (hasBengali && hasLatin) {
        // Match pattern: "English (বাংলা)" or "বাংলা (English)"
        const parenMatch = trimmed.match(/^([^()]+)\s*\(([^()]+)\)$/);
        if (parenMatch) {
          const part1 = parenMatch[1].trim();
          const part2 = parenMatch[2].trim();
          const part1IsBn = /[\u0980-\u09FF]/.test(part1);
          const part2IsBn = /[\u0980-\u09FF]/.test(part2);

          if (lang === "bn") {
            if (part1IsBn && !part2IsBn) return part1;
            if (part2IsBn && !part1IsBn) return part2;
          } else {
            if (!part1IsBn && part2IsBn) return part1;
            if (!part2IsBn && part1IsBn) return part2;
          }
        }
      }

      // 5. Fallback or return original string
      return fallback !== undefined ? fallback : trimmed;
    },
    [lang]
  );

  const value = {
    lang,
    setLang,
    toggleLang,
    t,
    isBn: lang === "bn",
    isEn: lang === "en",
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    // Graceful fallback if called outside provider
    return {
      lang: "bn",
      setLang: () => {},
      toggleLang: () => {},
      t: (s, fb) => fb || s,
      isBn: true,
      isEn: false,
    };
  }
  return context;
}

