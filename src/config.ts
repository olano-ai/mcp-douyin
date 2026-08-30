import type { CommentMode, DouyinProviderKind } from "./types.js";

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

export interface Config {
  provider: DouyinProviderKind;
  commentMode: CommentMode;
  clientKey?: string;
  clientSecret?: string;
  accessToken?: string;
  openId?: string;
}

export function loadConfig(): Config {
  const provider = (optional("DOUYIN_PROVIDER") ?? "official") as DouyinProviderKind;
  const commentMode = (optional("DOUYIN_COMMENT_MODE") ?? "enterprise") as CommentMode;

  if (!["official", "browser"].includes(provider)) {
    throw new Error("DOUYIN_PROVIDER must be official or browser");
  }
  if (!["enterprise", "creator"].includes(commentMode)) {
    throw new Error("DOUYIN_COMMENT_MODE must be enterprise or creator");
  }

  return {
    provider,
    commentMode,
    clientKey: optional("DOUYIN_CLIENT_KEY"),
    clientSecret: optional("DOUYIN_CLIENT_SECRET"),
    accessToken: optional("DOUYIN_ACCESS_TOKEN"),
    openId: optional("DOUYIN_OPEN_ID")
  };
}
