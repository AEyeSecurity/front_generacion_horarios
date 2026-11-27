export const SCHEDULE_END_LABEL_HEIGHT = 8;

/** Fit the daily horizon when readable; long horizons retain vertical scrolling. */
export function getScheduleRowHeight(
  slotMinutes: number,
  slotCount = 0,
  viewportHeight = Number.POSITIVE_INFINITY,
  scrollbarHeight = 0,
): number {
  const minutes = Number.isFinite(slotMinutes) && slotMinutes > 0 ? slotMinutes : 30;
  const preferred = Math.max(16, Math.min(60, minutes));
  if (slotCount <= 0 || !Number.isFinite(viewportHeight)) return preferred;
  const available = Math.max(0, viewportHeight - scrollbarHeight - SCHEDULE_END_LABEL_HEIGHT);
  // CSS lays out in 1/64px increments. Round down so rows never create a
  // fractional overflow scrollbar when the entire horizon fits.
  return Math.max(16, Math.floor(Math.min(preferred, available / slotCount) * 64) / 64);
}

/** Keep time labels readable without changing the underlying scheduling slots. */
export function getScheduleTimeLabelStride(rowHeight: number): number {
  return Math.max(1, Math.ceil(18 / rowHeight));
}

export function getScheduleTimeLabelSlots(slotCount: number, rowHeight: number): number[] {
  const stride = getScheduleTimeLabelStride(rowHeight);
  const slots: number[] = [];
  for (let slot = 0; slot < slotCount; slot += stride) slots.push(slot);
  slots.push(slotCount);
  return slots;
}

export function getScheduleFogHeight(rowHeight: number): number {
  return rowHeight * 0.75;
}
