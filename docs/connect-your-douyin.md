# Connect your Douyin account / 连接你的抖音账号

**Account owners with a connection link** can follow the [bilingual PDF](kit/olano-douyin-connection-kit.pdf). Approve access on Douyin and keep the link private.

**收到授权链接的账号持有人**请查看[中英双语 PDF](kit/olano-douyin-connection-kit.pdf)。请在抖音内确认授权，切勿转发链接。

The steps below are for operators managing a single account. For a hosted service, see [customer OAuth](customer-oauth.md). English first, 中文在后半部分。

This covers the **`official`** provider (`DOUYIN_PROVIDER=official`), which is the
default and the only path sanctioned by Douyin. `browser`/`hybrid` mode needs no
tokens but automates a logged-in web session — see
[`legal-and-compliance.md`](legal-and-compliance.md) before considering it.

---

## English

### What you end up with

Keep these values on the operator side. The account owner authorizes the app on Douyin. Your backend exchanges the code for tokens. The single-account server uses the access token and open ID for API calls.

| Variable               | What it is                        | Who gets it              |
| ---------------------- | --------------------------------- | ------------------------ |
| `DOUYIN_CLIENT_KEY`    | Application ID                    | Developer (app owner)    |
| `DOUYIN_CLIENT_SECRET` | Application secret                | Developer (app owner)    |
| `DOUYIN_ACCESS_TOKEN`  | Per-account token, ~15 days       | Account owner, via OAuth |
| `DOUYIN_REFRESH_TOKEN` | Renews the access token, ~30 days | Account owner, via OAuth |
| `DOUYIN_OPEN_ID`       | The authorized account's ID       | Returned with the tokens |

Part 1 is done once, by whoever owns the developer application. Part 2 is done
once per Douyin account you want the agent to operate.

---

### Part 1 — Create the developer application (once)

**Step 1. Register as a developer.**
Go to <https://developer.open-douyin.com/> and register. You must complete
verification before anything else works:

- **Enterprise developer (企业开发者)** — submit business credentials and pass
  the corporate bank verification (对公认证).
- **Individual developer (个人开发者)** — real-name identity verification.

Choose enterprise if you can. Most of the capabilities this server uses —
publishing, analytics, enterprise comment management, messaging — are not
granted to individual developers.

**Step 2. Create an application.**
In 开发者中心 → 管理中心, create a new app. Pick the type that matches how the
account owner will authorize:

- **网站应用 (Website app)** — the usual choice for a server-side integration
  like this one. Authorization happens in a browser.
- **移动应用 (Mobile app)** — only if you authorize from inside a native app.

Fill in the app name, icon, description and category, then submit. App creation
review typically takes a few business days.

**Step 3. Copy the Client Key and Client Secret.**
Once the app is approved, they are on the app's 应用详情 / overview page. These
are `DOUYIN_CLIENT_KEY` and `DOUYIN_CLIENT_SECRET`.

> Treat the Client Secret like a password. It belongs on your server only —
> never in a customer's browser, a mobile app, or a git repository.

**Step 4. Register the full HTTPS callback URL.**
In the [website app settings](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/web-app/web/permission), register the domain **and path** of the endpoint that receives the code. The single-account example uses your own handler at `https://app.example.com/callback`. The hosted multi-user server instead provides `/oauth/douyin/callback` on its public HTTPS origin.

**Step 5. Apply for the capabilities (能力/权限) you need.**
Each capability is requested separately in the console and reviewed separately.
Request only what you will use:

| Capability         | Scope                      | Used for                                          |
| ------------------ | -------------------------- | ------------------------------------------------- |
| 用户信息           | `user_info`                | `douyin_get_account`, authorization status        |
| 视频管理           | `video.list`, `video.data` | `douyin_list_videos`, `douyin_get_video`          |
| 评论管理（普通号） | `item.comment`             | Comments on an ordinary creator account           |
| 评论管理（企业号） | `video.comment`            | Comments **and pinning** on an enterprise account |
| 视频发布           | `video.create.bind`        | `douyin_upload_video`, `douyin_publish_video`     |
| 视频数据           | `data.external.item`       | `douyin_get_video_metrics`                        |
| 账号数据           | `data.external.user`       | `douyin_get_account_metrics`                      |
| 私信 (IM)          | gated, product-specific    | Official messaging events                         |

Reviews ask what your product does and may require a demo, screenshots or a
privacy policy. Expect days, not minutes. Comment pinning requires an
**enterprise account (企业号)** — set `DOUYIN_COMMENT_MODE=enterprise` in that
case, or `creator` for an ordinary account.

Douyin changes capability eligibility regularly. The console is the
authoritative list of what your specific app may request.

---

### Part 2 — Authorize a Douyin account (once per account)

The account owner never gives you their password. They grant access through
Douyin's OAuth screen.

**Step 6. Build the authorization link.**

```text
https://open.douyin.com/platform/oauth/connect
  ?client_key=YOUR_CLIENT_KEY
  &response_type=code
  &scope=user_info,video.list,video.data,data.external.item,data.external.user
  &redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback
  &state=RANDOM_STRING
```

- `scope` is comma-separated and must only contain capabilities your app was
  approved for.
- `redirect_uri` must be URL-encoded and the full URL must match Step 4.
- `state` must be a cryptographically random value you store and verify when the
  callback comes back. It is your CSRF protection — do not skip it.

**Step 7. The account owner approves.**
They open the link, log in or scan the QR code **with the Douyin app on the
account they want to connect**, review the permission list and tap 同意授权.

The single most common mistake is approving while logged into the wrong account.
Ask them to confirm the account name shown on the authorization screen.

**Step 8. Read the authorization code.**
Douyin redirects to your callback:

```text
https://app.example.com/callback?code=AUTH_CODE&state=RANDOM_STRING&scopes=...
```

Verify `state` matches what you issued, then take `code`. It is single-use and
expires within minutes.

**Step 9. Exchange the code for tokens.**

```bash
curl -X POST https://open.douyin.com/oauth/access_token/ \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'client_key=YOUR_CLIENT_KEY' \
  -d 'client_secret=YOUR_CLIENT_SECRET' \
  -d 'code=AUTH_CODE' \
  -d 'grant_type=authorization_code'
```

The response `data` contains `access_token`, `refresh_token`, `open_id`,
`expires_in` and the granted `scope`. Those are your last three environment
variables.

---

### Part 3 — Configure and verify

**Step 10. Fill in `.env`.**

```bash
cp .env.example .env
```

```bash
DOUYIN_PROVIDER=official
DOUYIN_CLIENT_KEY=aw...
DOUYIN_CLIENT_SECRET=...
DOUYIN_ACCESS_TOKEN=act....
DOUYIN_REFRESH_TOKEN=rft....
DOUYIN_OPEN_ID=...
# Must match what Douyin actually granted in step 9.
DOUYIN_SCOPES=user_info,video.list,video.data,data.external.item,data.external.user
# enterprise => video.comment (supports pinning); creator => item.comment
DOUYIN_COMMENT_MODE=enterprise
```

`.env` is git-ignored. Keep it that way.

**Step 11. Verify the connection.**

```bash
npm install && npm run build && npm start
```

Then call `douyin_get_authorization_status` from your MCP client. It reports
`authorized: true`, the account profile, and which capabilities are actually
usable — that last list is the real answer to "did my scopes work?".

---

### Part 4 — Keeping the tokens alive

- The **access token lasts about 15 days**; the **refresh token about 30 days**.
- Refresh before expiry:

  ```bash
  curl -X POST https://open.douyin.com/oauth/refresh_token/ \
    -d 'client_key=YOUR_CLIENT_KEY' \
    -d 'grant_type=refresh_token' \
    -d 'refresh_token=YOUR_REFRESH_TOKEN'
  ```

- Single-account mode never refreshes tokens automatically. Update the stored access token and restart the server. Refresh-token renewal requires separate approval. If renewal is unavailable, ask the owner to authorize again using a fresh link from Step 6.
- Error `10010` means the refresh token has expired: send the account owner
  through the authorization link again.
- In production, refresh server-side on a schedule, store tokens encrypted at
  rest, and never return them from an MCP tool. See
  [`customer-oauth.md`](customer-oauth.md).

---

### Troubleshooting

| Symptom                                                     | Cause                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `redirect_uri` error on the authorization screen            | The callback URL differs from the registered domain or path, or was encoded incorrectly            |
| Authorization succeeds, API calls return a scope error      | The capability wasn't approved, or `DOUYIN_SCOPES` lists something Douyin didn't grant             |
| `douyin_get_authorization_status` shows `authorized: false` | Access token expired or belongs to a different `open_id`                                           |
| Comment pinning rejected                                    | Not an enterprise account, or `DOUYIN_COMMENT_MODE` isn't `enterprise`                             |
| Account analytics empty right after connecting              | Douyin's account data is offline/delayed; it is not complete immediately after first authorization |
| Video upload rejected above 300MB                           | This tool implements the single-request upload path only                                           |

---

## 中文

### 最终需要拿到的东西

请由服务方保管以下信息。账号持有人在抖音授权后，由服务端用授权码换取令牌。单账号服务使用访问令牌和 Open ID 调用接口。

| 变量                   | 含义                            | 由谁获取                  |
| ---------------------- | ------------------------------- | ------------------------- |
| `DOUYIN_CLIENT_KEY`    | 应用唯一标识                    | 开发者（应用所有者）      |
| `DOUYIN_CLIENT_SECRET` | 应用密钥                        | 开发者（应用所有者）      |
| `DOUYIN_ACCESS_TOKEN`  | 账号级令牌，约 15 天            | 账号所有者通过 OAuth 授权 |
| `DOUYIN_REFRESH_TOKEN` | 用于刷新 access_token，约 30 天 | 账号所有者通过 OAuth 授权 |
| `DOUYIN_OPEN_ID`       | 被授权账号的标识                | 与令牌一起返回            |

第一部分只做一次（由应用所有者完成）。第二部分对每个需要接入的抖音账号各做一次。

---

### 第一部分 — 创建开发者应用（只做一次）

**第 1 步：注册开发者账号。**
访问 <https://developer.open-douyin.com/> 注册。必须先完成认证：

- **企业开发者**：提交企业资质并通过对公认证。
- **个人开发者**：完成实名身份认证。

建议尽量选择企业开发者。本项目用到的大部分能力——视频发布、数据开放、企业号评论管理、
私信——通常不对个人开发者开放。

**第 2 步：创建应用。**
在「开发者中心 → 管理中心」中创建应用，按授权方式选择类型：

- **网站应用**：服务端集成的常规选择，在浏览器中完成授权（推荐）。
- **移动应用**：仅当你在原生 App 内发起授权时使用。

填写名称、图标、简介和行业分类后提交，应用审核通常需要几个工作日。

**第 3 步：复制 Client Key 和 Client Secret。**
应用审核通过后，在「应用详情」页可以看到，对应 `DOUYIN_CLIENT_KEY` 和
`DOUYIN_CLIENT_SECRET`。

> Client Secret 等同于密码，只能保存在你的服务端，绝不能出现在客户浏览器、
> 移动端或代码仓库中。

**第 4 步：登记完整的 HTTPS 回调地址。**
在[网站应用设置](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/web-app/web/permission)中登记接收授权码的完整地址，**含域名和路径**。单账号示例使用您自行实现的 `https://app.example.com/callback`。多账号托管服务使用公网 HTTPS 地址下的 `/oauth/douyin/callback`。

**第 5 步：申请所需能力（权限）。**
每项能力都要在控制台单独申请、单独审核，按实际使用申请即可：

| 能力               | scope                      | 用途                                          |
| ------------------ | -------------------------- | --------------------------------------------- |
| 用户信息           | `user_info`                | `douyin_get_account`、授权状态查询            |
| 视频管理           | `video.list`、`video.data` | `douyin_list_videos`、`douyin_get_video`      |
| 评论管理（普通号） | `item.comment`             | 普通创作者账号的评论                          |
| 评论管理（企业号） | `video.comment`            | 企业号评论管理**及置顶**                      |
| 视频发布           | `video.create.bind`        | `douyin_upload_video`、`douyin_publish_video` |
| 视频数据           | `data.external.item`       | `douyin_get_video_metrics`                    |
| 账号数据           | `data.external.user`       | `douyin_get_account_metrics`                  |
| 私信（IM）         | 受限，按具体产品路径       | 官方私信事件                                  |

审核会核查产品用途，可能要求演示、截图或隐私政策，通常需要数天。评论置顶要求
**企业号**，此时设置 `DOUYIN_COMMENT_MODE=enterprise`；普通号设为 `creator`。

抖音会不定期调整能力开放范围，以控制台显示的可申请能力为准。

---

### 第二部分 — 授权抖音账号（每个账号一次）

账号所有者无需提供密码，通过抖音官方授权页面完成授权即可。

**第 6 步：拼接授权链接。**

```text
https://open.douyin.com/platform/oauth/connect
  ?client_key=你的CLIENT_KEY
  &response_type=code
  &scope=user_info,video.list,video.data,data.external.item,data.external.user
  &redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback
  &state=随机字符串
```

- `scope` 用英文逗号分隔，且只能包含已审核通过的能力。
- `redirect_uri` 需要 URL 编码，完整地址必须与第 4 步登记的一致。
- `state` 必须是你生成并保存的高强度随机值，回调时校验，用于防 CSRF，不可省略。

**第 7 步：账号所有者确认授权。**
打开链接，**使用要接入的那个抖音账号**登录或扫码，确认权限列表后点击「同意授权」。

最常见的错误是用错账号授权，请对方务必核对授权页面上显示的账号名称。

**第 8 步：获取授权码 code。**
抖音会跳转回你的回调地址：

```text
https://app.example.com/callback?code=授权码&state=随机字符串&scopes=...
```

先校验 `state` 是否一致，再取出 `code`。`code` 只能使用一次，且几分钟内过期。

**第 9 步：用 code 换取令牌。**

```bash
curl -X POST https://open.douyin.com/oauth/access_token/ \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'client_key=你的CLIENT_KEY' \
  -d 'client_secret=你的CLIENT_SECRET' \
  -d 'code=授权码' \
  -d 'grant_type=authorization_code'
```

返回的 `data` 中包含 `access_token`、`refresh_token`、`open_id`、`expires_in`
和实际授予的 `scope`，即剩下的三个环境变量。

---

### 第三部分 — 配置与验证

**第 10 步：填写 `.env`。**

```bash
cp .env.example .env
```

```bash
DOUYIN_PROVIDER=official
DOUYIN_CLIENT_KEY=aw...
DOUYIN_CLIENT_SECRET=...
DOUYIN_ACCESS_TOKEN=act....
DOUYIN_REFRESH_TOKEN=rft....
DOUYIN_OPEN_ID=...
# 必须与第 9 步实际授予的 scope 一致
DOUYIN_SCOPES=user_info,video.list,video.data,data.external.item,data.external.user
# enterprise => video.comment（支持置顶）；creator => item.comment
DOUYIN_COMMENT_MODE=enterprise
```

`.env` 已在 `.gitignore` 中，请勿提交。

**第 11 步：验证连接。**

```bash
npm install && npm run build && npm start
```

在 MCP 客户端中调用 `douyin_get_authorization_status`，它会返回 `authorized: true`、
账号信息以及当前**真正可用**的能力清单——这份清单才是「我的 scope 到底有没有生效」
的准确答案。

---

### 第四部分 — 令牌的有效期与刷新

- **access_token 约 15 天**，**refresh_token 约 30 天**。
- 过期前刷新：

  ```bash
  curl -X POST https://open.douyin.com/oauth/refresh_token/ \
    -d 'client_key=你的CLIENT_KEY' \
    -d 'grant_type=refresh_token' \
    -d 'refresh_token=你的REFRESH_TOKEN'
  ```

- 单账号模式不会自动刷新令牌。请更新保存的访问令牌并重启服务。刷新令牌的续期需要单独审批。无法续期时，请按第 6 步生成新链接，邀请账号持有人重新授权。
- 错误码 `10010` 表示 refresh_token 已过期，必须重新走授权链接。
- 生产环境请在服务端定时刷新、令牌加密存储，且不要通过 MCP 工具返回令牌，
  详见 [`customer-oauth.md`](customer-oauth.md)。

---

### 常见问题排查

| 现象                                                       | 原因                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------- |
| 授权页面提示 `redirect_uri` 错误                           | 回调域名或路径与登记信息不符，或未做 URL 编码           |
| 授权成功但接口报权限错误                                   | 该能力未审核通过，或 `DOUYIN_SCOPES` 写了未授予的 scope |
| `douyin_get_authorization_status` 返回 `authorized: false` | access_token 已过期，或与 `open_id` 不匹配              |
| 评论置顶被拒                                               | 非企业号，或 `DOUYIN_COMMENT_MODE` 不是 `enterprise`    |
| 刚授权后账号数据为空                                       | 抖音账号数据为离线延迟数据，首次授权后不会立即完整      |
| 超过 300MB 的视频上传失败                                  | 当前工具仅实现单请求上传，大文件需分片上传              |

---

## Related docs

- [`douyin-app-setup.md`](douyin-app-setup.md) — capability-to-tool mapping
- [`customer-oauth.md`](customer-oauth.md) — multi-tenant OAuth in production
- [`legal-and-compliance.md`](legal-and-compliance.md) — PIPL/GDPR, platform terms
- [`browser-provider.md`](browser-provider.md) — the non-official fallback
