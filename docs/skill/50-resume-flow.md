# 简历流程

## 读取与冻结

resumes.json 是只读构件库，kind 包括 skill / project / summary / experience / education，并保留来源。按岗位使用已核实经历，不编造事实。新版本名用芝加哥日期与四位年份 vYYYYMMDD-<jobId>；旧年份错误不自动迁移。
已投递引用的版本与 PDF 冻结。推荐 selected 与用户本次批准分开，修改内容创建新版本。重生成只由用户在聊天明确发令，不自动检查或重生成。

## 新 PDF 的唯一入口

1. 在 data/inbox/evidence/<name>.pdf 提交完整文件；使用临时文件写完后原子发布。文件须是普通 PDF，头为 %PDF-，不超过 25 MiB，不使用链接或越界路径。
2. 定制提交 TAILORED，payload 包含 jobId、resumeVersion、file（上述 inbox 相对路径），可选 note。
3. 导入提交 RESUME_IMPORTED，payload 包含 version、file，可选 jobId / note / blocks；这是高审批事件，等待用户控制台批准。
4. Engine 在事务中验证并提升为 data/resume-files/<taskId>.pdf，再注册版本；目标已存在时拒绝覆盖。原 inbox 证据保留。
5. 读取 Receipt 及正式 resume-versions.json 确认注册和 file 路径；未提交成功、被拒或缺文件时不能宣称已可投递。

导入可附带可选 blocks（用户核实过的构件，含真实 source），与 PDF 同事务写入 resumes.json；缺省保持原行为。不自动变更 selected。定制可记录可选 baseVersion（真实来源版本，来源未知允许省略、不阻塞定制）与 note 修改/复查摘要。

事件格式、幂等与恢复见 [inbox-contract.md](inbox-contract.md)。有效投递授权范围内可选用已注册合适版本；PDF 生成或注册不等于投递授权。

智能定制与复查：依据岗位与真实资料调整简历，检查事实一致性、关键词覆盖、ATS 可读性与隐私，不复杂打分；Agent 自主完成初稿及优化，仅关键个人事实无法核实时合并询问；已有正式版本不得擅自覆盖，定制时记录真实 baseVersion 与 note 修改/复查摘要。
