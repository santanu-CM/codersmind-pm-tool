import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout, FormAlert, PrimaryButton, TextField } from "./AuthLayout";
import { useAuth } from "./AuthContext";
import { apiErrorMessage, fieldMessage } from "./formErrors";
import { loginSchema, type LoginValues } from "./schemas";

export function LoginPage() {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const mutation = useMutation({
    mutationFn: (values: LoginValues) => signIn(values.email, values.password),
    onSuccess: () => navigate("/", { replace: true }),
  });

  return (
    <AuthLayout title={t("loginTitle")}>
      {mutation.isError ? <FormAlert tone="danger">{apiErrorMessage(tc, mutation.error)}</FormAlert> : null}
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        <TextField
          id="email"
          label={t("emailLabel")}
          type="email"
          autoComplete="email"
          error={fieldMessage(t, form.formState.errors.email?.message)}
          {...form.register("email")}
        />
        <TextField
          id="password"
          label={t("passwordLabel")}
          type="password"
          autoComplete="current-password"
          error={fieldMessage(t, form.formState.errors.password?.message)}
          {...form.register("password")}
        />
        <PrimaryButton disabled={mutation.isPending}>{t("loginSubmit")}</PrimaryButton>
      </form>
      <p className="mt-4 text-body">
        <Link to="/forgot-password" className="text-brand-500 hover:text-brand-600">
          {t("forgotPasswordLink")}
        </Link>
      </p>
    </AuthLayout>
  );
}
