export const WEBSITE_MEDIA_SLOTS = ["image-1", "image-2", "image-3", "image-4", "image-5", "video-1", "video-2"] as const;
export type WebsiteMediaSlot = (typeof WEBSITE_MEDIA_SLOTS)[number];
export type WebsiteMediaUrls = Partial<Record<WebsiteMediaSlot, string>>;

export const WEBSITE_MEDIA_GROUPS = [
  { kind: "image", bucket: "website-media", label: "Images", maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp"] },
  { kind: "video", bucket: "website-videos", label: "Videos", maxBytes: 25 * 1024 * 1024, mime: ["video/mp4", "video/webm"] },
] as const;

export function websiteMediaGroup(slot: WebsiteMediaSlot) {
  return WEBSITE_MEDIA_GROUPS[slot.startsWith("video") ? 1 : 0];
}
