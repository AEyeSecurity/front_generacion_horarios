"use client";

import { useI18n } from "@/lib/use-i18n";

export default function CellsLoadError({ message }: { message?: string }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto w-[80%] space-y-4 p-4">
      <h1 className="text-center text-2xl font-bold">{t("cells.title")}</h1>
      <div className="flex min-h-[300px] flex-col items-center justify-center gap-4 rounded-lg border bg-white p-6">
        <p role="alert" className="max-w-lg text-center text-sm text-red-700">
          {message || t("errors.UNEXPECTED_ERROR")}
        </p>
        <button type="button" className="rounded bg-black px-4 py-2 text-sm text-white" onClick={() => window.location.reload()}>
          {t("common.retry")}
        </button>
      </div>
    </div>
  );
}
