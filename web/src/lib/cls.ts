/** Joins class names, skipping empty ones: cls("btn", on && "on") → "btn on". */
export function cls(...parts: Array<string | false | null | undefined | 0>): string {
  return parts.filter(Boolean).join(" ");
}
