# JobPipe 2.0 · 技术资产、实施与零回退基线

任务：JOBPIPE-2-0004｜2027-01-02｜产品裁决：Murphy｜只读核查：Muse｜设计/审查：GPT

适用 [D22–D31 技术架构](04-technical-architecture.md) 与 [D12–D21 资产盘点](../product/03-asset-inventory.md)。本文件归档核查事实、实际缺口、复用及后续验收要求，不是编码、迁移、部署授权或已运行验收声明。R01–R10 零回退原则全生命周期适用；下文专项按主题列出，不重新分配原 R 编号。

## 1. 正式核查与现有技术基础

Muse 只读报告基线 1.0 `1d739fc`，258 个跟踪文件（lib 141、app 38、components 26、docs 16、integrations 12、scripts 9），68 个测试文件；14 页面路由、20 API route、16 View、Engine 约 60 文件。React 19.3、vinext 1.4、Vite 8、TypeScript 5.9、Zod 4、lucide-react，ESM、MIT。仅作为原项目资产证据，不代表对 2.0 版本升级或替换的单独授权。

旧工作区已有未提交 ActivityView、未跟踪 rejections route、ActivitySandbox、three.min.js 等，盘点按正式 HEAD；不覆盖、清理或纳入正式能力。真实用户资料、简历及凭证未读取或迁移；data 目录计数 40 项，跟踪 0。GPT 对照 Muse 的代码/方法级报告和用户裁决审查，未独立运行 1.0 或 2.0 测试。

## 2. 按节点的技术证据与方法级裁决

| 节点 | 1.0 方法、文件或技术契约 | 现有能力/缺口 | 继承与验收方向 |
|---|---|---|---|
| D22 | package.json、lib、app、components、scripts、docs/skill、integrations/muse | TypeScript/React/Zod/Vite/vinext、Vitest、Engine 及 Muse/Hatch；生产和跨平台打包待验证 | 继承主体及测试；不重写 Rust、不加 NATS/微服务。重大替换需证据裁决 |
| D23 | app API、lib 读模型、lib/agent/publish.ts publishEvent、lib/knowledge-inbox.ts enqueueKnowledge、runDaemonLoop、daemon、commitFiles、Receipt | Web 无查见核心业务直接写入；事件上传至 inbox；Engine 唯一写方；Web/Engine/Agent 子进程；无产品端 Playwright/Puppeteer/Chromium/IMAP/OAuth 客户端 | 保留事件式单写及读模型；不建平行 API/写层；进程边界由实际交付验证 |
| D24 | lib/datafiles.ts、lib/engine/schema.ts、lib/jobs.ts、lib/ledger.ts、pipeline、funnelBy | JSON 信封 version/updatedAt，CSV，PDF，内存过滤聚合；ID/引用校验；无数据库、无正式 schema migration；当前单用户未见必须换库证据 | 继承数据与约束；结构确有变化才最小迁移；不引入 SQLite/新访问层 |
| D24 | storage.ts、muse-live.ts、lock.ts withEngineLock、commitFiles、backupData、journal、git、validate-data、reconciliation | 原子文件写、单写锁、备份/journal/对账、archive；目录 fsync 与覆盖 rename、PID、权限、崩溃一致性需 Windows 实测 | 继承；路径/path.join 仅修实际缺口；不得简单吞掉持久性错误；不以跨平台 API 推定通过 |
| D25 | scripts/muse-hatch.ts、muse-start.ts、muse-hook.ts、integrations/muse/hatch/jobpipe_executor、skill.yaml、jobpipe.py、jobpipe-observer/.muse-plugin 与 event-0..6 hooks、SettingsView revoke | 继承 executor/observer 及撤销；Muse 特有插件格式与探测、Python 辅助；无通用 Agent API，Windows 原生能力未验证 | 通用 Skill 单一权威来源、最薄接入；撤销保留数据；优先实测原生工具，不预开发通用平台 |
| D25 | docs/skill/00–70、inbox-contract、readKnowledge/searchKnowledge、AGENT_CONTEXT_REQUESTED、applyAgentContextRequested、validateContextReference、buildExecutionContext、digest、Receipt | 快照、版本/规则检查、knowledgeVersion 变化旧快照失效；Profile/Quirks 等依赖需按实际完善；无自动会话重建 | 按实际依赖校验，无关变更不阻塞；Context 派生非授权；恢复而非重读全聊天 |
| D26 | pendingTasks、freshRuntimeCount、AGENT_WAITING、decision-waiting、USER_DECIDED、PLAN_RECORDED、authorizationBasis、preflightApplicationSubmitted | 现有待办排序/等待闭环、审批证据、计算式计划批准/来源校验；batch-authorization 仅引用类型、standing approval 禁止 | 扩展有效授权生命周期；可执行岗位优先；用户答复长期价值才沉淀；不建立平行队列、表单/授权系统 |
| D26 | applyAttemptRecorded/applyAttemptResolved、checkpointSetHashOf、application-proof.ts、APPLICATION_SUBMITTED、ledger、Receipt、reconciliation | 唯一 open attempt，绑定计划/检查点，unknown 及升级处理，幂等消费，事务记账、证据证明 | 继续核查未知、禁止盲重投；同站账号异常只隔离受影响范围；其他岗位持续执行 |
| D27 | runDaemonLoop、heartbeat.ts、lib/agent/run.ts、schema AGENT_ACTIVITY、inbox-contract、pendingTasks、DailyTargets、needsGmailCheck、提醒、force-mode、ShadowReport | 原有轮询 inbox/心跳、Pulse/租约、重启 runId/restartOf；无产品主动唤醒、Agent Busy 判定或自动会话重建 | 原生唤醒优先、必要时最小扩展现有循环；暂停/授权撤销/服务停止/异常降级独立；不阻塞正常事件 |
| D28 | app 14 route → components/App.tsx initialView、Sidebar、loadFullSnapshotData、usePipeline、Dashboard/DetailDrawer/TaskList/ReminderCard/ReconciliationNotice、各 View、table-styles.ts、lib/polling.ts | 快照注入、fetch no-store、串行轮询及 abort；无强实时需求；历史页面含技术信息；Windows 浏览器实机未验 | 7 逻辑导航、集中待办、原有能力可达，适度减少刷新；不独立数据层、不渲染仿真成果 |
| D29 | console-protection.ts checkConsoleOrigin/getConsoleToken/validConsoleToken、SECURITY.md | Muse 核查 18 个 API 目录仅 3 个有该覆盖（settings/muse、console-token、decisions）；knowledge/waiting/deletions 等写路径有缺口 | 复用现有方法补齐敏感读取与写入保护；本地默认 loopback；不新增平行认证 |
| D29 | execution-context.ts secret/credential/password 标签/敏感模式、publication-privacy.ts publicationFindings、privacy:check/history | 产品不持有凭证，非秘密 vault 引用可存；发布扫描 GitHub/AWS/私钥模式，备份明文依赖系统权限 | 跨平台安全凭证，默认排除秘密于 prompt、日志、诊断/备份/迁移；验证数据权限及用户控制 |
| D29 | backupData、journal、history-deletion.ts deleteAuthorizedHistory/HISTORY_FILES、sha256；HelpView / markdown.ts；resume-evidence.ts | 有写前备份，无用户级恢复/加密备份入口；白名单 activity/applications/ledger；Help markdown 先转义；PDF 入口头/大小/禁链接，外部链接/附件无统一层 | 独立设计个人知识删除而非扩白名单；安全渲染、必要链接/文件校验、Skill外部内容边界；不建独立安全/备份服务 |
| D30 | npm run dev/start、scripts/engine.ts、muse/muse:cli、vite build、vinext start、check、pnpm-lock.yaml、CI workflow | 分散入口、dist/.next 非独立安装包；Node engines ^22.18.0 || >=24.0.0；Git 运行时 spawnSync 标记/初始化，Python executor helper 与 funnel.py 非核心 Engine；无统一启停/升级/守护 | 可重复生产构建，最薄启动管理，既有运行入口不变；必要依赖随交付并验证许可和能力；不要求普通用户手工配 Node/Git/Python；不静默丢审计 |
| D31 | 上述全部、68 测试文件、Git 历史及已冻结设计 | 各模块证据已归档；没有 2.0 实机通过证据，Windows 尚未实测 | 任务先行、分阶段回归、实际 diff、专项/全量与实机验收；未归档前不研发 |

说明：旧版 runDaemonLoop 轮询 2s、心跳 5s、Agent pulse 60s、活动 lease 默认 5min、Attempt uncertain 30min 等只是 1.0 报告参数，非 2.0 固定参数。Web ReminderCard 5s、ActivityView 10s+1s 时钟等刷新也非 2.0 固定指标。实际 cadence 按需求与实测选择，不追求实时。

## 3. 四类技术资产最终清单

| 范围 | 裁决 |
|---|---|
| 继承 | TypeScript/React/Zod，vinext/Vite 优先验证；Engine 唯一业务写方、publishEvent→inbox→daemon→Receipt，Lock/commitFiles/backupData/journal/git、Heartbeat、三层防重（事件幂等/活动租约/投递防重），pendingTasks/freshRuntimeCount/preflightApplicationSubmitted、force-mode/ShadowReport、单事件异常隔离/对账；Profile/Knowledge/ResumeBlock/Quirks/Agent Context 快照/digest；Job 状态、Attempt/Checkpoint/Proof、USER_DECIDED/PLAN_RECORDED、AppStage/FOLLOWUP_RECEIVED/funnelBy；console-protection/publicationFindings、事件化设置 MUSE_SETTINGS_CHANGED；现有 Skill、Muse executor/observer、接入撤销、Web 读模型/组件/轮询；68 个已有测试文件随模块继承 |
| 优化 | Profile/导入核实、简历比较/内容提取/ATS/质量复查、结构化 JD/薪资、URL 规范化/跨渠道去重/有效性、Agent 匹配结果；权威知识来源、validateContextReference/buildExecutionContext 按实际依赖、来源冲突/有效性/归档与 Quirks 失效；pendingTasks 优先级、局部等待/长任务恢复；console token 覆盖敏感读写、外部输入安全、凭证隔离、脱敏诊断；UI 导航与组件复用、轻量刷新；跨平台 path/rename/fsync/锁 PID 实测后最小修复，Git 缺失明确处理；复用 scripts/engine.ts、统一设置/启停/诊断、锁文件可重复构建 |
| 新增 | 结构化求职目标（不改变 DailyTargets）；授权范围/期限/额度/撤销/追溯、批量/条件授权（扩展 authorizationBasis）；专用求职邮箱配置/唯一 ID/增量记录/证据追溯及隐私隔离；可验证的本地浏览器会话/凭证接入与人工接管恢复（优先 Agent 原生）；多轮面试、Offer 条款及决策期提醒、拒绝原因、沟通记录、邮件关联、趋势分析；主动触发/Agent 唤醒、全局主动暂停恢复及必要进程恢复/可选自启；个人知识删除另行设计；用户级备份恢复/数据导出迁移、跨平台安装升级及诊断导出 |
| 精简/不建设 | 不整体重写、不使用 Bridge 运行依赖/NATS/AX/Rust 重写/高频巡检；不建微服务、数据库（无实际问题不引入 SQLite）、独立匹配/爬虫/复杂评分、独立简历生成/语义去重/质量评分、额外表单引擎或平行写入/授权/投递系统；不建 CRM/邮件客户端/独立 OAuth/IMAP/服务器/邮件分类及调度、独立知识同步/冲突检测/向量库/复杂全局版本；不新增独立任务队列/看门狗/分布式调度/复杂状态机/平行 launcher、幂等/租约/投递防重服务；不建独立配置中心/备份服务/监控平台/安全服务/自动升级平台；不强制 Electron、Docker 或云部署 |

新增能力及优化必须通过独立任务冻结方法与验收，清单不授权整体重构、变更模型、提前设计未确认技术细节或删除旧功能。

## 4. 跨平台未验证能力及专项回归矩阵

| 范围 | 当前证据 | 后续必须提供的验收证据 |
|---|---|---|
| Windows 完整运行 | 未验证；Mac 为原实际环境 | 真实 Windows 安装、启动、打开工作台、Engine 事件全链与停止；macOS 同样正式验收 |
| Muse 能力 | Mac 有原接入、Gmail Skill 使用路径；持久浏览器/凭证专项未验；Windows 原生能力未验证 | 双平台实际 Skill 安装/调用/撤销、邮箱授权/确认/增量、浏览器会话/账号安全、所需工具可用性，缺失明确降级；若 Windows 不满足，基于证据裁决最薄备用 Agent |
| 触发/会话 | 1.0 无主动唤醒/Agent Busy 原生检测/自动会话重建；Bridge PM 催办不证明原生能力 | 原生定时/唤醒/空闲识别及恢复实测；若不足最小改造、有限唤醒不干扰正在工作、不阻塞事件处理 |
| 文件系统 | path.join/resolve 主体、锁文件、fsync/rename；Windows 目录 fsync/PID/覆盖语义待验证 | 中文/Unicode/空格路径，编码与换行、锁竞争/陈旧锁恢复、写入时终止/重启、恢复对账；不得凭容错吞错误认定持久化 |
| Git / Node / Python | Node engines 约束、Git 运行时依赖、Python 对核心非必需 | 隔离干净机器、可重复构建/包内容、依赖可用且不用用户手动配置；若审计降级需先获裁决；Agent helper 实际验证 |
| Web | 现有标准 API、无浏览器专有分支；Windows 浏览器未验证 | Windows Edge/Chrome、macOS Chrome 或正式选择的主流浏览器实际运行；响应式、刷新取消、人工待办、原能力可达；具体支持矩阵以实测记录为准 |
| 安全及隐私 | Origin/token 覆盖缺口、备份明文、隐私扫描 | 敏感读写拒绝未授权、loopback、外部内容不越权、凭证不进入知识/日志/导出、备份权限、虚构数据发布扫描 |
| 数据升级与迁移 | 文件版信封、备份/journal、无正式迁移机制 | 旧数据读取、结构迁移（仅需要时）、备份、升级失败恢复、双平台导入导出、一致性与历史保全 |

## 5. 业务零回退及 2.0 专项验收

| 验收主题 | 方法/基线 | 应证明的实际结果 |
|---|---|---|
| 1.0 继承 | 68 现有测试文件；package check、typecheck/test/build/privacy:check | 在隔离清洁环境建立真实完整结果及已知失败基线；复用相关测试、全量回归，任何退化须裁决 |
| 资料、岗位、简历 | Profile/ResumeBlock/Knowledge、findDuplicateJobs/applyScreeningUpdate、resume-evidence、已投版本冻结 | 事实不虚构、目标数量不混用、岗位去重与状态保护、简历证据安全和投递历史不被覆盖 |
| 自主表单和账号 | Agent、Skill、答案来源、合法会话、专用邮箱、已有安全工具 | 经授权从注册/登录到填表、确认/重置按适用流程，复用已确认答案，不频繁打扰；本人验证正常接管 |
| 审批与投递 | USER_DECIDED/PLAN_RECORDED/authorizationBasis/preflight、checkpoint | 默认自动投递关闭；单次/批量/条件范围、期限、额度、撤销、个人事实与承诺安全；不绕过 standing 安全限制 |
| 单岗位异常隔离 | AGENT_WAITING/pendingTasks，单事件异常隔离 | A 因未知事实/验证/站点失败暂停，B/C 继续；UI 真实待办，用户完成后按真实进度恢复；共用站点异常仅隔离受影响岗位 |
| 三层防重 | 事件 taskId/hash、活动 lease/restartOf、唯一 open attempt/checkpoint/proof/Receipt | 重复事件幂等/异内容冲突，迟到活动不复活，未知先核查不盲重投；实际证据成功才入账 |
| 主动工作 | pendingTasks/Context/Heartbeat/Pulse/Receipt/force-mode/ShadowReport | 用户离开可适当继续、有限唤醒、正常工作不打扰，暂停主动工作不影响用户手动操作，撤回授权与停止服务独立；重启不伪造结果 |
| 邮箱及结果 | Gmail Skill/FOLLOWUP_RECEIVED/Application/ledger/funnelBy/QUIRK_LEARNED | 邮件去重/增量/来源关联，已读不等于处理，Receipt 后业务完成；面试、拒信、Offer 提醒/决策、统计口径；邮箱异常其他独立业务继续 |
| 知识恢复与进化 | Agent Context/digest/version、Knowledge/Quirks、waiting、SKILL_REVISED | 恢复真实上下文、不重复已完工作，归档与有效性、来源核实、相关依赖校验；不擅自改目标/授权或产品规则 |
| 安全、数据、升级 | console-protection、publicationFindings、backupData/journal、history-deletion | 本地访问、最小授权、备份恢复/删除、脱敏诊断、凭证隔离、用户数据与代码分离、跨平台安装升级不破坏历史 |

任何实机招聘申请必须有用户明确的有效授权；研发用虚构或隔离测试数据，避免未经授权的真实投递。每个专项记录实际平台、版本、场景、步骤、证据、结果与未通过事项。不得以示例数据、单测通过、逻辑推断或 Bridge 的验收代替 JobPipe 实测。

## 6. 研发阶段与管理

| 阶段 | 目标和进入下一阶段的证据 |
|---|---|
| 01 1.0 继承基线 | 在新仓库按正式任务复用许可/代码/测试，不携带用户数据或现有未确认改动；锁定真实基线，核查差异 |
| 02 跨平台与运行基础 | 尽早验证 Windows/macOS 运行、可重复构建、文件事务、Agent 接入及简单独立使用；实际阻塞先裁决 |
| 03 个人知识与自主投递 | 结构化目标、材料、表单/答案复用、授权、账号管理、结果证明 |
| 04 持续工作 | 轻量触发、Context 恢复、局部等待/恢复、防重与异常隔离 |
| 05 邮件和结果闭环 | 专用邮箱增量、面试、Offer、沟通、结果反馈 |
| 06 产品体验与交付 | 工作台/集中待办、设置、备份/迁移、安装升级与双平台完整验收 |

只定义路线，不提前创建任务或承诺工期。任务先行：登记→DoR 满足→唯一当前任务 InProgress 回读→GPT 方法级设计冻结→Muse 最小改造/测试/PR→GPT 核对实际 diff、复用与安全→专项及全量、受影响实机回归→合并/必要部署/完成 DoD→账本回读、清空当前任务。未授权的变更先提出证据，不得擅自改变冻结设计。阶段结束后下一任务仍需正式登记。

## 7. 本次归档验收

核查证据来自 Muse，214 项用户裁决已确认；正式设计主文、执行/资产基线与 SVG 提交、PR 审查、合并、内容回读后方可由账本结项。阶段归档不表示旧基线测试运行、2.0 业务代码或 Windows 实测通过，不编码、不迁移、不部署、不改旧仓库及 Bridge，不提前创建研发实施任务。
