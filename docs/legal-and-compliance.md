# Legal and compliance notes

This page records the legal review carried out before this repository was made
public, and the obligations that fall on anyone who **deploys** the server.

Nothing here is legal advice. It is engineering documentation of known risk
areas. Deployments that touch Chinese personal data, or that operate accounts on
behalf of customers, should be reviewed by qualified counsel.

## 1. Publishing the source code

Releasing this source under the MIT License is not, in itself, a problem:

- The repository contains no Douyin/ByteDance source code, SDK, API client
  library, proprietary schema, or copied documentation. It calls a documented
  public HTTP API over `fetch` with endpoint paths and parameter names, which
  are facts about an interface rather than protected expression.
- No credentials, tokens, cookies, customer data or captured API responses are
  committed. `.env.example` contains empty placeholders only.
- Every dependency is permissively licensed (MIT / ISC / BSD-2 / BSD-3;
  TypeScript is Apache-2.0 and is build-time only). Nothing copyleft is present,
  so distributing under MIT creates no license conflict. See [NOTICE](../NOTICE).
- The optional browser adapter is **not** bundled. It shells out to a separate
  MIT-licensed tool that the operator installs themselves, so no third-party
  code is redistributed here.

The residual publishing risks are the **name** (section 2) and the fact that
publishing makes the browser adapter's capabilities easy for others to run
(section 3).

## 2. Trademarks and naming

"Douyin" is ByteDance's trademark. This project uses it descriptively — in the
repository name, the npm package name `@olano/mcp-douyin`, and the `douyin_*`
tool names — to say what the software connects to. That is ordinarily defensible
as nominative use, and it is the same convention used across the MCP ecosystem.

To keep it defensible, the project must not:

- use ByteDance or Douyin logos, wordmark styling, brand colours or icons;
- present itself as official, certified, or partnered;
- register domains or accounts that imply endorsement.

[NOTICE](../NOTICE) and the README carry an explicit non-affiliation statement.
Note separately that the Douyin Open Platform developer agreement may impose its
own naming rules on registered applications; those are a condition of the
developer account, not of this source release.

## 3. Platform terms of service

This is the most significant risk area, and it differs sharply between the two
providers.

### Official provider (`DOUYIN_PROVIDER=official`)

Uses the Douyin Open Platform with an OAuth grant from the account owner. This
is the sanctioned path. Operators are bound by the Douyin developer agreement,
which typically constrains what may be done with returned data, how long it may
be retained, and requires deletion on the user's withdrawal of authorization.
Follow it; the API's permission model is not a substitute for reading it.

### Browser provider (`DOUYIN_PROVIDER=browser`, and `hybrid` fallback)

The browser adapter drives an **authenticated Douyin web session** through a
Bridge Server plus a Tampermonkey userscript, and reads and writes comments and
direct messages through the ordinary web interface rather than a public API.

Understand clearly what that means:

- Consumer platform terms, Douyin's included, generally prohibit automated or
  scripted access to the service, bulk collection of content, and use of the
  interface by anything other than a human through an approved client. Running
  this adapter is very likely a breach of those terms, regardless of the fact
  that the session belongs to the account owner.
- The upstream tool advertises behavioural simulation and rate "humanization"
  intended to keep an automated account from being detected. Deliberately
  evading a platform's technical anti-automation controls materially worsens the
  position: it moves the conduct from ordinary breach of contract toward
  circumvention of technical access controls, which several jurisdictions treat
  far more seriously than contract breach. In China specifically, automated
  collection of platform data has been litigated under the Anti-Unfair
  Competition Law and, at the criminal margin, provisions on illegal access to
  computer systems and data.
- The realistic and immediate consequence is account termination and loss of
  developer access. The tail risk is a claim by the platform.

Consequences of this review:

- **`official` is the default provider.** `browser` and `hybrid` are opt-in and
  must be set deliberately. The server prints a warning on stderr when an
  unofficial provider is enabled.
- Do not present the browser adapter as an official integration, to customers or
  in marketing.
- Do not use it to collect data from accounts, videos or users that the operator
  does not own or have documented authorization for. It exists for an account
  owner acting on their own account.
- If a capability is genuinely needed, the correct route is applying for the
  Douyin permission, not automating the web UI.

## 4. Personal data

The server processes personal data belonging to **third parties**, not only to
the operator: comment authors and direct-message senders, including nicknames,
avatars, stable user identifiers (`sec_user_id` / `open_id`) and free-text
message content. Direct messages are private correspondence and are the most
sensitive category handled here.

### Cross-border transfer

Douyin's users are predominantly in mainland China, so their data is in scope of
the **Personal Information Protection Law (PIPL)**. Running this server outside
mainland China, or passing tool output to a model hosted outside mainland China,
is a **cross-border transfer of Chinese personal information**. PIPL requires a
lawful transfer mechanism for that — a CAC security assessment, the CAC standard
contract, or certification — together with separate informed consent and a
transfer impact assessment. This obligation is easy to incur accidentally with an
MCP server and a foreign model provider, and it is the single item most likely to
be overlooked. Assess it before any production deployment.

If EU or UK data subjects are involved, GDPR applies in parallel, with its own
transfer and lawful-basis analysis, and the operator is the controller while the
model provider is typically a processor.

### Data minimisation in this codebase

Two known characteristics to account for:

- **Raw API payloads reach the model.** Provider results include a `raw` field
  carrying the unmodified Douyin response, and tool results are serialised whole.
  More personal data than a task needs may therefore enter model context and any
  transcript logging downstream. Filter or redact at the gateway if that is not
  acceptable, and prefer disabling verbose transcript retention.
- **The event store is plaintext and unbounded.** `/webhooks/douyin` appends
  whole event payloads — which can include message content — to JSONL. In
  single-account mode this is `DOUYIN_EVENT_STORE_PATH`; multi-user mode uses a
  separate derived file per connection. There is no
  encryption, redaction, retention limit or deletion routine. Storage limitation
  and security obligations under PIPL and GDPR are therefore **not** satisfied by
  the default configuration. Put the file on encrypted storage, apply a retention
  policy and a deletion path for withdrawal-of-consent requests, and keep it out
  of version control and backups that outlive the retention period. The default
  filename is git-ignored; a custom path may not be.

### Multi-tenancy

The environment-variable credential model is for development and single-account
deployments. Shared mode encrypts credentials per connection, selects them with
a hashed per-connection MCP bearer token, binds MCP sessions to that connection,
and isolates event files by connection. The bundled JSON store is not safe for
multiple server replicas; horizontally scaled deployments need a transactional
shared store with equivalent tenant isolation.

## 5. Automated replies and AI content labelling

The write tools (`douyin_reply_comment`, `douyin_reply_message`,
`douyin_publish_video`) publish model-generated text to a live platform under a
real account's identity.

- China's rules on labelling AI-generated synthetic content require conspicuous
  labelling of AI-generated material disseminated on Chinese platforms, and
  platforms impose their own disclosure requirements. Publishing unlabelled
  model-written replies at scale is a compliance exposure as well as a platform
  policy problem.
- Consumer-protection and advertising rules apply to what is published. An agent
  replying on a brand's behalf can make statements that bind or embarrass the
  operator, and messages to consumers may fall under marketing-consent rules.
- Keep write tools behind human approval or an equivalent policy, keep an audit
  log of automated writes, and set `DOUYIN_ENABLE_WRITE_TOOLS=false` where
  autonomous writing is not intended.

## 6. Contributions and provenance

Contributions are accepted under the MIT License, as stated in
[CONTRIBUTING.md](../CONTRIBUTING.md). Contributors must have the right to submit
what they contribute, must not paste code from incompatibly licensed projects,
and must not include reverse-engineered private Douyin endpoints, signing
algorithms or anti-bot bypasses. Pull requests adding such material will be
rejected.

## 7. Warranty

The MIT License disclaims warranties and liability, which covers the code as
distributed. It does **not** transfer or extinguish the operator's own
obligations: platform terms, data-protection law and content rules bind whoever
runs the server, not whoever wrote it.

## 8. Not in scope

Export control was considered and is not a constraint here: this is publicly
available open-source software with no cryptographic functionality beyond
ordinary TLS and HMAC use, and it is published openly rather than exported to a
restricted party.
