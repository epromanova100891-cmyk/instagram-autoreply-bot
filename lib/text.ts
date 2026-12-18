import { COMMENT_CHAR_LIMIT, DM_BYTE_LIMIT } from "./types";

export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function clipUtf8(value: string, maxBytes: number): string {
  if (utf8Bytes(value) <= maxBytes) return value;
  let out = "";
  for (const char of value) {
    const next = out + char;
    if (utf8Bytes(next) > maxBytes) break;
    out = next;
  }
  return out;
}

export function composeDm(replyText: string, replyLink: string): string {
  const text = replyText.trim();
  const link = replyLink.trim();
  const combined = link ? (text ? `${text}\n${link}` : link) : text;
  return clipUtf8(combined, DM_BYTE_LIMIT);
}

export function clipComment(value: string): string {
  const text = value.trim();
  if (text.length <= COMMENT_CHAR_LIMIT) return text;
  return text.slice(0, COMMENT_CHAR_LIMIT);
}

export function normalizeKeywords(keywords: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of keywords) {
    const item = raw.trim();
    if (!item) continue;
    const key = item.toLocaleLowerCase("ru-RU");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}
