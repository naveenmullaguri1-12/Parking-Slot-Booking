export const HOURLY_RATE: Record<string, number> = { car: 40, bike: 20 };

/** Fee: hourly rate by vehicle type, billed per started hour, minimum 1 hour. */
export function calculateFee(vehicleType: string, checkIn: Date, checkOut: Date): number {
  const rate = HOURLY_RATE[vehicleType] ?? 40;
  const ms = Math.max(0, checkOut.getTime() - checkIn.getTime());
  const hours = Math.max(1, Math.ceil(ms / 3_600_000));
  return hours * rate;
}

export function formatDuration(from: Date, to: Date): string {
  const mins = Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
}
