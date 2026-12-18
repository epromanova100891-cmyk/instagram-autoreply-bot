import { GUIDE_LINK } from "./seeds";
import { clipComment, clipUtf8, composeDm } from "./text";
import { DM_BYTE_LIMIT, type IncomingEvent, type Rule } from "./types";

export function parseVariants(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function normalizeVariantText(value: string): string {
  return parseVariants(value).join("\n");
}

export function pickVariant(variants: string[], random: () => number = Math.random): string | null {
  if (variants.length === 0) return null;
  const roll = random();
  const unit = Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 0.999999999) : 0;
  return variants[Math.floor(unit * variants.length)] ?? variants[0];
}

export function formatOpeningReply(opening: string, body: string): string {
  const head = opening.trim();
  const rest = body.trim();
  if (!head) return rest;
  if (!rest) return head;
  if (rest === head || rest.startsWith(`${head}\n`)) return rest;
  return `${head}\n\n${rest}`;
}

export function usesOpeningVariants(event: Pick<IncomingEvent, "source" | "kind">): boolean {
  if (event.source === "stories") return true;
  return event.source === "reels" && event.kind !== "comment";
}

function firstVariants(rules: Rule[], predicate: (rule: Rule) => boolean, field: "replyVariants" | "publicCommentReply"): string[] {
  for (const rule of rules) {
    if (!rule.active || !predicate(rule)) continue;
    const variants = parseVariants(rule[field] || "");
    if (variants.length > 0) return variants;
  }
  return [];
}

export function resolveOpeningVariants(event: IncomingEvent, rule: Rule, rules: Rule[]): string[] {
  if (!usesOpeningVariants(event)) return [];
  const own = parseVariants(rule.replyVariants || "");
  if (own.length > 0) return own;
  const sameSource = firstVariants(rules, (item) => item.source === event.source, "replyVariants");
  if (sameSource.length > 0) return sameSource;
  return firstVariants(rules, (item) => item.source === "all", "replyVariants");
}

export function resolvePublicVariants(event: IncomingEvent, rule: Rule, rules: Rule[]): string[] {
  if (event.kind !== "comment") return [];
  const own = parseVariants(rule.publicCommentReply || "");
  if (own.length > 0) return own;
  const reels = firstVariants(rules, (item) => item.source === "reels", "publicCommentReply");
  if (reels.length > 0) return reels;
  return firstVariants(rules, (item) => item.source === "all", "publicCommentReply");
}

export function buildOutgoingReply(
  event: IncomingEvent,
  rule: Rule,
  rules: Rule[],
  random: () => number = Math.random,
): { replyText: string; publicCommentReply: string | null } {
  const body = composeDm(rule.replyText, rule.replyLink);
  let replyText = body;
  const opening = pickVariant(resolveOpeningVariants(event, rule, rules), random);
  if (opening) {
    const withLink = body.includes(GUIDE_LINK) ? body : composeDm(body, GUIDE_LINK);
    replyText = clipUtf8(formatOpeningReply(opening, withLink || body), DM_BYTE_LIMIT);
  }

  let publicCommentReply: string | null = null;
  if (event.kind === "comment") {
    const picked = pickVariant(resolvePublicVariants(event, rule, rules), random);
    publicCommentReply = picked ? clipComment(picked) : null;
  }

  return { replyText, publicCommentReply };
}
