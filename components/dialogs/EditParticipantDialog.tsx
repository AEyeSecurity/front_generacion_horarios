"use client";
import { LocalizedApiError, normalizeApiError } from "@/lib/api-errors";


import * as React from "react";
import { confirmDuplicateParticipant } from "@/lib/participant-duplicates";
import { type Tier } from "@/components/badges/TierBadge";
import { readGridTierEnabled } from "@/lib/grid-tier";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/use-i18n";
import type { Role } from "@/lib/types";
import { fetchGridResource, invalidateGridResource, invalidateGridScreenContext } from "@/lib/screen-context";

type Participant = {
  id: number;
  name: string;
  surname?: string | null;
  tier?: Tier | null;
  min_hours_week_override?: number | null;
  max_hours_week_override?: number | null;
};

function parseNullableNumber(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return "invalid";
  return parsed;
}

export default function EditParticipantDialog({
  gridId,
  role,
  participant,
  open,
  onOpenChange,
  onUpdated,
}: {
  gridId: number;
  role: Role;
  participant: Participant | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onUpdated?: () => void;
}) {
  const { t, locale } = useI18n();
  const isSupervisor = role === "supervisor";
  const [slotMinutes, setSlotMinutes] = React.useState(30);
  const [tierEnabled, setTierEnabled] = React.useState(true);
  const [name, setName] = React.useState("");
  const [surname, setSurname] = React.useState("");
  const [tier, setTier] = React.useState<Tier>("PRIMARY");
  const [minHours, setMinHours] = React.useState("");
  const [maxHours, setMaxHours] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !participant) return;
    setErr(null);
    setName(participant.name ?? "");
    setSurname(participant.surname ?? "");
    setTier(participant.tier === "SECONDARY" || participant.tier === "TERTIARY" ? participant.tier : "PRIMARY");
    setMinHours(
      typeof participant.min_hours_week_override === "number" && Number.isFinite(participant.min_hours_week_override)
        ? String(participant.min_hours_week_override)
        : "",
    );
    setMaxHours(
      typeof participant.max_hours_week_override === "number" && Number.isFinite(participant.max_hours_week_override)
        ? String(participant.max_hours_week_override)
        : "",
    );
  }, [open, participant]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    (async () => {
      try {
        const data = await fetchGridResource<Record<string, unknown>>(gridId, "grid", {
          fallback: async () => {
            const res = await fetch(`/api/grids/${gridId}`, { cache: "no-store" });
            return res.ok ? res.json().catch(() => ({})) : {};
          },
        });
        if (!active) return;
        setTierEnabled(readGridTierEnabled(data, true));
        setSlotMinutes(Number(data.cell_size_min) || 30);
      } catch {
        if (active) setTierEnabled(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [gridId, open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!participant) return;
    if (!name.trim()) {
      setErr(t("add_participant.name_required_error"));
      return;
    }

    const minParsed = parseNullableNumber(minHours);
    const maxParsed = parseNullableNumber(maxHours);
    if (minParsed === "invalid" || maxParsed === "invalid") {
      setErr(t("add_participant.invalid_hours_override"));
      return;
    }
    if (minParsed != null && maxParsed != null && minParsed > maxParsed) {
      setErr(t("add_participant.min_cannot_exceed_max"));
      return;
    }

    if ([minParsed, maxParsed].some((v) => typeof v === "number" && Math.abs(v * 60 / slotMinutes - Math.round(v * 60 / slotMinutes)) > 1e-7)) {
      setErr(t("grid_settings.hours_slot_alignment", { minutes: slotMinutes }));
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      if (!(await confirmDuplicateParticipant(gridId, name, surname, participant.id, locale))) return;
      const payload: Record<string, unknown> = {
        name: name.trim(),
        surname: surname.trim(),
        min_hours_week_override: minParsed,
        max_hours_week_override: maxParsed,
      };
      if (tierEnabled && isSupervisor) {
        payload.tier = tier;
      }

      const res = await fetch(`/api/participants/${encodeURIComponent(String(participant.id))}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        let parsed: unknown = txt;
        try {
          parsed = JSON.parse(txt);
        } catch {}
        throw new LocalizedApiError(normalizeApiError(parsed));
      }

      invalidateGridResource(gridId, "participants");
      invalidateGridScreenContext(gridId, "draft");
      onUpdated?.();
      onOpenChange(false);
    } catch (error: unknown) {
      setErr(normalizeApiError(error, t("edit_participant.failed_update")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[720px] p-0">
          <div className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">
          <DialogHeader className="shrink-0 border-b px-6 py-4 pr-12">
            <DialogTitle>{t("edit_participant.title")}</DialogTitle>
          </DialogHeader>

          <form onSubmit={submit} className="contents">
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className={`grid grid-cols-1 gap-3 ${tierEnabled && isSupervisor ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_112px]" : "sm:grid-cols-2"}`}>
              <div>
                <label className="block text-sm mb-1">{t("add_participant.first_name_required")}</label>
                <input
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-sm mb-1">{t("add_participant.last_name")}</label>
                <input
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={surname}
                  onChange={(e) => setSurname(e.target.value)}
                />
              </div>

              {tierEnabled && isSupervisor ? (
                <div>
                  <label className="block text-sm mb-1">{t("add_participant.tier_required")}</label>
                  <select
                    className="h-[42px] w-full rounded border bg-white px-2 py-2 text-sm"
                    value={tier}
                    onChange={(event) => setTier(event.target.value as Tier)}
                    aria-label={t("add_participant.select_tier")}
                  >
                    <option value="PRIMARY">{t("tier.primary")}</option>
                    <option value="SECONDARY">{t("tier.secondary")}</option>
                    <option value="TERTIARY">{t("tier.tertiary")}</option>
                  </select>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-sm mb-1">{t("add_participant.min_hours_override")}</label>
                <input
                  type="number"
                  min={0}
                  step={slotMinutes / 60}
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={minHours}
                  onChange={(e) => setMinHours(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm mb-1">{t("add_participant.max_hours_override")}</label>
                <input
                  type="number"
                  min={0}
                  step={slotMinutes / 60}
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={maxHours}
                  onChange={(e) => setMaxHours(e.target.value)}
                />
              </div>
            </div>

            {err && <div className="text-sm text-red-600 whitespace-pre-wrap">{err}</div>}
            </div>

            <DialogFooter className="shrink-0 items-center justify-between gap-3 border-t px-6 py-4 sm:justify-between">
              <DialogClose asChild>
                <button type="button" className="px-3 py-2 rounded border text-sm hover:bg-gray-50">
                  {t("common.cancel")}
                </button>
              </DialogClose>
              <button
                type="submit"
                className="px-3 py-2 rounded bg-black text-white text-sm disabled:opacity-50"
                disabled={saving}
              >
                {saving ? t("common.saving") : t("common.save")}
              </button>
            </DialogFooter>
          </form>
          </div>
        </DialogContent>
    </Dialog>
  );
}
