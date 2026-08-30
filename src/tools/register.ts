import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { DouyinProvider } from "../types.js";

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function registerTools(server: McpServer, provider: DouyinProvider): void {
  server.tool("douyin_account_status", "Show configured Douyin provider and capabilities.", {}, async () => result(await provider.accountStatus()));

  server.tool("douyin_list_videos", "List videos belonging to the authorized Douyin account.", {
    cursor: z.number().int().nonnegative().optional(), count: z.number().int().min(1).max(50).optional()
  }, async ({ cursor, count }) => result(await provider.listVideos(cursor, count)));

  server.tool("douyin_list_comments", "List comments on a video owned by the authorized account.", {
    item_id: z.string().min(1), cursor: z.number().int().nonnegative().optional(), count: z.number().int().min(1).max(50).optional()
  }, async ({ item_id, cursor, count }) => result(await provider.listComments({ itemId: item_id, cursor, count })));

  server.tool("douyin_list_comment_replies", "List replies under a Douyin video comment.", {
    item_id: z.string().min(1), comment_id: z.string().min(1), cursor: z.number().int().nonnegative().optional(), count: z.number().int().min(1).max(50).optional()
  }, async ({ item_id, comment_id, cursor, count }) => result(await provider.listCommentReplies({ itemId: item_id, commentId: comment_id, cursor, count })));

  server.tool("douyin_reply_comment", "Reply to a comment on a video owned by the authorized account.", {
    item_id: z.string().min(1), comment_id: z.string().min(1), content: z.string().min(1).max(500)
  }, async ({ item_id, comment_id, content }) => result(await provider.replyComment({ itemId: item_id, commentId: comment_id, content })));

  server.tool("douyin_list_conversations", "List Douyin direct-message conversations when the configured provider supports DMs.", {
    cursor: z.string().optional(), count: z.number().int().min(1).max(50).optional()
  }, async ({ cursor, count }) => result(await provider.listConversations({ cursor, count })));

  server.tool("douyin_list_messages", "List messages in a Douyin conversation when the configured provider supports DMs.", {
    conversation_id: z.string().min(1), cursor: z.string().optional(), count: z.number().int().min(1).max(50).optional()
  }, async ({ conversation_id, cursor, count }) => result(await provider.listMessages({ conversationId: conversation_id, cursor, count })));

  server.tool("douyin_send_message", "Send a Douyin direct message when the configured provider supports DMs.", {
    conversation_id: z.string().min(1), text: z.string().min(1).max(1000)
  }, async ({ conversation_id, text }) => result(await provider.sendMessage({ conversationId: conversation_id, text })));
}
