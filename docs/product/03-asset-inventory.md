# JobPipe 2.0 · 1.0 资产盘点与演进清单

任务：JOBPIPE-2-0003｜2027-01-02｜产品裁决：Murphy｜核查：Muse｜审查：GPT

## 1. 证据基线与范围

- 原仓库 [murphylan/jobpipe](https://github.com/murphylan/jobpipe)，正式提交 `1d739fc`，Muse 只读核查：258 个跟踪文件、TS/TSX 约 19,351 行、68 个测试文件；14 个页面路由、16 个 View、20 个 API，Engine 约 60 个文件。React 19.3、vinext 1.4、Vite 8、TypeScript 5.9、zod 4、lucide-react；JSON/CSV/PDF 本地数据、Engine 唯一写入者、Muse/Hatch 主接入方式。仅为 1.0 盘点事实，不冻结 2.0 技术选型。
- 证据来自 Muse 的正式模块级只读报告（路径、方法、测试、边界），GPT 对照冻结需求审查；不是 GPT 独立运行旧代码的报告。未读真实个人数据、简历或凭证。
- 旧仓库工作区已有未提交 `components/views/ActivityView.tsx` 及未跟踪 `app/api/rejections/route.ts`、`components/views/ActivitySandbox.tsx`、`public/vendor/three.min.js`；不作为正式版本能力，不清理、不修改、不提交。
- 现有资产包括 README、AGENTS、SECURITY、docs/product-manual.md、docs/skill/00–70 与 inbox-contract、docs/runbooks、integrations/muse、scripts 及测试；保留可用契约，先复用再最小改造。数据文件结构作为设计参考，真实用户数据不得进入交付仓库。
- 1.0 流程：发现→筛选→定制→复查→投递→记账；用户授权，Muse 执行，Engine 校验/记账。2.0 扩至完整求职闭环，保持单一写入和安全保障。

## 2. 方法级证据、缺口与复用裁决

### D14 个人资料与求职目标

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/datafiles.ts:130 ProfileFile`、`lib/engine/schema.ts:158 profileFileSchema` | legalFirstName/legalLastName/preferredName/email/phone/address/linkedin/github；宽松可选字段；供 Agent/Engine 表单上下文，无结构化求职目标 | 继承；扩展个人资料、多来源导入及核实 |
| `lib/knowledge.ts readKnowledge/searchKnowledge`、`lib/knowledge-inbox.ts enqueueKnowledge`、`lib/engine/knowledge-events.ts` | 长期约定、归档、supersedes、rereads；inbox→Engine 事件写入；关键词搜索包含归档，不等于默认供业务使用 | 继承；权威来源与历史边界按 D19 |
| `lib/datafiles.ts:106 DailyTargetsFile`、schema、daemon TARGET_SET、Dashboard/History/Workflow | 日期→每日投递数量；事件备份、journal、changelog、receipt；不代表岗位条件 | 继承，不改语义 |
| 结构化求职目标 | 无 goal/targetRole 对应正式代码；偏好依赖 Knowledge/Skill；plans.json/company-profile.json 存在但未证实为完整目标模型 | 新增独立逻辑目标；不直接删除遗留文件 |

### D15 岗位发现与匹配

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/jobs.ts Job` / schema | new/screening/approved/applied/dropped；conclusion apply/drop/pending；matchPoints/redFlags、salaryPosted 自由文本、可选 URL/description，duplicate id 守卫 | 继承五态及结论；适度扩展 JD、薪资及匹配结果；新状态暂缓 |
| `findDuplicateJobs` | 相同 URL 或 URL 缺失时公司+岗位不区分大小写；不同 URL 未跨渠道判重 | 优化 URL 规范化及跨渠道去重，保留不确定项 |
| `applyScreeningUpdate` | approved/applied 不被重新筛选覆盖，仅允相关信息更新 | 继承保护 |
| `lib/engine/events.ts applyDiscovered`、DISCOVERED/SCREENED | Agent 发现/判断、Engine 记录；jdMissing/verificationEvidence 契约，缺失 JD 不伪造 | 继承，扩展来源和有效性核查 |
| `lib/pipeline.ts`、`lib/engine/daily.ts deriveDailyCounts`、`lib/ledger.ts band/funnelBy` | 按 committed Run 统计处理次数，非唯一岗位数；结果漏斗非事前匹配算法 | 继承，保持口径 |
| `docs/skill/00-overview,40-apply-flow,70-engagement-verification,inbox-contract`、`integrations/muse` | 发现、来源验证由 Agent 执行；无独立爬虫、评分引擎、自动失效复检 | Agent 主导，禁止平行写入或复杂引擎 |

测试资产：jobs.test.ts（同 URL、缺 URL 判重复、筛选保护）；Engine events/schema/daemon 等相关用例。

### D16 简历管理与智能定制

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/datafiles.ts ResumeFileEntry/ResumeVersion/ResumeVersionsFile/ResumeBlock` | 物理 PDF、版本记录、selected、构件来源及 verificationStatus 弱类型；文件、版本、投递三路引用 | 继承；原始/基础/定制/投递逻辑分类，版本比较及核实优化 |
| `lib/resume-files.ts resolveResumeFile`、`app/api/resume-file/route.ts` | 安全解析、拒绝越界；文件不存在不伪造 | 继承 |
| `lib/resume-tree.ts buildResumeDependencies/visibleResumeRows` | 文件、版本、构件依赖与折叠展示 | 继承，非新构件库 |
| `lib/engine/resume-evidence.ts sha256Hex/registeredResumeSha256/prepareResumeEvidence` | inbox/evidence PDF 入口、安全检查（1.0 上限 25MiB）、哈希、journal 事务提升、拒绝覆盖 | 继承；参数只作基线证据 |
| `events2.ts applyTailored` / TAILORED，`events3.ts applyResumeImported` / RESUME_IMPORTED | Agent 定制；导入高审批，仅注册版本/PDF，不拆解构件、不改 selected；已投递版本冻结 | 继承；内容提取、ATS 检查及质量复查由 Agent 配合既有资产 |
| `lib/engine/preflight.ts`、Application/ledger resumeVersion | 投递前校验注册版本，selected 不等于授权 | 继承；完整关联 |

测试资产：resume-files.test.ts 6、resume-tree.test.ts 5、engine/resume-dedupe.test.ts 3、events2/events3 相关用例。无代码内独立定制、语义去重、版本 diff 或质量评分引擎。

### D17 投递与授权

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/engine/events2.ts applyUserDecided`、`daemon.ts applyApprovedEvent`、HIGH_APPROVAL_EVENTS | user-approval 非空真凭证；高审批 decision 与原话 quote；PROFILE_CHANGED/RESUME_IMPORTED/SKILL_REVISED/APPLICATION_IMPORTED | 继承 |
| `events5.ts PLAN_RECORDED`、schema authorizationBasis | profile/Knowledge/quirks/简历/waiting 答案来源逐项验证；批准计算而非自称；batch-authorization 仅引用占位；events4 waiting 禁止 standing approval | 扩展单次/批量/条件授权范围、期限、额度、撤销、追溯；不简单删安全限制、不建平行系统 |
| `events6.ts applyAttemptRecorded/applyAttemptResolved` | 同岗唯一 open attempt；recorded/confirmed/not-submitted/uncertain/resolved-confirmed/resolved-not-submitted/escalated；1.0 unknown 30 分钟 | 继承；未知先核查，不以时间直接认定失败 |
| `checkpointSetHashOf`、E_PLAN_STALE/E_CHECKPOINT_STALE | 检查点与 job/plan/planHash 绑定；Engine 自行验证，claimed match 不可信 | 继承 |
| `lib/engine/apply.ts` APPLICATION_SUBMITTED、`application-proof.ts` | 事务写 Application、ledger、receipt、run、git；committed/verified receipt 与 employerConfirmed/appliedAt/ledgerRowId 一致才为证明；消费 attempt 幂等 | 继承 |
| `lib/ledger.ts`、`reconciliation-command.ts buildReconciliationCleanupCommand`、对账 API/UI | 19 列统一 ledger，60 天重复警告、缺失 warn/error；重复事件 E_ID_CONFLICT/duplicate | 继承；专用邮箱及对账辅助结果核查 |

测试资产：events2/5/6、daemon、proof、ledger、preflight、对账路径相关资产。默认不启用自动投递。

### D18 面试、沟通、结果与专用邮箱

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/datafiles.ts AppStage/Application`、`lib/task-state.ts TERMINAL_APPLICATION_STAGES` | todo/applied/replied/screen/interview/offer/rejected/rejected_after_contact/withdrawn/ghosted；offer 终态，终态不再提醒；interviewAt 单字段 | 继承十态，扩展多轮面试/Offer 条款/拒绝原因/沟通记录；Offer 决策期提醒另行处理 |
| `lib/engine/events.ts applyFollowupReceived` FOLLOWUP_RECEIVED | 受控更新 ledger stage/last_contact_date/recruiter/next_action/next_action_date 五列；无结构化反馈原文 | 继承，扩展证据关联及反馈字段 |
| `components/ReminderCard.tsx`、`lib/ledger.ts funnelBy/todayStats`、`scripts/funnel.py` | 到期提醒，四维漏斗 score_band/channel/resume_version/role_family；无多轮/趋势/原因分布 | 继承，扩展趋势，并标样本量与口径 |
| `events3.ts applyQuirkLearned` QUIRK_LEARNED、Knowledge supersedes | 站点经验与长期约定，Agent 判断 | 继承经验追溯，不建独立策略/经验引擎 |
| `docs/skill/40-apply-flow.md`、executor SKILL、inbox-contract | Agent 原生 Gmail 任务前后查收，标已读、真实 employer-message/gmail-message 证据，经 APPLICATION_SUBMITTED/FOLLOWUP_RECEIVED 入账 | 优先复用 Agent 邮件能力与 Engine 统一写入 |
| `events4.ts` gmail-check/gmail-message、`components/TaskList.tsx needsGmailCheck`、WorkflowView | 活动/证据类型及警示投影；并非产品连接状态；无邮件账号/客户端/邮件唯一标识级去重 | 新增专用邮箱配置、唯一标识去重、增量处理、证据关联追溯、隐私隔离；已读不等于业务处理完成 |

无 IMAP/SMTP/Gmail API 产品客户端、邮件线程模型、自动分类器、持续调度器。先证据验证 Agent 原生能力，不提前建这些独立系统。未跟踪 rejections 路由不在正式基线。

### D19 知识管理与持续进化

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| Profile / Knowledge / ResumeBlock / Quirks | 身份、约定、职业事实、站点经验；事实重复维护、标签自由文本、Quirks 仅追加 | 继承；单一权威来源、知识来源/冲突/有效性、Quirks 失效；不要求使用计数 |
| `knowledge-events.ts applyKnowledgeChanged`、`enqueueKnowledge`、knowledge API/archive、KnowledgeView | 原子 inbox、KNOWLEDGE_CHANGED、新增/归档/恢复、supersedes/rereads；归档不默认参与当前业务 | 继承，优化用户管理 |
| `agent-context.ts applyAgentContextRequested/validateContextReference`、`execution-context.ts buildExecutionContext` | 生成快照、digest、Receipt，知识版本与规则变化校验；目前未纳入 Profile/Quirks 版本；排除 secret/credential/password | 按实际依赖校验，避免无关变化阻塞；快照不作授权 |
| `events3.ts SKILL_REVISED`、git.ts | 高审批、skillVersion/changelog | 继承；产品规则演进区别业务经验 |
| AGENT_WAITING、daemon decision-waiting、console.ts、activity-display.ts | 用户答复关闭待定项，经 Agent 选择长期知识；无强制自动沉淀 | 继承，不强制把所有答复写知识 |
| `backupData`、`history-deletion.ts deleteAuthorizedHistory` | 写前备份；HISTORY_FILES 仅授权 activity/applications/ledger、sha 校验 | 继承；个人知识删除另行设计，不扩白名单 |

测试资产：knowledge-events.test.ts（归档/恢复/rereads）、events3/5/6/7、write-boundary、lifecycle-audit、api-routes、muse-hatch/integration。结果→知识建议由 Agent 提议、用户确认，不新建向量库、冲突引擎、同步服务或全局版本系统。

### D20 主动工作与业务执行

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| `lib/engine/run-daemon.ts runDaemonLoop`、`scripts/engine.ts` | 现有单启动入口；1.0 pollMs 默认 2000、heartbeatMs 5000；无定时主动唤醒和自启 | 继承；主动触发/Agent 唤醒/异常恢复/可选自启留技术阶段 |
| `heartbeat.ts writeHeartbeat/readHeartbeatStatus`、`lock.ts acquireLock/releaseLock/withEngineLock`、commitFiles | 服务状态与单写锁、事务原子写备份/journal | 继承 |
| `lib/agent/run.ts`、AGENT_ACTIVITY、schema、inbox-contract | 1.0 Agent pulse 60s、running 租约默认 5min；runId/sequence/restartOf/leaseExpiresAt；旧迟到 running 不复活终态 | 继承；长任务恢复；活动证明非结果证明 |
| `lib/task-state.ts pendingTasks/freshRuntimeCount/BusinessStage`、waiting | 待办按业务阶段和 runtime 排序，陈旧运行不计；单岗 waiting 不阻塞全局 | 直接复用，优化优先级，不建平行队列 |
| `lib/agent/publish.ts publishEvent`、daemon、Receipt | 原子 inbox→daemon→Receipt；事件 taskId/eventHash/receipt inputHash 幂等；同 ID 异内容 E_ID_CONFLICT；单事件异常隔离 | 继承唯一执行/发布/写入链；唤醒不得平行实现 |
| `preflight.ts preflightApplicationSubmitted`、events6、apply.ts | 实际投递前授权/版本/上下文，open attempt/checkpoint/消费幂等 | 继承；仅实际相关操作调用，不全环节过门禁 |
| `force-mode.ts isForceModeEnabled/enable/disable/checkForceMode`、`shadow.ts ShadowReport` | 受控异常降级记录 by/reason；影子校验 | 继承；不可混同主动暂停、服务停止，不能绕过业务校验 |
| DailyTargets、每日清单、needsGmailCheck、到期提醒、reconciliation | 工作目标、待办、恢复依据；没有产品级全局暂停、cron、看门狗 | 继承；新增全局主动暂停恢复、触发、唤醒及必要进程恢复 |

三层防重零回退：事件级幂等、活动级租约恢复、投递级防重。Heartbeat/Agent Pulse/Receipt 职责独立，工具钩子仅活动证据，不凭超时判业务失败。参数只是旧基线，不是 2.0 冻结参数。测试资产：run-daemon/heartbeat/force-mode/daemon/activity-lifecycle/lifecycle-audit/write-boundary/console/cli。

### D21 产品管理与功能边界

| 资产/证据 | 现有行为及边界 | 裁决 |
|---|---|---|
| SettingsView；`app/api/settings/muse/route.ts` MUSE_SETTINGS_CHANGED → publishEvent → daemon → `lib/engine/muse-settings.ts` | 事务写 muse-settings.json，git 标记；配置分散 | 继承事件化设置与测试，统一入口不要求统一物理存储或统一事件 |
| scripts/muse-hatch.ts、muse-start.ts、muse-hook.ts、integrations/muse | executor Skill/observer hooks，撤销接入不删业务历史 | 继承，降低耦合；不建通用插件 |
| `initializeWorkspace`、package.json dev/start/engine | 初始化文件、现有启动脚本；无统一启动/安装/升级 | 继承，整合启停及状态、补齐安装升级 |
| `backupData`、journal/git | 写前备份，事务日志，缺用户级备份恢复/导入导出 | 继承，补用户级备份恢复、数据导出迁移 |
| `console-protection.ts checkConsoleOrigin/getConsoleToken/validConsoleToken`、`publication-privacy.ts publicationFindings`、privacy:check、SECURITY | 本地令牌+Origin、隐私扫描、默认不暴露公网、秘密标签过滤 | 继承；敏感凭证隔离、脱敏诊断、发布隐私扫描 |
| Engine 页、Heartbeat、validate-data、reconciliation、changelog | 健康、活动、对账、审计；无统一诊断导出 | 继承，整合可理解状态/诊断与脱敏导出 |

测试资产：muse-settings、console-protection、publication-privacy(-cli) 及相关 Engine/API 测试。不建独立配置中心、备份服务、监控平台或平行启动器。

## 3. 四类最终资产清单（D12–D21）

以下四类是产品级设计裁决，新增能力的实现及阶段划分留后续技术设计，不是已编码功能或删除授权。

| 节点 | 继承 | 优化 | 新增 | 精简／不建设 |
|---|---|---|---|---|
| D12–13 | 原流水线、Engine 单写、代码和测试 | 解耦特定 Agent/个人环境 | 完整闭环、12 个逻辑模块 | 不推倒重来；不强制模块映射物理服务；不依赖 Bridge |
| D14 | Profile/Knowledge/DailyTargets | 个人资料结构扩展、多来源导入核实；事实权威来源 | 结构化求职目标 | 不改变 DailyTargets 数量语义 |
| D15 | Job 五态/conclusion、findDuplicateJobs、applyScreeningUpdate、applyDiscovered、DISCOVERED/SCREENED、证据、统计、Skill、测试 | 结构化 JD/薪资、URL 规范化、跨渠道去重、匹配结果及有效性 | 不预先新建独立引擎 | 独立算法匹配/爬虫/复杂评分/平行写入；新增岗位态暂缓 |
| D16 | ResumeBlock、版本、证据校验、哈希、事务提升、已投冻结、selected 分离、preflight | 版本比较、内容提取、ATS 检查、质量复查及导入核实 | 沿既有链路补齐缺失能力 | 不重建构件库；独立简历生成/语义去重/质量评分引擎不建 |
| D17 | 用户审批、计算式计划批准、答案来源、Attempt/Checkpoint/Proof、幂等、事务记账及对账 | 既有 authorizationBasis、安全门禁及未知核查 | 批量/条件授权、范围、期限、额度、撤销、追溯 | 平行授权投递系统不建；不简单删除 standing 限制 |
| D18 | AppStage/FOLLOWUP_RECEIVED/Application、提醒、Gmail Skill/邮件证据、funnelBy、QUIRK_LEARNED、Knowledge、Agent 原生 Gmail、Engine 单写 | Offer 决策提醒、结果趋势、真实性/不确定性 | 多轮面试/Offer 条款/拒绝原因/沟通记录/邮件关联；专用邮箱配置、唯一标识、增量记录、证据追溯及隐私隔离 | 不建 CRM/邮件客户端/策略分析/经验管理/独立会议系统；不提前建 OAuth/IMAP/邮件服务器/邮件分类引擎/调度器 |
| D19 | Profile/Knowledge/ResumeBlock/Quirks/Agent Context/digest/Receipt、知识更新/重读、AGENT_WAITING、backupData/历史删除校验 | 权威来源、按依赖校验 validateContextReference/buildExecutionContext、来源/冲突/有效性、历史知识边界、Quirks 失效 | 用户个人知识删除另行设计 | 独立同步/冲突引擎/向量库/知识图谱/复杂版本系统、Quirks 计数、扩大 HISTORY_FILES 不批准 |
| D20 | runDaemonLoop/Heartbeat/Lock/commitFiles、Agent Run/AGENT_ACTIVITY、BusinessStage/waiting、Receipt/对账、scripts/engine.ts、DailyTargets/每日清单/needsGmailCheck/提醒、单事件异常隔离、事件幂等/活动租约/投递防重、force-mode/ShadowReport、pendingTasks/freshRuntimeCount/preflightApplicationSubmitted、publishEvent→inbox→daemon→Receipt | 工作优先级、长任务恢复，职责分离 | 主动触发、Agent 唤醒、全局主动暂停恢复、进程异常恢复、可选自启 | 不建独立队列/看门狗/分布式调度/复杂状态机/平行启动器、平行幂等/租约/投递防重；force-mode 不混用暂停 |
| D21 | Settings、MUSE_SETTINGS_CHANGED、接入脚本/Skill/撤销、initializeWorkspace、backupData/journal/git、console-protection、publicationFindings、Heartbeat、validate-data、reconciliation、changelog | Settings 整合、统一启停状态/诊断、敏感凭证隔离 | 用户级备份恢复、数据导出迁移、安装升级、脱敏诊断导出 | 独立配置中心、备份服务、监控平台、平行启动器不建 |

## 4. 零回退验收基线

68 个已有测试文件随对应模块评估继承，是资产与回归基线，不代表已通过 2.0 运行验收。不得仅凭新增测试通过认定无回退。后续研发每项按任务先行、冻结设计、实际 diff、全量回归及受影响场景实测执行；涉及原能力变化须证据与裁决。重点：

1. 事实真实性、状态保护、用户授权、表单答案来源、已投简历冻结和证据校验。
2. 单一 Engine 写入、锁、journal/backup、异内容同 ID 冲突、事务记账、Receipt 证明、对账、三层防重。
3. 结果未知不盲重投，局部异常不阻塞其他工作；活动和心跳不代替业务证明。
4. 知识归档、版本/来源/上下文、隐私与凭证隔离、发布扫描、本地默认访问、用户数据保全。
5. 继续复用方法及测试，禁止平行实现；新增能力需专项验收。未实测参数不作承诺。

## 5. 本任务验收边界

d01 只读盘点覆盖 D14–D21；d02 四类资产清单经审查并补齐；d03 产品裁决 D12–D21 共 159 项全部冻结；d04 正式需求、清单、SVG 随 PR 提交、合并及回读证据完成后由任务账本核验。此文档不宣称账本已更新或业务代码已验收。不编码、不迁移、不部署、不改旧仓库及 Bridge，不提前建下一阶段任务。
