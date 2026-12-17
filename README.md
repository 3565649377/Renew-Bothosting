## 🚀 Bot-hosting 自动续期（GitHub Actions）

这是一个基于 GitHub Actions 的自动化脚本，用于定时（Cloudflare Worker 或 GitHub 定时器触发）登录自动续期 [Bot-hosting](https://bot-hosting.net) 服务。

⚠️ 有cf盾,太垃圾的机房节点可能过不了，建议用稍微干净点的节点,[B2proxy住宅代理](https://www.b2proxy.com/signup?code=0F5133)

━━━━━━━━━━━━━━━━━━━━━━

### 之前用Discord Token登录的方式仍然可用，Discord token有时会变化，用账号密码更稳定。

━━━━━━━━━━━━━━━━━━━━━━

### 📁 仓库结构

| 路径 | 说明 |
|---|---|
| `app.py` | 续期主脚本（SeleniumBase 驱动浏览器，含 Turnstile 处理） |
| `.github/workflows/renew.yml` | 单账号续期工作流，按分支名前缀读取 Secret |
| `.github/workflows/dispatch-all.yml` | GitHub 自带 cron，按分支列表批量派发 `renew.yml`（兜底触发） |
| `scripts/setup_proxy.sh` | 内置 sing-box 代理脚本（vmess/vless/trojan/hysteria2/tuic/anytls/socks5），不再依赖第三方域名 |
| `worker/cf-worker.js` | Cloudflare Worker 定时触发器（与 `dispatch-all.yml` 互为兜底） |
| `requirements.txt` | Python 依赖（seleniumbase、requests） |

━━━━━━━━━━━━━━━━━━━━━━

### 🔐 Secrets 配置说明

| Secret 名称         | 是否必填 | 说明                                              |
|---------------------|----------|---------------------------------------------------|
| EMAIL              | ✅ 必填  | 登录和通知使用的Email,必须填写                          |
| PASSWORD           | ✅ 必填  | 登录密码,必填,在控制台右上角头像里去设置                 |
| NODE_LINK          | ❌ 可选  | 代理链接（如 vless:// vmess:// trojan:// hysteria2:// tuic:// anytls:// socks5:// )|
| TG_BOT_TOKEN       | ❌ 可选  | Telegram Bot Token（用于发送通知）                      |
| TG_CHAT_ID         | ❌ 可选  | Telegram Chat ID（接收通知的用户或群组 ID）              |

> 💡 **多账号场景**：登录凭据改用 `ACC1_EMAIL` / `ACC1_PASSWORD` 这类带分支前缀的命名（分支 `acc1` 对应 `ACC1_*`），详见下方 [多账号方案](#-多账号方案5-个分支--定时触发)。

━━━━━━━━━━━━━━━━━━━━━━

## 部署步骤

1：fork 本项目，在 Actions 菜单允许工作流（Settings ➡ Actions ➡ Allow all actions）

2：在 `Settings` ➡ `Secrets and variables` ➡ `Actions` 里添加上方必填的 secrets

3：在 Actions 菜单手动试运行工作流（Run workflow 选择分支），确认日志里出现
`✅ Password 登录成功` 与 `✅ 续期成功` 或 `⏳ 未到续期时间`

4：配置定时触发（下面两套二选一，或都配形成兜底）

━━━━━━━━━━━━━━━━━━━━━━

## 🧩 多账号方案（5 个分支 + 定时触发）

支持 5 个账号，每个账号对应一个分支（`acc1` ~ `acc5`），脚本会根据分支名自动读取对应前缀的 Secret，互不干扰。

### 1. 创建 5 个分支

分支上不需要做任何文件改动，直接从最新 `main` 拉出来即可：

```bash
git checkout main && git pull
git branch acc1
git branch acc2
git branch acc3
git branch acc4
git branch acc5
git push origin acc1 acc2 acc3 acc4 acc5
```

> 也可以直接在 GitHub 网页端操作：仓库页面 ➡ 分支下拉框输入 `acc1` 回车，依次创建 5 个分支。

### 2. Secrets 配置

每个账号的登录凭据按分支前缀命名（分支 `acc1` 对应 `ACC1_*`，依此类推）：

| Secret 名称 | 是否必填 | 说明 |
|---|---|---|
| ACC1_EMAIL ~ ACC5_EMAIL | ✅ 必填 | 对应账号的登录邮箱 |
| ACC1_PASSWORD ~ ACC5_PASSWORD | ✅ 必填 | 对应账号的登录密码 |
| ACC1_NODE_LINK ~ ACC5_NODE_LINK | ❌ 可选 | 对应账号的代理链接（vless:// vmess:// trojan:// 等） |

共享 Secret（所有账号共用一份）：

| Secret 名称 | 说明 |
|---|---|
| TG_BOT_TOKEN / TG_CHAT_ID | TG 通知（所有账号共用） |

仓库变量（Settings ➡ Variables ➡ Actions）：

| 变量名 | 说明 |
|---|---|
| `RENEW_BRANCHES` | 需要派发的分支列表，空格分隔，例如 `acc1 acc2`；不设置时默认 `acc1 acc2 acc3 acc4 acc5` |

> Secret 名不区分大小写，统一用大写即可。
> 💡 `main` 分支兼容单账号模式：自动回退读取不带前缀的 `EMAIL` / `PASSWORD` / `NODE_LINK`（与单账号配置一致），多账号只走 `acc1`~`acc5` 分支。

### 3. 定时触发方式 A：GitHub 自带 cron（`dispatch-all.yml`）

无需外部服务，工作流自带 `schedule: 17 0,6,12,18 * * *`（UTC，即北京时间 08:17 / 14:17 / 20:17 / 02:17，每 6 小时一次）。
bot-hosting 的续期冷却约 17 小时，6 小时一次的间隔能保证冷却一结束就被下一次跑到，不会白等一天。
它只跑默认分支 `main`，然后按 `RENEW_BRANCHES` 逐个派发 `renew.yml`：

```text
Dispatch Renew (cron) ➜ POST /actions/workflows/renew.yml/dispatches  ref=acc1 / acc2 / ...
```

- 改时间：编辑 `dispatch-all.yml` 里的 `cron`
- 只想跑 2 个账号：把变量 `RENEW_BRANCHES` 设为 `acc1 acc2`
- 只想用 Cloudflare 触发：把该文件的 `schedule` 段删掉，保留 `workflow_dispatch` 手动按钮

### 4. 定时触发方式 B：Cloudflare Worker（`worker/cf-worker.js`）

```bash
cd worker
npm i -g wrangler
wrangler login
wrangler secret put GITHUB_TOKEN     # classic token: repo + workflow
wrangler secret put TG_BOT_TOKEN     # 可选, 派发异常告警
wrangler secret put TG_CHAT_ID       # 可选
wrangler deploy
```

`wrangler.toml` 里 `[vars] REPO` 改成本仓库全名，`crons` 按自己的到期时间调整。
Worker 逐个分支派发，HTTP 204 视为成功，失败自动重试 3 次并推 TG 告警。
手动测试：`curl "https://<worker域名>/run?token=<MANUAL_TOKEN>"`（需先 `wrangler secret put MANUAL_TOKEN`）。

> 触发用的 token 需要 GitHub(classic) `repo` + `workflow` 权限（或 fine-grained token 勾选该仓库 Actions 读写），放在 Secret 里，不要明文写死。

━━━━━━━━━━━━━━━━━━━━━━

## 🔍 运行结果怎么判断

| 日志输出 | 含义 | 工作流状态 |
|---|---|---|
| `✅ Password 登录成功,当前已到达账单页` + `✅ 续期成功` | 续期成功，TG 会推到期时间 | success |
| `⏳ 未到续期时间, 倒计时: HH:MM:SS` | 还在冷却，本次无需续期 | success |
| `❌ 登录失败` / `❌ Turnstile 验证最终未通过` | 凭据错误或节点过不了 CF 盾 | failure（同时推 TG） |
| `❌ 当前 SeleniumBase 版本无 sb.cdp.click_captcha` 且最终 token 为空 | CF 盾未过，换干净节点/住宅代理 | failure |

> 工作流结束时会自动删除当前分支的历史运行记录（只保留最新一条），避免运行列表堆满。

## 常见问题

* **登录失败**：先确认 `ACCn_PASSWORD` 是控制台右上角头像里设置的那个密码，不是 Discord 密码。
* **Turnstile 过不了**：加 `ACCn_NODE_LINK` 换成干净节点/住宅代理；机房 IP 大概率过不去。
* **代理没生效**：看日志 `🔗 挂载代理:`，若显示 `🍭 未使用代理` 说明 `NODE_LINK` 为空或脚本解析失败。
* **定时没跑**：`schedule` 在仓库 60 天无提交后会被 GitHub 自动暂停，去 Actions 页面点一次 `Enable workflow`。
* **只想跑单账号**：直接用 `main` 分支 + `EMAIL`/`PASSWORD`，不用建 acc 分支。

## 注意事项
* 必填变量必须要填写
* NODE_LINK支持的代理协议有：vmess,vless,hysteria2,tuic,anytls,socks5等
* 自动续期不代表可以无底线的薅羊毛,不建议多账号
* cron运行时间不一定准确,得根据实际到期时间修改,可在设置里暂停actions功能再开启

## ⚠️ 免责声明
* 本程序仅供学习了解, 非盈利目的，如转载须注明来源。
* 使用本程序必循遵守部署服务器所在地、所在国家和用户所在国家的法律法规, 程序作者不对使用者任何不当行为负责。
