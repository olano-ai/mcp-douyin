# Douyin Open Platform setup

In multi-user mode this server uses one Douyin developer application that you,
the operator, own. Account owners grant that application access to their own
account. They do not provide a developer Client Secret or their Douyin password.

Douyin changes application menus and capability eligibility. The console for
the application is the final source of truth.

## 1. Register and verify the developer

1. Sign in to the Douyin Open Platform.
2. Complete the required developer or company verification. A commercial SaaS
   that operates customer accounts should use the appropriate company entity.
3. Create a **website application** for a web-hosted OAuth flow. Do not
   create a Mini Program merely to bypass website-application capability rules;
   the application type determines which APIs and account types are eligible.
4. Complete the application's name, description, privacy policy, terms, support
   details and official website information.

## 2. Configure production URLs

In the application's development/authorization settings, register exactly:

```text
Authorization callback:
https://douyin-mcp.example.com/oauth/douyin/callback

Webhook callback, when using events or approved messaging:
https://douyin-mcp.example.com/webhooks/douyin
```

Replace the hostname with the production MCP service hostname. Douyin requires
an HTTPS authorization callback and rejects a callback that does not match the
configured URL. The MCP callback does not accept custom query parameters; it
uses a cryptographically random OAuth `state` value instead.

The server verifies `X-Douyin-Signature` against the raw body using the
application Client Secret before it accepts an event or answers Douyin's
webhook address check. Without a verification secret the webhook endpoint is
switched off.

## 3. Copy application credentials

From the application's overview/basic information page, copy:

```text
Client Key    -> DOUYIN_CLIENT_KEY
Client Secret -> DOUYIN_CLIENT_SECRET
```

The Client Secret belongs only in the service-side secret manager. It is shared
by the whole service, while `open_id`, access tokens and refresh tokens are
different for every connected customer.

## 4. Apply for capabilities

Open **Capability Management** for the application and apply only for
capabilities a feature of yours requires. Put only approved scope strings in
`DOUYIN_OAUTH_SCOPES`.

| Feature                          | Typical scope/capability                                                                             | Important restriction                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Identify connected account       | `user_info`                                                                                          | Read-only public profile information                                                             |
| List/read the account's videos   | `video.list` / current video-data capability shown in the console                                    | Only the authorized account; some business-data grants must be completed on PC                   |
| Read/reply to comments           | `item.comment`, `ma.item.comment`, or enterprise `video.comment`, depending application/account path | Only comments on the authorized user's own eligible videos                                       |
| Upload and publish video         | `video.create.bind`                                                                                  | Separate approval; content is still reviewed by Douyin                                           |
| Video/account analytics          | `data.external.item`, `data.external.user`                                                           | Delayed/limited datasets and separate approval                                                   |
| Receive/reply to DMs             | `im.direct_message` and the exact messaging product shown in the console                             | Gated; generally enterprise/linked Mini Program paths, event-driven, and not a general inbox API |
| Keep refresh tokens alive longer | `renew_refresh_token`                                                                                | At most five documented renewals before reauthorization                                          |

Do not assume a scope name from this table is available to every application
type. Douyin has separate website/mobile, Mini Program, enterprise-account and
service-provider product paths whose endpoints and scopes are not
interchangeable.

Douyin's authorization rules require contextual, minimal consent. Do not bundle
unrelated permissions into the initial login. If the console or authorization
UI limits how many scopes can be requested at once, request additional approved
capabilities only when the customer activates the corresponding feature.

## 5. Understand unsupported expectations

- **Historical DM inbox:** the public official path is webhook/event-driven and
  does not expose a general historical conversation list for every OAuth app.
  The MCP can read events received after setup; full inbox tools remain
  unavailable in `official` mode unless Douyin grants a suitable product.
- **DM replies:** approved messaging products impose account eligibility,
  identifiers from webhooks, response windows and send limits. They are not a
  generic “send any DM” permission.
- **Update profile:** the public account API documents reading nickname/avatar,
  not changing an account's nickname, avatar or biography. This repository does
  not expose a profile-update tool in official mode.
- **Any Douyin user:** OAuth can be offered broadly, but a capability works only
  for an eligible account that grants an approved scope. Enterprise-only tools
  will not become available merely because a consumer account completed login.

Browser automation is not a substitute for a rejected or unavailable official
capability. It is disabled in shared multi-user mode.

## 6. Configure webhooks

For approved event scopes, subscribe in the Douyin console to the required
events, such as authorization changes, comment events or `im_receive_msg`.
Configure the webhook URL from step 2. The server:

1. answers Douyin's `verify_webhook` challenge;
2. validates the official signature;
3. routes the event by the authorized account's `open_id` into that customer's
   isolated event file;
4. clears the customer grant on authorization-withdrawal events.

The current file event store is plaintext after receipt. Use encrypted storage,
a retention limit and a deletion policy before processing comments or DMs in
production.

## 7. Submit for production

A test application is not sufficient for commercial use. Complete Douyin's
application-information review, capability reviews and production/onlining
process. Website applications may need an ICP-filed website whose entity
matches the developer entity. Test all permissions with approved test accounts,
then verify the production Client Key/Secret and callback configuration after
the application is made live.

## Official Douyin MCP service versus this server

Douyin separately offers an official MCP Service Marketplace and an SSE endpoint
at `https://open.douyin.com/sse`. Its tool groups expose only the services that
Douyin lists and approves for the application. They do not automatically grant
post, comment, DM or profile-management APIs.

`@olano/mcp-douyin` is Olano's MCP facade over approved Douyin OpenAPI
capabilities. It can coexist with Douyin's MCP endpoint, but the two are not the
same server and an access token does not expand either one's approved tool set.
