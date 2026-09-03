# Direct messages

Douyin messaging permissions have changed over time and differ by application/account type. The MCP therefore treats messaging as a provider capability rather than assuming every OAuth token can access a DM inbox.

## Official path

Use Douyin's currently approved enterprise/Mini Program messaging capability for the connected application and account. Receive message events through Douyin webhooks, normalize them into your backend, and call the approved send/reply API from your server.

The current public Open Platform permission catalog still lists enterprise-account `im` capability, while Mini Program/enterprise-institution account documentation has its own messaging authorization flow. Confirm the exact capability available to the application in the Douyin console before enabling it.

## Browser fallback

Hybrid/browser mode can use a connected `douyin-cli` bridge for:

- recent DMs;
- conversation grouping;
- DM replies.

In browser mode the MCP's `conversation_id` is the participant `sec_user_id`, because the underlying CLI sends DMs using that identifier.

Browser automation is not presented as an official API integration.
