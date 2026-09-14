import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import auth from "./locales/en/auth.json";
import common from "./locales/en/common.json";

void i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  ns: ["common", "auth"],
  defaultNS: "common",
  interpolation: { escapeValue: false },
  resources: {
    en: { common, auth },
  },
});

export default i18n;
