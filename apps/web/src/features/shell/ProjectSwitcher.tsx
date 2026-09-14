import { useTranslation } from "react-i18next";

export function ProjectSwitcher() {
  const { t } = useTranslation("common");

  return (
    <button
      type="button"
      disabled
      aria-label={t("projectSwitcherLabel")}
      title={t("comingSoon")}
      className="max-w-40 truncate border border-neutral-200 bg-white px-3 py-1.5 text-left text-label text-neutral-500"
    >
      {t("projectSwitcherUnavailable")}
    </button>
  );
}
