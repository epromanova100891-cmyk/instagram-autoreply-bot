import type { RuleInput } from "./types";

export const GUIDE_LINK = "https://t.me/Phuketpodcluch_bot";

export const GUIDE_REPLY = [
  "Привет! Спасибо, что написали 🌴",
  "",
  "Собрала весь свой опыт жизни и зимовки на Пхукете в одном месте — в гайде «Пхукет под ключ»: проверенные контакты собственников жилья, лайфхаки по безопасности, медицине и отдыху с детьми.",
  "",
  "Переходите в бот, там сразу всё откроется:",
  GUIDE_LINK,
].join("\n");

export const REPLY_VARIANTS = [
  "Загляни в Директ, информацию скинула 💌",
  "Информация в директе 🌴",
  "Отправила в Direct ✨",
  "Ловите в директе 😉",
];

export const REPLY_VARIANTS_TEXT = REPLY_VARIANTS.join("\n");

export const PHUKET_KEYWORDS = ["пхукет", "отдых", "зимовка", "гайд", "хочу"];

export const REELS_COMMENT_KEYWORDS = ["хочу", "ссылка", "пхукет", "отдых", "зимовка", "гайд"];

export type SeedRule = RuleInput & { id: string; priority: number };

export const SEEDED_RULES: SeedRule[] = [
  {
    id: "seed-phuket-guide",
    priority: 1,
    name: "Пример: гайд по Пхукету",
    active: true,
    source: "all",
    triggerType: "keywords",
    matchMode: "contains",
    keywords: PHUKET_KEYWORDS,
    typoTolerant: true,
    replyText: GUIDE_REPLY,
    replyLink: "",
    replyVariants: REPLY_VARIANTS_TEXT,
    publicCommentReply: REPLY_VARIANTS_TEXT,
    cooldownHours: 12,
  },
  {
    id: "seed-stories-warm",
    priority: 2,
    name: "Пример: Stories — фраза и гайд",
    active: true,
    source: "stories",
    triggerType: "fallback",
    matchMode: "contains",
    keywords: [],
    typoTolerant: true,
    replyText: GUIDE_REPLY,
    replyLink: "",
    replyVariants: REPLY_VARIANTS_TEXT,
    publicCommentReply: "",
    cooldownHours: 24,
  },
  {
    id: "seed-reels-want",
    priority: 3,
    name: "Пример: комментарий к Reels «хочу» / «ссылка»",
    active: true,
    source: "reels",
    triggerType: "keywords",
    matchMode: "contains",
    keywords: REELS_COMMENT_KEYWORDS,
    typoTolerant: true,
    replyText: GUIDE_REPLY,
    replyLink: "",
    replyVariants: REPLY_VARIANTS_TEXT,
    publicCommentReply: REPLY_VARIANTS_TEXT,
    cooldownHours: 6,
  },
  {
    id: "seed-reels-fallback",
    priority: 4,
    name: "По умолчанию: комментарии и сообщения Reels",
    active: true,
    source: "reels",
    triggerType: "fallback",
    matchMode: "contains",
    keywords: [],
    typoTolerant: true,
    replyText: GUIDE_REPLY,
    replyLink: "",
    replyVariants: REPLY_VARIANTS_TEXT,
    publicCommentReply: REPLY_VARIANTS_TEXT,
    cooldownHours: 12,
  },
  {
    id: "seed-direct-fallback",
    priority: 5,
    name: "По умолчанию: любое сообщение в Direct",
    active: true,
    source: "direct",
    triggerType: "fallback",
    matchMode: "contains",
    keywords: [],
    typoTolerant: true,
    replyText: GUIDE_REPLY,
    replyLink: "",
    replyVariants: "",
    publicCommentReply: "",
    cooldownHours: 12,
  },
];
