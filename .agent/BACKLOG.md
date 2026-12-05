# EasyTax Agent — 滚动待办

> 每日 agent 更新状态、追加新条目，**不删除历史条目**。
> 状态：`proposed` → `approved` → `in-progress` → `shipped` → `verified` / `rejected` / `stale`
>
> Owner 可以直接编辑这个文件来改优先级或否掉条目，agent 每天开工时会读。

| id | 标题 | 状态 | Risk | Metric | 分支 / PR | 备注 |
|---|---|---|---|---|---|---|
| stg-001 | 查清两套自动化增长系统的分工 | proposed | N/A | owner 给出书面分工 | — | 见下方说明；BLOCKED，需 owner 决定。2026-09-22：main 已推进到 PR#20，仍有 #21/#22/#23 挂起 4–6 天未合，production 落后 main 0 个提交但 5 天没有新合并 |
| stg-002 | 诊断 CTA / checker 转化事件为何从未在 production 触发 | in-progress | LOW | 每个 never_fired 事件标注「代码没挂上」/「没人点」 | `agent/2026-09-22-fix-schedule-event-tracking` / [PR #24](https://github.com/ysll2002/easytax/pull/24) | 2026-09-22 完成诊断，见 JOURNAL。已修 2 个真 bug（schedule_requested 改名未接 allowlist、editorial_standards_viewed 漏 allowlist），已开 PR。article_cta_click/checker_started/checker_completed/tool_cta_click 确认代码没问题，是流量太小没人点。calendar_cta_click/reactivation_sent/share_click/share_copy 确认代码里根本不存在调用点（未建的功能，非 bug）。launch_subscribed 所属旧功能已被 DeadlineScheduleForm 取代。剩余 stg-002b：schedule_sent（邮件真发送后应打的点）在 app/api/schedule/route.ts 里完全没有 track() 调用，需要单独一天实现 |
| stg-002b | 给 /api/schedule/route.ts 的邮件发送成功路径补上 schedule_sent 的 track() 调用 | proposed | LOW | schedule_sent 从 never_fired 移除 | — | 从 stg-002 拆出来的后续项。2026-09-23 排 #3，本身满足 LOW+HIGH+IMPLEMENT-NOW，但 Top 1 是 compliance 所以当天不实现。等哪天它成为 Top 1 再做 |
| stg-003 | 用 human unique visitors 作为流量北极星，而非总 PV | done | LOW | STATE.md/JOURNAL.md 起用新口径 | — | 纯记忆/报告口径调整，非 repo 代码改动，2026-09-18 起生效 |
| stg-004 | 内容深度补课：114 篇文章 median 641 字，0 篇达标 1100 字 | proposed | LOW | archive_depth 达标篇数 | — | BLOCKED —— 属于另一套 editorial pipeline 职责范围，本 agent 只监控 |
| stg-005 | Alternative 对比页（9 个）30 天内 0 访问，考虑站外获客而非站内优化 | proposed | N/A | 9 个页面中至少 1 个 30 天内出现非 0 UV | — | 已确认非内链问题（SiteFooter.tsx 已全站互链），PROPOSE-ONLY。2026-09-22：30d 口径下 /freeagent-alternative 首次出现 1 UV，其余 8 个仍 0 |
| stg-006 | 首页视觉改版："Friendly Flat" 方向（粗描边+cobalt/yellow强调色）预览 | in-progress | MEDIUM | owner 看完 staging 预览后决定是否推广到全站 | `agent/2026-09-22-hero-friendly-flat-preview` / [PR #25](https://github.com/ysll2002/easytax/pull/25) | owner 反馈首页太像 AI 生成网站 → 出了 3 个设计方向 → owner 选中方向 C → 已应用到首页 hero（仅 hero + 公告条，SiteHeader 和其余板块未动），owner 明确要求实现，超出当日 1 项额度但因是 owner 直接指令而做，见 JOURNAL 2026-09-22。等 owner 看完 Vercel PR 预览决定：ship it（合 staging）/ 调整方向 / 推广到全站（更大范围的改动，需要单独评估） |
| stg-007 | 向 HMRC 书面确认在审 ITSA 申请是否受截止令影响 | done | HIGH（compliance） | HMRC 书面答复 | — | 2026-10-04 解决：HMRC 正式说明 8-10 之前提交的申请继续审，我们 7-08 提交，在范围内。FPH 回信 9-25 已发出，9-29 转 FPH 团队审。剩余风险移到 stg-010 |
| stg-008 | 让 PR #24 的埋点修复真正上线：staging 合并后还需 staging→main | proposed | LOW | production `never_fired` 中 schedule_requested / editorial_standards_viewed 消失 | PR #24 | 2026-09-23 新增。production 只从 main 构建（metrics `deployment.built_from_main`），本 agent 的 PR 都对 staging，合进 staging 不会改变线上。纯 owner 操作，agent 不合并不部署 |
| stg-009 | 探索会计师事务所渠道（小型事务所的多客户 MTD 工作台 / 合作页） | in-progress | MEDIUM | 先做 5 个会计师访谈或 1 个 /for-accountants 着陆页的等候名单数 | — | 2026-09-23 新增，PROPOSE-ONLY。依据：HMRC 统计 £50k+ 首批人群 75% 有会计师代理（owner 自己发的市场分析邮件引用）。方向性决策，且取决于 stg-007 结果，不自主实现。2026-10-05：owner 想做面向会计师事务所的功能，并要求找事务所邮箱做冷邮件外联（「给他们定制 MTD 报税流程」）。已整理 14 家（逐家在官网核实过邮箱，只收通用邮箱、不收个人邮箱，都是 Ltd/LLP 或有公司号）→ `outreach/uk-accountancy-firms-2026-10-05.csv`。14 封个性化草稿已存进 Gmail（2026-10-05），待 owner 检查后发送。agent 不发邮件，只起草。注意：邮件文案不能声称现在已能向 HMRC 提交或代理提交（审批中，且没有 agent 授权） |
| stg-010 | 修正营销页里与实际能力不符的声明（CT600 / final declaration / Self Assessment / landlord 申报） | done（staging，2026-11-16 PR #60；待上 production） | MEDIUM（不碰合规代码，但影响 HMRC 审批） | 公开页面不再声称代码里没有的提交能力；和给 HMRC 的产品声明一致 | — | 2026-10-04 新增，排 #1；2026-10-10 仍排 #1（Risk=MEDIUM，需 owner 授权，未实现）。HMRC readiness 标准要求 ToU「accurate representation」，被拒就要等 2027–28。已核实代码里没有 CT600 提交、final declaration 提交、property API 调用。2026-10-04 追加：production 申请表回答待核实（Vercel region 是否 UK、pen test 报告、「do not advertise」），privacy/trust 页「tokens stored encrypted」措辞，onboarding 页「never stored permanently」。涉及 `app/*-alternative/page.tsx`、`app/mtd-software/page.tsx`、`app/self-assessment-software/page.tsx`、/pricing 文案。和另一套系统的 SEO/alternative 页领域重叠，需要 owner 授权 |
| stg-011 | OAuth scope 列表补上 `write:self-assessment-assist`，sandbox 测试页显示修正 | verified | HIGH（HMRC 授权入口） | sandbox test 里 SA Assist Produce/Acknowledge 都 2xx | `agent/2026-10-04-fix-sandbox-api-test` / [PR #26](https://github.com/ysll2002/easytax/pull/26)（已合进 staging）→ [PR #27](https://github.com/ysll2002/easytax/pull/27) 已合进 main（owner 授权，2026-10-04 19:24 UTC）。2026-10-04 owner 重新授权后重跑：64/65，SA Assist Produce 200 / Acknowledge 204（Acknowledge 用的是 Produce 返回的真实 reportId，不是写死的备用值）。唯一失败是 VAT Submit 的预期错误 DUPLICATE_SUBMISSION | 2026-10-04 owner 明确要求「先把 sandbox api test 的问题修复好」后实现。改了 hmrc/page.tsx（加 scope）和 sandbox-test/page.tsx（跳过的调用显示成灰色、去掉重复的方法名、错误代码直接显示）。分支从 main 切出（staging 落后 main 33 个提交）。Produce 的 read 权限缺失要 owner 查 sandbox 应用的订阅；合并上线后要重新连接 HMRC |
| stg-012 | 新建 sandbox VAT 测试机构用户，让 VAT Submit Return 在 30 天内有一次成功调用 | proposed | LOW（owner 在 Developer Hub 操作） | VAT Submit Return 返回 201 | — | 2026-10-04 新增。VRN 308930751 的期间都已提交过，所以一直 DUPLICATE_SUBMISSION。sandbox 应用订阅了 Create Test User 1.0，用它新建 organisation 用户，拿新 VRN，在 Profile 填入后重跑。服务于 VAT FPH 审查（CMQAA-712） |
| stg-013 | 按 HMRC 要求用不同设备、不同用户各重测一轮；（可选）sandbox 测试遇到 429 自动重试 | proposed | HIGH（compliance：重试要改 `app/api/hmrc/sandbox-test/route.ts`） | FPH 团队收到多设备/多用户流量；单次运行 0 个 429 | — | 2026-10-10 新增。owner 先跑出 56/65（8 个 429），单标签页重跑后 **64/65**，证实是两轮同时在跑造成的限流，不是集成问题。owner 当天要求加重试，但改合规禁区文件的操作被权限检查拦下，没改。重试降为可选加固（只防多标签页同时跑）。主要剩余：多设备/多用户重测，只能 owner 亲自做 |
| stg-014 | 年终申报（BSAS / Losses / Calculation / final declaration）走 SDST 审批并上线 | approved | HIGH（HMRC 审批） | SDST 批准 + production 可提交 final declaration，**2027-04 前** | PR #62（调用日志） | 2026-11-16 owner 已回信 HMRC（Paul Anderson）承诺 2027-04 前支持，Software Choices 列为 in development。2026-11-16 sandbox 证据已出、SDST 申请草稿已建（待 owner 发）。批准后：production 订阅 BSAS 7.0 / BISS 3.0 / Losses 6.0、去掉年终页 production 拦截和 sandbox 专用逻辑（PR #63–#66）。上线前公开页面不得宣称能做年终申报 | 2026-11-23：HMRC 2026-ULJ714 退回 9 个年终 API 订阅（测试不达标），差距见 `hmrc/2026-11-eoy-subscriptions/GAP-ANALYSIS.md`；2027-04 承诺有风险  2026-11-24：PR #74（staging）补齐 12 个 API 全部 108 个端点 + 房产 records + 代理/修改流程，待 owner 在 sandbox 订阅新版本并完整跑测，见 `hmrc/2026-11-eoy-subscriptions/TESTING-PLAN.md` |
| stg-015 | 12 个月增长计划：2027-11 达到 MRR £10k（代理为主 + 个人） | superseded by stg-016（2026-11-26） | N/A | owner 拍板定价/域名/时间/广告预算 4 件事 | `agent/GROWTH_PLAN_2027.md` | 2026-11-23 owner 要求出推广计划。混合模型：35 家代理所 × £180 + 500 个人 × £7.5。第 0 阶段（12 月）：Stripe 真收款、文案改「可真实报税」、上 GOV.UK 软件列表、激活 44 个注册用户。等 owner 决定后再排进 Top 5 |
| stg-016 | 一年推广计划：2027-11 申报窗口 ≥1 万人通过 EasyTax 报税（5,000 代理客户 + 5,000 个人） | **approved（2026-11-26）** | N/A | owner 拍板第 11 节 5 件事 | `agent/GROWTH_PLAN_10K_FILERS.md` | 2026-11-25 owner 要求。核心：GOV.UK 查找器（已上架，条目只写自雇+季度更新）、代理所直销、多语言社区、截止日广告。前置：年终申报+房产审批、查找器链接加 utm、首次真实申报（2 月窗口）、扩容。和 stg-015 的收入目标通过「个人免费 + 代理按客户收费」合并 |
| stg-017 | 社交媒体开号：小红书、LinkedIn、TikTok、Facebook | approved | LOW | 4 周后：小红书收藏≥50、LinkedIn ≥2 家事务所主动联系、TikTok 单条≥1,000 播放、Facebook ≥5 个群答过问题；GA4 按 utm_source 分平台 | — | 2026-11-28 owner 要求。开号包 `marketing/social-media-kit.md`（简介、首批内容、HMRC 用语和身份透明规则、UTM）。开号要 owner 本人（手机/验证码）；agent 起草内容，owner 发。Facebook 重点在群组答疑，不发广告，先读群规 |

## Owner 的长期禁区 / 已否决方向

（空 —— agent 每次被 owner 否掉一个方向时，把原因记在这里，以后不再重复推荐）

- **连接银行 / Open Banking / Plaid / TrueLayer**（2026-11-14）：EasyTax 没有 AISP 牌照，不能连客户银行账户，也不能在任何页面、邮件、文案里宣称自动导入银行流水。替代方案是手动录入 + CSV 对账单导入（PR #36）。owner 拿到牌照或找到受监管的合作方之前不要再提。

- **申报页数字可以改，但不能脱离 records**（2026-11-15）：owner 要求季度申报页可上传 CSV、预填、每个数字可改；问过合规取舍后，owner 选「改动自动存成调整记录」。不要做「提交页随意改数字、不留记录」的方案（违反 MTD In-Year #6 数字链接要求，影响 HMRC 审批）。submit-quarter 已在服务端校验提交数字 = records 汇总（PR #52），不要去掉。2026-11-21 起已申报季度的记录被锁定（PR #68，API + 数据库触发器），更正放到当前季度，不要解锁或绕过。

- **每日自动生成 SEO 文章 + 「N 天没发布」提醒邮件**（2026-12-01 owner 叫停）：每天发文章没有带来任何帮助（archive 47 天没发布、8 篇草稿积压，也没带来流量）。PR #100（基于 main）去掉 daily-article cron 和 review-alarm 邮件；已发布文章保留。不要再提议恢复每日文章或重开这封邮件；内容方向要做也只能是 owner 点名的单篇。

- ~~改名 MTD Buddy / mtdbuddy（2026-11-25 否决）~~ → **2026-11-27 owner 改主意，已批准**：品牌改为 MTD Buddy，域名 mtdbuddy.com（owner 持有，阿里云 HiChina 注册于 2026-11-24），Kelly Woods（HMRC）已同意、改好后通知她。Vercel 项目已于 2026-11-27 改名 `mtdbuddy`：先把 deploy.yml 改成按 ID 链接（PR #92），所以这次没出问题。旧分支 `claude/rebrand-mtdbuddy`（a72a00a）基于旧代码，不要合，在当前 staging 上重做。

## 说明：stg-001 —— 发现另一套自动化增长系统

2026-09-18 首次真实运行时发现，repo 里存在**另一套独立运作的自动化系统**（并非本 RUNBOOK
治理的 daily agent）：

- 直接对 `main` 分支开 PR（编号 #17–#23，`F1`–`F60` 内部编号），过去几天已合并 #17/#19/#20，
  当前 PR #23「Growth 2026-09-18 — the pipeline died on a quotation mark」仍 OPEN
  （<https://github.com/ysll2002/easytax/pull/23>），内容涵盖 editorial JSON 健壮性、
  SERP 标题/描述长度、RSS/llms.txt、SEO 审计。
- 今天 06:39 UTC 用 Gmail **`send_message`**（不是 `create_draft`）真的发出过一封日报邮件
  到 `lilin.gabriel@gmail.com`，标题「EasyTax 日报 2026-09-18：管线被一个引号搞死了」。
- 有自己的 cron（`app/api/cron/daily-article`、`app/api/cron/growth-snapshot`、
  `app/api/cron/mtd-reminder` 等）和自己的 `GROWTH_YYYY-MM-DD.md` 记录文件。

这套系统的护栏（push main、真发邮件）比本 agent 的护栏宽松得多。在 owner 明确分工之前，
本 agent 的 Top 5 **刻意避开** SEO/标题描述/editorial 内容生成/RSS 这些已经被那套系统覆盖的
方向，防止两边改同一批文件产生冲突。

- **Self Assessment 页加回「View my tax calculation」入口**（2026-12-05 owner 否决）：owner 把 Self Assessment 简化成只有 Upcoming / Done 加 filing history 按钮（PR #112–#117），records、计算、年终三张卡片都去掉了。之后被告知 production 用户因此找不到计算入口，owner 仍选「Leave it out」。计算页现在只能从年终页进入。不要主动提议加回，除非 HMRC 审核要求，或 owner 自己提出。
