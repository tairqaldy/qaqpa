// Text a person typed, made safe to show inside a bot message.

/** List bullets such text must not carry: with newlines they could pass for the Price or Deadline lines (BOT-7). */
const BULLETS = /[\u2022\u25CF\u25AA\u25E6\u2023\u2219\u25A0\u25A1\u25B8\u25BA\u2043]/g;
/** On one line, without list bullets. */
export const oneLine = (s: string): string => s.replace(BULLETS, " ").replace(/[\s\u2028\u2029\u0085]+/g, " ").trim();
