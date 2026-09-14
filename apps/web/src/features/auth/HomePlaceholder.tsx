import { useTranslation } from "react-i18next";
import logo from "../../assets/logo.svg";
import { useAuth } from "./AuthContext";

export function HomePlaceholder() {
  const { t } = useTranslation("common");
  const { user, signOut } = useAuth();

  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <img src={logo} alt={t("appName")} className="mb-8 h-10 w-auto" />
      <h1 className="text-heading font-semibold text-neutral-900">{t("appName")}</h1>
      <p className="mt-2 text-body text-neutral-700">{t("signedInAs", { name: user?.name ?? "" })}</p>
      <p className="mt-6 text-body text-neutral-700">{t("homePlaceholder")}</p>
      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-8 border border-neutral-200 px-4 py-2 text-body text-neutral-900 hover:bg-neutral-50"
      >
        {t("signOut")}
      </button>
    </div>
  );
}
