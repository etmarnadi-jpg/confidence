// Units (FULL-BUILD-SPEC §1.15). The backend stores kg (and cm) only.
// profile.units decides the display: metric → KG, imperial → LB.
// Inputs take the user's unit and are converted to kg before sending.
// Displayed weights round to 0.1 KG or 0.5 LB; volumes to whole numbers.
// Height is always cm on the wire.

export type Units = "metric" | "imperial";

/** 1 lb in kg, exactly. */
export const LB_KG = 0.45359237;

/** Before an account exists (the quiz): imperial for en-US, else metric. */
export function defaultUnits(language: string | undefined): Units {
  return (language ?? "").toLowerCase() === "en-us" ? "imperial" : "metric";
}

/** "KG" or "LB", for labels and table headers. */
export function unitLabel(u: Units): "KG" | "LB" {
  return u === "imperial" ? "LB" : "KG";
}

/** A weight in kg, in the user's unit, rounded for display (0.1 kg or 0.5 lb). */
export function weightOut(kg: number, u: Units): number {
  if (u === "imperial") return Math.round((kg / LB_KG) * 2) / 2;
  return Math.round(kg * 10) / 10;
}

/** The number a user typed in their unit, in kg for the API (3 decimals). */
export function weightIn(value: number, u: Units): number {
  const kg = u === "imperial" ? value * LB_KG : value;
  return Math.round(kg * 1000) / 1000;
}

/** A volume (kg lifted in total), in the user's unit, whole number. */
export function volumeOut(kg: number, u: Units): number {
  return Math.round(u === "imperial" ? kg / LB_KG : kg);
}

/** Display text: "78.2", "172.5", "1,240"; null → "—". */
export function formatWeight(kg: number | null | undefined, u: Units): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return "—";
  const v = weightOut(kg, u);
  return v.toLocaleString("en-US", { minimumFractionDigits: u === "metric" && v % 1 !== 0 ? 1 : 0, maximumFractionDigits: 1 });
}

export function formatVolume(kg: number | null | undefined, u: Units): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return "—";
  return volumeOut(kg, u).toLocaleString("en-US");
}
