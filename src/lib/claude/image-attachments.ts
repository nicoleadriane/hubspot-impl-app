export const CHAT_IMAGE_MEDIA_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export type ChatImageMediaType = (typeof CHAT_IMAGE_MEDIA_TYPES)[number];

export type ChatImageAttachment = {
  name: string;
  mediaType: ChatImageMediaType;
  data: string;
  sizeBytes: number;
};

export const MAX_CHAT_IMAGES = 3;
export const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;

export function isChatImageMediaType(value: string): value is ChatImageMediaType {
  return (CHAT_IMAGE_MEDIA_TYPES as readonly string[]).includes(value);
}
