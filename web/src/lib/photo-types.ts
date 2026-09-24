// BH-19: the Scan and Recipes picker (components/Upload.tsx).

/** BH-19: the photos the picker takes (each is re-encoded as JPEG before upload). */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_NOTE = "Pick a JPG, PNG or WebP photo.";

export function photoTypeOk(type: string): boolean {
  return PHOTO_TYPES.includes(type);
}
