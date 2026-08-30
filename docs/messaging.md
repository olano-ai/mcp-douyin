# Direct messages

Douyin direct-message support is deliberately abstracted behind `DouyinProvider`.

## Preferred production path

Use the official Mini Program IM/private-domain messaging capability when Douyin approves the application. Receive message events through a webhook, persist normalized conversations/messages in your backend, and have the MCP tools read from that database. Sending replies should call the approved Douyin IM API from the backend.

Suggested flow:

```
Douyin -> webhook -> event validation -> tenant/account routing -> message DB
                                                    |            |
                                                    |            -> MCP read tools
                                                    -> reply worker -> Douyin IM API
```

## Browser fallback

`BrowserDouyinProvider` is intentionally a stub. If a browser-session adapter is used, keep it optional and isolated:

- one encrypted session/profile per customer account;
- no cookie/token values returned from MCP tools;
- explicit capability metadata (`official: false`);
- rate limits, write approvals and audit logs;
- selectors/protocol details kept outside MCP tool definitions so the implementation can be replaced later.

Do not represent browser automation as an official Douyin API integration.
