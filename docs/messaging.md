# Direct messages

Douyin messaging permissions have changed over time and differ by application/account type. The MCP therefore treats messaging as a provider capability rather than assuming every OAuth token can access a DM inbox.

## Official path

Use Douyin's currently approved enterprise/linked Mini Program messaging
capability for the connected application and account. Receive message events
through Douyin webhooks, normalize them into your backend, and call the exact
approved send/reply API from your server.

The current public documentation lists `im.direct_message` for message events
and sending, but eligibility is narrow. The documented Mini Program path says
new applications may be unable to open the capability without Douyin operations
approval, the operating account must be an eligible enterprise/brand/employee
account linked to the Mini Program, and replies are constrained by webhook
identifiers, time windows and send limits. Confirm the exact product available
to the application in the Douyin console before enabling it.

This is not a historical inbox API. In official mode today:

- `douyin_get_events` returns customer-isolated IM webhooks received after the
  integration was configured;
- `douyin_list_conversations` and `douyin_get_messages` report that a general
  inbox is unavailable;
- `douyin_reply_message` remains unavailable until the exact approved send API
  and its webhook identifiers are represented in the provider interface.

Do not market official mode as full DM management unless Douyin has approved
that product for the Olano application and the implementation has been updated
for its exact constraints.

## Browser fallback

Hybrid/browser mode can use a connected `douyin-cli` bridge for:

- recent DMs;
- conversation grouping;
- DM replies.

In browser mode the MCP's `conversation_id` is the participant `sec_user_id`, because the underlying CLI sends DMs using that identifier.

Browser automation is not presented as an official API integration.
