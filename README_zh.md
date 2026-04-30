# playgate

> 把 Google Play **内测** 申请变成一键自助：用户自己提交邮箱，自动加入测试组、拿到 opt-in 链接。
> 单文件部署到 Cloudflare Workers，开源、零侵入。

[🇬🇧 English](./README.md) · [💝 捐赠](#-捐赠)

---

## 为什么做这个

Google Play 内测必须把邮箱加进 tester 列表后才能装。手工做这件事很烦：

1. 用户给你发邮件要内测
2. 你登 Play Console 把邮箱加进列表
3. 你再把 opt-in 链接邮件回发
4. 用户终于能装

**playgate** 把这套流程压缩成"用户点一下 → 完事"：

```
用户点"申请内测" → 弹窗输 Gmail
       ↓
Cloudflare Worker → 把邮箱加进 Google Group（已配置成 tester 列表）
       ↓
弹窗显示 Google Play opt-in 链接 → 用户安装
```

为什么必须用 Google Group？因为 Google Play Developer API 只允许把 Google Group 配成 tester 列表，不支持直接加单个邮箱。所以 playgate 用 **Workspace Group + Service Account + Directory API** 这条路。

## 特性

- ✅ 单 Cloudflare Worker，几分钟部署完
- ✅ 一个 `APPS_JSON` 配置变量支持多个 App
- ✅ 一行 `<script>` 嵌入任何网页，无框架依赖
- ✅ KV 实现 24 小时同邮箱限流（默认开启）
- ✅ 可选 Cloudflare Turnstile 人机验证
- ✅ "已经是成员" → 直接返同样的 opt-in URL，不重复打 API
- ✅ 按 App 锁定 origin 来源
- ✅ 浅色 / 深色主题、中英文 widget UI 自动跟随 `<html lang>`

## 架构

```
┌──────────────────────┐         ┌─────────────────────────────┐
│ 你的网站              │        │ playgate (Cloudflare Worker) │
│                      │ fetch  │ POST /apps/:id/apply         │
│ [申请内测] ──────────▶│ ──────▶│ ├─ origin allowlist          │
│   <script .../>      │        │ ├─ KV 限流（24h）             │
│                      │◀───────│ ├─ Directory API insert      │
│ 弹窗显示 opt-in URL  │  resp  │ └─ 返回 opt-in URL            │
└──────────────────────┘         └─────────────────────────────┘
                                            │
                                            ▼
                       Google Workspace Group ── 自动同步到 ──▶ Play Console tester 列表
```

## 部署步骤

### 1. Google Cloud + Workspace

需要一个 **Google Workspace** 账号（任何套餐都行）—— 因为 Service Account 的 domain-wide delegation 只在 Workspace 域上生效。

#### 创建 Service Account

1. 打开 [Google Cloud Console](https://console.cloud.google.com/)，新建或选一个 project。
2. **APIs & Services** → 启用 **Admin SDK API**。
3. **IAM & Admin** → **Service Accounts** → **Create service account**（名字随便，例如 `playgate-sa`）。
4. 打开新建的 SA → **Keys** → **Add key** → JSON → 下载文件。这就是 `GOOGLE_SA_KEY_JSON`。
5. SA → **Details** → 启用 **domain-wide delegation** → 复制 **OAuth Client ID**。

#### 在 Workspace 里授权 SA

6. 打开 [Workspace Admin Console](https://admin.google.com/)（必须是域超级管理员）。
7. **安全** → **访问权限和数据控制** → **API 控件** → **管理域范围委派** → **添加新客户端**。
8. 粘贴第 5 步的 Client ID，作用域填：
   ```
   https://www.googleapis.com/auth/admin.directory.group.member
   ```
9. **授权**。

#### 建测试组

10. 创建 Google Group（Workspace Admin → 群组，或者 [groups.google.com](https://groups.google.com)），例如 `myapp-testers@yourdomain.com`。Group 不需要对外接收邮件，它只是个容器。
11. **Play Console** → **内部测试** → **测试人员** → 把 Group 邮箱加进去，保存。
12. 同一页面记下 **opt-in URL**，那是用户加入后的安装链接。

### 2. Cloudflare Worker

依赖：Cloudflare 账号、[`pnpm`](https://pnpm.io)、[`wrangler`](https://developers.cloudflare.com/workers/wrangler/install-and-update/)。

```bash
git clone https://github.com/TNT-Likely/playgate
cd playgate
pnpm install
pnpm wrangler login
```

建 KV namespace，把 ID 填进 `wrangler.toml`：

```bash
pnpm wrangler kv namespace create PLAYGATE_KV
# 修改 wrangler.toml，把 kv_namespaces[].id 改成上面输出的 ID
```

设置 secrets（一次性）：

```bash
pnpm wrangler secret put GOOGLE_SA_KEY_JSON         # 整段 JSON 粘进去
pnpm wrangler secret put GOOGLE_DELEGATED_USER       # admin@yourdomain.com
pnpm wrangler secret put APPS_JSON                   # 见下面示例
# 可选：
pnpm wrangler secret put TURNSTILE_SITE_KEY
pnpm wrangler secret put TURNSTILE_SECRET
```

`APPS_JSON` 示例：

```json
{
  "myapp": {
    "name": "My App",
    "groupEmail": "myapp-testers@yourdomain.com",
    "optInUrl": "https://play.google.com/apps/internaltest/4700XXXXXXXX",
    "origin": "https://myapp.example.com",
    "successMessage": "已加入测试组！点击下方链接前往 Google Play 安装。"
  }
}
```

### 3. 部署

两种方式：

**A. Cloudflare Dashboard 一劳永逸（推荐）**：在控制台新建 Worker，绑定到 GitHub 仓库，每次 push 到 `main` 自动部署，不用管 CI。

**B. 手动部署：**

```bash
pnpm wrangler deploy
```

部署后 Worker 跑在 `https://playgate.<你的账号>.workers.dev`（或你绑定的自定义域名）。

### 4. 接入网站

`<head>` 里加一行：

```html
<script src="https://playgate.example.com/widget.js" defer></script>
```

按钮上加 `data-playgate-app`：

```html
<button data-playgate-app="myapp">申请内测</button>
```

完事。点击按钮弹窗、用户提交、返回 opt-in 链接。

> **Origin 校验**：来源不在 `apps.<id>.origin` 配置里的请求会被拒（`origin_not_allowed`）。确保 widget 加载页面与配置的 origin 一致。

## API 参考

```
POST /apps/:appId/apply
  body: { email: string, turnstileToken?: string }
  resp 200: { ok: true, optInUrl: string, message: string }
       400: { ok: false, error: 'invalid_email' | 'turnstile_failed' | 'origin_not_allowed' }
       404: { ok: false, error: 'unknown_app' }
       429: { ok: false, error: 'rate_limited' }
       502: { ok: false, error: 'upstream_failed' }

GET  /widget.js                 # 嵌入 JS
GET  /healthz                   # 200 ok
```

行为细节：

- 邮箱已经在 Group 里 → 当成功处理（Directory API 409 视为 ok）
- 同邮箱 24h 内重复提交 → `rate_limited`
- 之前已成功加入过 → 直接返 opt-in URL，不打 Google API

## 本地开发

```bash
pnpm wrangler dev
curl -X POST http://localhost:8787/apps/myapp/apply \
     -H 'content-type: application/json' \
     -H 'origin: https://myapp.example.com' \
     -d '{"email":"test@gmail.com"}'
```

本地测 Turnstile 用 [官方测试 token](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) `XXXX.DUMMY.TOKEN.XXXX` 与对应的 test site/secret key。

## 不在 v1 范围内

- iOS TestFlight —— 公开链接已经够用
- 封闭/开放测试轨道 —— 接口路径一致，把 Group 配到对应轨道即可
- 后台管理 UI —— v1 用 env 配置 + KV 直读

---

## 💝 捐赠

### 为什么要支持

playgate 完全免费、开源，无广告、无付费功能、无任何遥测。作者维护着一个小型的开源 App 家族（BeeDNS、BeeCount 等），日常运营成本如下：

- 📱 Apple Developer Account 续费 —— 约 ¥688/年
- ☁️ 备案用轻量云服务器 —— 约 ¥79/年
- 🤝 Google Play Developer Account —— ¥177（一次性）

捐赠会直接用于维持上述开支，让这些项目持续可用。

### 捐赠方式

#### 🌍 国际

- **PayPal**：<https://paypal.me/sunxiaoyes>

#### 🇨🇳 国内

<details>
<summary>展开查看 支付宝 / 微信 收款码</summary>

| 支付宝 | 微信支付 |
|:---:|:---:|
| ![支付宝](docs/donate/alipay.png) | ![微信支付](docs/donate/wechat.png) |

</details>

#### 🪙 加密货币

- **USDT (TRC20)**：`TKBV69B2AoU67p3vDhnJUbMJtZ1DxuUF5C`
- **币安**：

<details>
<summary>展开查看 币安收款码</summary>

![币安](docs/donate/binance.png)

</details>

> 💡 已经捐赠？[提个 issue](https://github.com/TNT-Likely/playgate/issues/new) 告诉我，我会把你加到支持者列表里。

## License

MIT
