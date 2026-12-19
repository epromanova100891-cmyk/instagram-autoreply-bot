export type SourceFilter = "all" | "direct" | "reels" | "stories";
export type EventSource = "direct" | "reels" | "stories";
export type TriggerType = "keywords" | "fallback";
export type MatchMode = "contains" | "exact";
export type EventKind =
  | "text"
  | "reaction"
  | "postback"
  | "attachment"
  | "comment"
  | "story_reply"
  | "story_reaction"
  | "story_mention"
  | "reel_share";
export type LogStatus = "sent" | "test" | "error" | "no_match" | "skipped";

export type Rule = {
  id: string;
  name: string;
  active: boolean;
  priority: number;
  source: SourceFilter;
  triggerType: TriggerType;
  matchMode: MatchMode;
  keywords: string[];
  typoTolerant: boolean;
  replyText: string;
  replyLink: string;
  replyVariants: string;
  publicCommentReply: string;
  cooldownHours: number;
  createdAt: string;
  updatedAt: string;
};

export type RuleInput = {
  name: string;
  active?: boolean;
  source: SourceFilter;
  triggerType: TriggerType;
  matchMode: MatchMode;
  keywords: string[];
  typoTolerant?: boolean;
  replyText: string;
  replyLink?: string;
  replyVariants?: string;
  publicCommentReply?: string;
  cooldownHours: number;
};

export type IncomingEvent = {
  eventId: string;
  source: EventSource;
  kind: EventKind;
  senderId: string;
  senderName: string;
  text: string;
  commentId?: string;
  mediaId?: string;
  mediaProductType?: string;
  rawSummary: string;
};

export type LogEntry = {
  id: string;
  createdAt: string;
  source: EventSource;
  kind: EventKind;
  status: LogStatus;
  senderId: string;
  senderName: string;
  incomingText: string;
  matchedRuleId: string | null;
  matchedRuleName: string | null;
  replyText: string | null;
  publicCommentReply: string | null;
  detail: string | null;
  simulated: boolean;
};

export type ProcessResult = {
  status: LogStatus;
  matchedRule: Rule | null;
  replyText: string | null;
  publicCommentReply: string | null;
  detail: string | null;
  log: LogEntry;
};

export const DM_BYTE_LIMIT = 1000;
export const COMMENT_CHAR_LIMIT = 2200;

export type ClientPlan = "self" | "turnkey" | "yearly";

export type ClientRecord = {
  id: string;
  name: string;
  slug: string;
  passwordHash: string;
  instagramAccessToken: string;
  webhookVerifyToken: string;
  botEnabled: boolean;
  plan: ClientPlan;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClientPublic = Omit<ClientRecord, "passwordHash" | "instagramAccessToken"> & {
  instagramTokenConfigured: boolean;
  rulesCount: number;
};
