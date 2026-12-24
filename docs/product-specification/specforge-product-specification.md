# SpecForge Product Specification

> Status: ACTIVE / AUTHORITATIVE
>
> Specification ID: SPS-1.0
>
> Product release version: 1.0.47
>
> Product version epoch: 1
>
> Effective date: 2026-10-11
>
> Authority registry: docs/product-specification/authority-registry.md
>
> Product owner: SpecForge 产品负责人
>
> Initial establishing baseline: main@5204a1611d9a1f02f96da637e6ec1c2acd35a8d0

## 0. 文档性质

本文件是 SpecForge 当前唯一产品规格，统一定义当前产品目标、边界、总体架构、核心治理模型、运行生命周期、持久化模型、OpenCode 集成、CLI、安装部署、发布治理和验收标准。

本文件吸收经产品负责人裁决的有效内容。旧 fused standard、v1.3、Kiro specs、design、implementation、README、代码和测试均不得与本文件并列成为产品权威。

本规格描述“产品现在应当是什么”。当前代码与本规格不一致时，差异属于 conformance gap，而不是新的产品需求来源。

## 0.1 产品版本合同

1. 当前 SpecForge 开启独立的新产品版本纪元，首个正式产品版本为 `1.0.0`。这不是旧 V6 产品线的延续声明，也不承诺兼容旧版本。
2. 根 `package.json#version` 是产品版本的唯一实现身份；当前 workspace packages 采用固定版本策略，必须与根产品版本一致。
3. 新产品 Git Tag 固定使用 `specforge-v<semver>`。既有 `v*` Tag 是历史证据，必须保留，但不参与新纪元版本排序或当前产品身份判断。
4. 当前稳定 release identity 为 `specforge-current`。它标识当前发布通道，不等于产品 SemVer；发布清单中的产品版本必须来自根 `package.json#version`。
5. schemaVersion、HTTP/API 协议版本、事件格式版本、工作流格式版本和 SPS Specification ID 都是独立技术合同版本，不随产品版本机械重排。
6. 当前实现、发布脚本、安装器和面向用户的当前说明不得继续把 V6 或 V3.5 当作产品品牌。ADR、迁移脚本、Derived-From、旧测试与报告中的旧版本引用按历史证据保留。

---

# 1. 产品目标与边界

## 1.1 产品目标

SpecForge 是面向 AI 编程与规格驱动开发的治理运行时。它的目标不是单纯生成 Markdown，而是保证项目变更经过可追踪、可审计、可恢复的受控链路。

核心闭环为：

~~~text
User Request
  ↓
Work Item
  ↓
Impact / Classification
  ↓
Candidate
  ↓
Gate
  ↓
User Decision
  ↓
Merge
  ↓
Implementation Permission
  ↓
Implementation
  ↓
Verification / Evidence
  ↓
Close
~~~

必须满足：

- 正式 Project Spec 只能经受控 Candidate → Gate → Decision → Merge 更新。
- 代码写入只能在明确授权范围内发生。
- 工作流状态只能经 Runtime 受控状态入口推进。
- 证据、审计与 Trace 必须能够解释“为什么允许这次变化”。
- 失败、HardStop 和中断必须可诊断、可恢复，不能通过手改权威文件绕过。

## 1.2 当前产品范围

当前产品由以下能力组成。

### Runtime Core

- Daemon Core
- Workflow Runtime
- Permission / Write Guard control
- Configuration
- Observability contracts and diagnostics

### Product Governance

- Project Spec
- Work Item
- Classification / Impact Analysis
- Candidate
- Gate
- User Decision
- Merge
- Code Permission
- Changed Files Audit
- Verification / Evidence / Trace
- HardStop / controlled recovery
- Close Gate
- Persistent schema validation

### OpenCode Integration

- First-party Thin Plugin
- OpenCode Adapter as required target architecture

### User / Automation Interface

- CLI
- Daemon HTTP / SSE runtime contract

### Platform / Delivery

- Types / shared neutral contracts
- Host Profile
- Service Management
- Version Unification
- User-level Installer

### Release Governance

- Scope Gate
- release manifest / release precheck
- build/install-set verification

## 1.3 当前明确不属于产品范围

以下能力不得进入当前 release scope、installer、runtime registry、正式 exports 或验收要求，除非以后由产品负责人重新提升：

- Migration product module
- OpenClaw integration
- Multimodal
- Self-Healing
- third-party Plugin Loader / runtime plugin ecosystem
- full v1.3 multi-view Project Spec
- project/views/**
- ADR Detail files under project/decisions/**
- ATAM / DDD / SRE / service catalog / architecture evolution specialist views

未来设计保存在 docs/roadmap/future-capability-registry.md。

---

# 2. 总体架构

## 2.1 运行拓扑

当前目标拓扑为：

~~~text
                    ┌─────────────────────┐
                    │       User          │
                    └──────────┬──────────┘
                               │
                 ┌─────────────┴─────────────┐
                 │                           │
            OpenCode                        CLI
                 │                           │
          First-party Thin Plugin            │
                 │                           │
                 └──── HTTP/SSE + Auth ─────┘
                               │
                         ┌─────▼─────┐
                         │  Daemon   │
                         └─────┬─────┘
             ┌─────────────────┼──────────────────┐
             │                 │                  │
      Workflow Runtime   Permission/Guard   Configuration/
             │                 │            Observability
             └─────────────────┼──────────────────┘
                               │
                     neutral LLM Kernel contract
                               │
                       OpenCode Adapter
                               │
                            OpenCode
~~~

Scope Gate 位于发布/构建治理链，不位于业务 Runtime 主链。

## 2.2 依赖方向

必须遵守：

- Daemon 是 Runtime Host、网络/API 边界、project context owner 和状态持久化 owner。
- Workflow Runtime 负责 workflow 定义、工作流编排和 Gate/阶段语义，不拥有 Daemon 进程、网络或持久化路径。
- Workflow Runtime 不得反向依赖 Daemon 的具体实现。
- Permission Engine 负责授权/拒绝决策；Daemon / Tool boundary 负责执行和 fail-closed enforcement。
- Write Guard 是统一写入控制机制，不建立第二套权限事实源。
- Observability 不得拥有第二套 workflow state WAL。
- OpenCode-specific 概念只能在 Thin Plugin / OpenCode Adapter 边界存在，不得泄漏为 Project Spec 或 Runtime state 的核心概念。
- Scope Gate 不定义业务产品范围，只验证已经批准的 release set。

---

# 3. 产品权威与项目事实模型

## 3.1 仓库级产品权威

仓库级产品需求和架构权威仅为本 Product Specification。

代码、测试和报告只能证明实现情况，不能反向改变产品范围。

## 3.2 被管理项目的长期规格权威

每个被 SpecForge 管理的项目，其长期正式规格位于：

~~~text
<project>/.specforge/project/
~~~

Work Item 是变化事务，不是长期 Project Spec 的第二事实源。

## 3.3 Runtime 状态权威

每个 Project Context 的 workflow state 使用 event-sourced 模型：

~~~text
events.jsonl
  ↓ replay
StateManager in-memory state
  ↓ checkpoint/projection
state.json
~~~

规范：

- events.jsonl 是持久化状态事实源。
- StateManager 内存状态是运行期间的 authoritative live state。
- state.json 是可重建 checkpoint / projection，不是独立事实源。
- work_item.json 是 metadata，不保存 authoritative workflow state。
- gate_summary、user_decision、merge_report、verification_report、close report 是阶段证据，不是状态事实源。
- 不再存在 runtime/wal.jsonl 作为第二事件文件名。
- Daemon-global workflow state 已废止；状态必须绑定真实 Project Context。

事件归档不得丢弃重放所需的历史。由 WAL owner 轮转产生的 `events-*.jsonl.bak` 是同一追加历史的只读分段，必须与当前 `events.jsonl` 一起按完整顺序验证并重放，不是第二套状态源。不得按固定份数删除仍被重放依赖的段；缺段、重复、损坏或未知结构必须在状态、配置激活或后续事件写入前失败关闭。每次消费都执行结构检查，不能只在启动时校验。已有 checkpoint 或内存游标证明历史曾存在时，事件缺失不能被当作新项目；这些见证只用于拒绝不完整历史，不得用于补造事件。完整历史可以重建丢失或落后的投影。

## 3.6 同路径封存项目恢复

项目文件及 Git 元数据缺失时，Recovery owner 可通过经过 daemon 身份认证的操作者入口 `POST /api/v1/recovery/project-archive/restore` 恢复原项目。此入口不是 Agent Tool，不授予 Agent 任意真相源写权限。请求必须绑定操作者明确接受归档恢复和最小 Git 元数据重建的原话、封存归档原始字节 SHA-256、归档中的原路径与完整原提交 ID；不得从当前目录、分支名或快照状态推测身份。受支持的输入为带 `project` 和逐文件 `path/size/sha256/bytes_base64` 的完整非 Git 文件归档，以及原路径保留的完整可验证松散 Git 对象图。外部 runtime 存储、缺对象、旧分支和旧索引恢复不在此合同内，必须失败关闭。

恢复前必须拒绝活动或缓存中的项目、并发恢复、路径穿越、平台别名/大小写碰撞、链接/硬链接、损坏归档、冲突现场或不一致事件历史。目标现存非 Git 文件只能缺失或与归档逐字节一致；目标 Git 残留只能包含经对象身份复核的松散对象。恢复必须保留不可变计划、现场清单、原 Git 对象和分步审计，先在同卷隔离目录生成并复核全部归档文件，通过正式 StateManager 只读重放检查完整历史及投影见证，再由 Git 重建 detached HEAD 和索引。重建不得改写归档文件或声称还原旧分支、配置、索引字节。

发布必须先重新核对现场，将原残留目录完整保留到隔离位置，再将已验证的完整目录更名到原路径。中断后仅同一哈希绑定计划可恢复；阶段目录、残留目录或目标有漂移时停止，不覆盖后续写入。完成后逐文件、逐对象与 HEAD 复核，正式 StateManager 才能接管；原 Work Item、历史失败、HardStop、审批证据均保留。恢复不创建新 Work Item、不补造事件、不推进工作流、不产生新的 Candidate 批准；后续审批仍须绑定当前 Candidate 的新鲜显式答复。

---

# 4. 文件与目录模型

## 4.1 OpenCode 配置根

OpenCode 配置根解析顺序：

1. OPENCODE_CONFIG_DIR
2. XDG_CONFIG_HOME/opencode
3. <home>/.config/opencode

正式用户级模型：

~~~text
<OpenCode config>/
├── specforge-manifest.json
├── daemon.json
├── agents/                 # SpecForge 管理的具体 agent 文件与其他 OpenCode 内容共存
├── tools/                  # SpecForge 管理的具体 tool 文件与其他 OpenCode 内容共存
├── plugins/                # First-party Thin Plugin
├── skills/                 # SpecForge skills
└── sf-user/
    ├── config/
    │   └── config.json
    ├── runtime/
    │   ├── handshake.json
    │   └── daemon.lock
    ├── projects/
    ├── logs/
    ├── bin/
    ├── lib/
    ├── backups/
    ├── templates/
    └── host-profile.json
~~~

规则：

- 当前代码不得在 ~/.specforge 创建、修改或追加任何文件。
- ~/.specforge 不是当前 runtime、installer、CLI、Host Profile 或 handshake 根。
- specforge-manifest.json 位于 OpenCode config 根，不位于 sf-user。
- daemon.json 位于 OpenCode config 根。
- 用户级目录只承载用户/部署资产，不成为 Project Spec 权威。

D23有限验证的固定运行资产放在`sf-user/bin/verification/{assets.json,node.exe,specforge-verify.exe}`，并绑定同级bin中的`specforged.exe`身份；不可变计划、输入副本、Attempt、可信回执和恢复记录由`sf-user/runtime/verification-owner`拥有。该私有存储不是Project Spec或工作流状态源，不允许Agent通过普通artifact写入。

## 4.2 项目级 .specforge

当前逻辑结构：

~~~text
<project>/.specforge/
├── config/
│   └── project.json
├── project/
│   ├── spec_manifest.json
│   ├── extension_registry.json
│   ├── requirements_index.md
│   ├── design_index.md
│   ├── architecture.md
│   ├── glossary.md
│   ├── decisions.md
│   ├── trace_matrix.md
│   └── modules/
│       └── <MODULE_CODE>/
│           ├── module.json
│           ├── requirements.md
│           ├── design.md
│           └── trace.md
├── work-items/
│   └── <WI-ID>/
└── runtime/                 # personal/local deployment default
    ├── events.jsonl
    ├── state.json
    ├── checkpoints/
    ├── sessions/
    └── logs/
~~~

辅助项目上下文文件可以位于 config/，但只有被正式 Contract 声明的文件才能成为强制项；代码常量、README 或旧模板不得单独把辅助文件升级为产品必需文件。

## 4.3 Project Spec Core

当前 Core 文件只有：

- spec_manifest.json
- extension_registry.json
- requirements_index.md
- design_index.md
- architecture.md
- glossary.md
- decisions.md
- trace_matrix.md
- modules/<MODULE_CODE>/{module.json,requirements.md,design.md,trace.md}

当前不要求：

- domain_model.md
- context_map.md
- crosscutting_concepts.md
- architecture_risks.md
- project/decisions/ADR-*.md
- project/views/**

这些如果未来启用，必须经 Future Capability promotion 重新进入产品规格。

Project Spec Core 的结构与版本必须保持原子一致：

- `spec_manifest.json.project_spec_version` 是当前 Project Spec Version 的权威值；Core 中任何复制该字段的结构化文件都必须在同一次 Atomic Spec Merge 中同步到相同值。
- `extension_registry.json` 存在时，其 `project_spec_version` 必须与 `spec_manifest.json` 完全一致；Post-Merge Gate、Formal Version Gate 与 Close Gate 必须失败关闭版本缺失或不一致，不能把成功的 merge report 当作一致性的替代证据。
- Architecture ID 必须使用 `ARCH-<DOMAIN>-<NNN>`，Data ID 必须使用 `DATA-<DOMAIN>-<NNN>`，Module Design ID 必须使用 `DD-<MODULE_CODE>-<NNN>`；其中 `<DOMAIN>` / `<MODULE_CODE>` 必须为 2 至 12 位、以大写字母开头且其余字符只允许大写字母或数字，`<NNN>` 为三位十进制序号。
- Module Design 的归属由规范 ID 中的 Module 标识与该 Module 自身 Design 中的对象共同确认；其他 Module 文中的引用不得转移归属，也不得补出所属 Module 中缺失的对象。模块枚举顺序不得改变 Contract consumer、Trace 合法性或模块投影的归属判断；真实跨 Module 的 Internal Contract 消费仍必须拒绝。
- D32：上述归属必须由共同模型落实到 Gate、Code Permission、Trace 和实施后审计，不能在 Gate 将外部 DD 引用计为本模块对象、到权限阶段才过滤。普通实现模块须有自己的有效 DD。仅显式 Module Definition `implementation_kind: documentation_context` 可承载无自有 DD 的纯文档交付；未声明默认为普通实现，未知角色拒绝。首期该角色只允许项目内精确的普通 `.md` 文件路径，不允许通配符、目录、治理目录、链接、可执行文件、脚本或配置；不得有自有 DD 定义或内部 Contract。不得通过模块名、需求文档角色、文件后缀或 Agent 声明推断角色。
- D32 纯文档角色不转移 DD 归属、不贡献自己的需求/设计对象或业务实现完成证据；其需求文档须显式采用既有 `requirements_role: reference_context`，不以空正文冒充需求。每个实施文件必须被当前批准且未改动的 Task 精确覆盖；该 Task 的 DD 引用须在同代唯一 owner 的正文中真实存在，并保留 Architecture/Data/Contract 约束闭包。缺引用、缺正文、错误归属、歧义、非法对象或漂移失败关闭。角色及其边界须经原设计 owner 的 Candidate、Gate、明确用户批准和 Atomic Spec Merge 生效；引用设计的模块不会因此获得任何文件写权限。
- 一旦 Architecture、Data Model、Module Definition 或相应 Candidate 声明了正式治理对象，格式错误、对象缺失或治理闭包不完整必须失败关闭；不得因解析结果为空而降级到 compatibility mode。
- compatibility mode 只适用于尚未声明或合并正式 Architecture/Data/Module 治理对象的历史项目；它不能用于掩盖已存在但无法解析的正式规格。

## 4.4 Runtime location abstraction

Personal/local 模式默认将 Project Runtime 放在：

~~~text
<project>/.specforge/runtime/
~~~

集中式部署可以将同一 Project Runtime 合同放在：

~~~text
<OpenCode config>/sf-user/projects/<stable-project-key>/
~~~

`stable-project-key` 必须由目标平台上的规范化绝对项目路径确定；不同项目路径不得因短哈希碰撞共享 WAL 或状态。发现旧式短键目录但无法证明其归属时，必须停止自动读写与迁移，保留历史数据并要求受控恢复，不得静默建立第二个当前状态源。

无论物理位置如何，逻辑文件名和状态语义相同：

- events.jsonl
- state.json
- sessions/
- checkpoints/logs as applicable

物理部署模式不得产生两个同时可写的项目状态事实源。

---

# 5. Configuration Model

## 5.1 四层配置

当前配置模型按优先级从低到高为：

~~~text
builtin
→ user
→ project
→ runtime (CLI/env)
~~~

路径：

- builtin：代码默认值
- user：<OpenCode config>/sf-user/config/config.json
- project：<project>/.specforge/config/project.json
- runtime：CLI 参数和环境变量

要求：

- 同样输入必须得到确定性相同的合并结果。
- 普通标量由高优先级覆盖低优先级。
- object 深度合并。
- array 替换，不隐式拼接。
- project layer 不得定义敏感凭据字段。
- 敏感字段只能来自受信用户级或 runtime 输入。
- Daemon 对配置完成 validation / acceptance 后配置才生效。
- 不允许通过 legacy config path discovery 构造第二套配置来源。

## 5.2 活动 Work Item 配置稳定性

`sf_doctor` 是配置接纳之前可达的只读诊断入口。未初始化、项目配置缺失或损坏时，应返回明确的结构化检查结果和不健康状态，不得把诊断本身变成初始化、配置激活或状态修复。诊断只能校验已有配置与通过状态 owner 只读重放已有历史；不得调用会创建 Runtime 或持久化投影的初始化路径。诊断完成不代表项目健康或治理操作已获准，普通治理工具仍执行完整的配置 acceptance、状态、HardStop 与恢复互斥。

运行时项目 JSON 的受控 producer 是 `sf_project_config`，owner 为 `sf-orchestrator`，提供 read（文档哈希及有效性，不返回原始值）、validate、update、restore。更新/恢复必须绑定当前文档原始字节 SHA-256，先校验四层合并，再原子替换；替换前不可变保存旧文档，以哈希指定恢复来源。活动任务期间仅允许写回与已接受配置内容身份一致的配置；缺失/损坏激活证据不得借恢复绕过。配置管理与 acceptance 使用同一项目串行边界，配置损坏时该管理入口仍可达，HardStop 边界不放宽。用户级凭据不由项目工具管理。所有自动请求归档与错误日志对配置工具只记录固定结构，不保存原始配置正文、任意字段名或解析片段。

配置 reload 不得使已经运行的 Work Item 在中途随机切换治理规则。Runtime 必须对活动 Work Item 使用稳定 configuration snapshot 或等价 activation boundary。

Daemon 的 ProjectManager 负责配置 acceptance：首次接入建立当前有效配置的激活边界，之后在项目 Runtime 目录保存 `configuration-activation.json`（schema `1.0`，仅配置内容 SHA-256，不保存凭据）。活动 Work Item 存在时，配置变化必须拒绝生效，恢复已接受的配置后可继续；Daemon 重启不得绕过该检查。没有活动 Work Item 时才可接受新配置。该首次接入记录不证明历史执行曾使用这份配置。CLI 服务设置也必须读取用户层；显式 CLI 参数优先。受信运行覆盖使用 `SPECFORGE_CONFIG_OVERRIDES` JSON 对象；缺失可选用户配置与配置损坏必须区分。

---

# 6. Work Item 与治理生命周期

## 6.1 Work Item

任何会改变以下事实的业务请求必须进入 Work Item：

- Project Spec
- 业务代码
- 测试资产
- 部署/运行资产
- 治理决定
- 受治理的项目事实

纯知识咨询或只读状态查询不要求创建业务 Work Item。

## 6.2 生命周期状态

当前正式状态枚举：

~~~text
created
intake_ready
impact_analyzing
impact_analyzed
workflow_selected
candidate_preparing
candidate_prepared
gates_running
gates_failed
approval_required
approved
merge_ready
merging
merged
post_merge_verified
implementation_ready
implementation_running
implementation_done
verification_running
verification_done
closed
blocked
rejected
superseded
~~~

禁止通过自由文本状态、work_item.json.status 或手工 JSON 编辑推进状态。

验证阶段的受限恢复由原 `sf-orchestrator` 通过 `sf_state_transition` 承担。只有完整、有效的事件历史证明该 WI 的最近一次状态事件为 `verification_running → blocked`，且当前 Candidate/批准、成功 Merge、正式 PSV、冻结 scope、实施审计及其来源绑定仍有效、没有活动 HardStop、代码写权限保持撤销时，才允许 `blocked → verification_running`。真实宿主必须证明当前工具调用属于该项目的 Orchestrator；调用参数中的角色、事件 ID、reason 或恢复声明不能代替此证明。

恢复事件必须记录原阻塞事件 ID 和当前证据的原始字节绑定，并在 WAL 的序列化写入边界比较前序状态事件身份；重复请求、并发漂移、缺失或损坏历史必须在追加前拒绝。历史阻塞、审批、Merge 和实施记录均保留，不重新执行已成功阶段，不修改已批准 Task，不释放代码权限，不直接产生验证通过或 Close。恢复后重新申请验证计划、由真实 Verifier 执行并经过原有 Evidence/Gate/Close 链。其他来源的 `blocked` 不获得此恢复路径。

## 6.3 Work Item transaction artifacts

当前 Work Item 初始化清单必须从已验证的 Work Item 元数据绑定 `workflow_type`，并保持同一 `workflow_path` 和正式 PSV。对于历史 Runtime 生成的、仅含 `schema_version/work_item_id/workflow_path/base_spec_version/merge_required/entries` 六字段且 entries 为空的未封存 bootstrap 清单，Contract owner 可在既有可写候选阶段核验当前元数据、路径、PSV 与未授予代码权限后物化缺失身份；替换前必须在该 WI 的 `candidate_manifest_bootstrap_history/<原始字节SHA256>.json` 不可覆盖地保存旧清单。此兼容路径不接受显式冲突身份、其他形状、陈旧基线、链接或 HardStop，不改正式 Registry、不替代封存/Gate/批准，不允许 Agent 手工补写。blocked 工作项先通过既有合法状态恢复入口返回候选准备，登记工具不得在 blocked 状态写入。

Work Item 至少能承载：

- work_item.json metadata
- original intake
- change classification
- impact analysis / trigger result
- Candidate artifacts
- candidate_manifest
- Gate artifacts / gate_summary
- user_decision
- merge_report
- implementation permission/audit facts
- verification_report
- evidence_manifest
- Trace delta
- HardStop / recovery evidence where triggered

Candidate 必须留在当前 Work Item 的 candidates/**，不能直接写入 Project Spec 作为“草稿”。

## 6.4 Project Spec merge

Project Spec 更新只能通过：

~~~text
Candidate
→ consistency / required gates
→ real user decision when required
→ Merge Runner
→ Project Spec
→ project_spec_version increment
~~~

不得由 Agent、CLI、脚本或普通文件写入工具直接编辑正式 Project Spec 以绕过链路。

每一代 Candidate 的完整性合同如下：

1. `candidate_preparing → candidate_prepared` 是 Candidate seal 边界。Runtime 必须在首次写入冻结后 Manifest 之前读取当前 `.specforge/project/spec_manifest.json`，把其中 `project_spec_version` 写入 `candidate_manifest.base_spec_version`，并把该文件原始字节的 SHA-256 写入 `project_spec_precondition_sha256`；缺失、格式非法或读写失败必须在状态推进前失败关闭。
2. 每个 Gate Attempt 必须以不可覆盖证据封存本代 `candidate_manifest.json`、`candidates/**` 全部文件、`change_classification.md`、`impact_analysis.md` 和 `trigger_result.json` 的逐文件内容身份。Gate 自报 `input_files` 只能补充，不能缩小这一固定 seal 集。
3. `gate_summary.md` 只汇总生成它的当前 Gate Attempt；不得把旧阶段、旧代或未在本 Attempt 执行的历史 Gate 报告合并为当前通过结论。
4. User Decision Recorder 必须验证当前 seal 集与最近一次适用且通过的 Candidate Gate Attempt 快照一致，并从 Candidate Manifest 读取 `base_spec_version`；调用者不得提供或默认产品规格基线。Merge Runner 必须再次执行相同绑定校验，并验证 `base_spec_version` 与当前 Project Spec Version、`project_spec_precondition_sha256` 与当前 `spec_manifest.json` 原始字节哈希一致。
5. Requirements Gate 必须把 Requirements Candidate 中出现的正式 `REQ-*` 标识解析到同一代权威 Requirements 集合的唯一正式需求章节；每个定义必须有唯一正文、可验证验收标准和非空语义内容。该集合由当前正式模块登记与本代冻结 Manifest 的模块定义/Requirements 替换、删除共同投影而成，包含未修改的正式模块需求，不包含任意目录扫描发现或未登记文件。引用不创建需求，也不转移正文所属模块；正式定义的 Module 标识必须与所属模块一致。普通需求章节必须显式使用“验收标准”或 `Acceptance Criteria` 标签，不能借用别的章节或文件的标签。
6. seal 后发现以上任一事实错误时，必须保留失败证据并经受控恢复回到 `candidate_preparing`，重新生成本代 Candidate、Gate 与显式批准；不得修改 sealed 文件、复用旧 Gate/审批，或运行调用者已知必败的 Gate 只为制造恢复状态。
7. Runtime 每次进入 `candidate_preparing` 时，必须读取 `trigger_result.impact_scope.planned_code_paths` 并生成 Work Item 根的 `implementation_baseline.json`。该文件是 Runtime-owned 当前实现快照，至少记录规范化 scope、每个匹配文件的相对路径、大小、SHA-256、总文件数与稳定 `snapshot_id`；Agent 不得写入或替代它。
8. Architecture、Design 与 Tasks Candidate 必须绑定同一 `implementation_baseline_id`。在 `candidate_preparing → candidate_prepared` 前，Runtime 必须复算基线并拒绝 snapshot 漂移；只要 planned scope 中有真实文件，Candidate basis 或专业 Candidate 中的 `all_files_new=true`、greenfield、新建文件、实现不存在等相反声明都必须失败关闭。修复必须更新真实 basis 与 Candidate，不得删除业务文件来迎合旧分析。
9. `implementation_baseline.json` 属于固定 Candidate seal 集，Gate Attempt、Decision 与 Merge 必须像其他 seal 输入一样验证其存在性与字节身份。基线不能替代 Agent 对真实代码、入口、调用链、行为与测试的阅读，只提供可复核的最低事实边界。
10. 当前代 Requirement 定义只允许 `REQ-<MODULE_CODE>-<NNN>` 三位序号；`REQ-N` 仅用于历史只读兼容。Requirements Gate 必须拒绝非规范位宽；Workflow Gate 必须枚举 Design、Tasks、Trace 和 Delta 中的每个 REQ token，并要求逐字解析到本代权威 Requirements 的唯一正文。不同位宽、短号、范围说明或“canonical 映射”不得视为相同 Requirement ID；仅第14项显式规定的旧式验收项引用按 AC 类型解析，不形成 Requirement 别名。
11. Candidate seal、冻结 Manifest 读取、兼容发现和所有 Gate 消费者必须使用同一个目标平台 resolved-path identity。Windows 上仅大小写不同但解析到同一文件的路径只能形成一个输入、一个哈希和一个定义 owner；POSIX 平台继续把大小写不同的路径视为不同身份。去重必须保留首个权威路径拼写，不得用删除文件、放宽重复定义 Gate 或忽略真实非规范引用来消除冲突。
12. D28 有限需求引用范围扩展：Requirements 文档可在首部 YAML 元数据中显式声明 `requirements_role: reference_context`，只承载索引、说明与引用；未声明时按普通需求文档检查，显式普通角色为 `requirements`。未知、重复或位置错误的角色声明必须拒绝。`reference_context` 不得含正式需求定义、自己的验收标准或验证策略；贡献的需求数、验收覆盖与业务完成证据均为零，其每个 REQ 引用仍必须解析到同代唯一有效正文，不能替代缺失正文。纯引用文件不能使空需求集合成为业务通过。
13. Requirements Gate、Workflow 引用完整性、Task 验证策略、Trace 覆盖、Merge 前后正式规格消费必须共享 D28 的集合、定义归属和文档角色语义。解析须先逐文件检查角色，再聚合；不能因拼接文件而丢失角色，也不能通过正文 token 回退把上下文引用计为定义。所有参与解析的正式/候选文件和登记/Manifest 必须纳入本次 Gate 输入身份与封存校验，任一输入变化使旧代检查与审批失效；缺正文、重复定义、错误归属、非规范引用和已有权限/HardStop 边界继续失败关闭。原业务由原专业 owner 在合法恢复后修订、重新封存并运行真实 Gate，D28 不修改冻结 Task，也不批准 Candidate。
14. D29 有限验收项引用：`AC-<MODULE_CODE>-<NNN>-<K>` 是验收项身份，`K` 为无前导零的正整数。其定义必须位于同代唯一正式 `REQ-<MODULE_CODE>-<NNN>` 正文内，以 Markdown 列表项或下级标题声明 ID 和非空验收内容；ID 后允许既有 EARS 标签 `[Ubiquitous]`、`[Event-driven]`、`[Unwanted-behavior]`、`[State-driven]`、`[Complex]`、`[Optional-feature]`，标签本身不计为正文；定义模块、父需求和文件 owner 必须一致。旧式 `REQ-<MODULE_CODE>-<NNN>-<K>` 仅可作为该 AC 的引用，不能作为需求定义或通过截断后缀解析为父需求。普通 REQ 身份与位宽不变。显式 AC 与旧式引用都必须找到唯一有效 AC 和唯一父 REQ；缺失、重复、错误归属、空正文、跨代、非规范位宽或歧义均拒绝。所有正式入口、seal、Gate、Merge 前后及下游消费者共用同代解析和输入身份绑定；源文件或父需求变化使旧证据失效。AC 引用不增加需求数、不证明验收已执行或通过、不授予审批或写权限。冻结业务 Task 无需为这一有限解释改写，其原始字节及历史拒绝证据必须保留。
15. D30 Gate 修复停点：同一 WI 首次 Candidate Gate 失败后，只允许根据该不可变 Attempt 的 blocking issues 完成一轮责任 owner 修复；下一 Candidate Attempt 仍失败时，Runtime 必须锁住后续业务写入、状态推进、封存及 Gate 重试，交回诊断。停点从连续、完整、身份一致的不可变 Attempt 历史推导，不能只靠 Agent 提示或进程内计数。部分 Gate 通过、别名、重新封存、重启和换工具不能重置预算；只有完整适用 Candidate Gate 集真实通过才结束该失败周期，skipped/waived 不作为重置依据。历史缺失、损坏、未完成或结果矛盾时失败关闭，不能推定还有预算。已有 WI 同样执行此规则，保留历史与部分产物。
16. D30 诊断恢复复用 work-item HardStop 与 sf_hard_stop_resolve，不增加权限或 Candidate 审批。达到停点后，仅可通过 sf-orchestrator 的真实运行调用，绑定当前失败 Attempt、不可变历史摘要及当前 HardStop，并取得同一 Runtime 会话中本次用户诊断授权消息的来源证明，允许一次修复再验证。授权消息须晚于被授权失败且明确绑定 WI、Attempt、历史摘要和单轮诊断恢复动作；调用者转述、旧消息、其他会话、普通 repaired/false_positive 或安装写权限均不能解除此停点。验证后重新核对绑定，再追加不可变恢复证据并清除该 latch；记录已提交而清 latch 中断的恢复必须幂等，不能重复获得预算。恢复不推进业务状态，不重复已完成步骤；新一轮失败再次停住。来源核验与恢复审计必须保留当前用户消息的完整原文身份，包括首尾空白及 LF/CRLF；非空校验可检查去除空白后的副本，但不得修改送往来源核验或保存的原文。原文有任何差异仍须拒绝，不得通过规范化比较替代真实消息绑定。
Gate 诊断省略 `diagnostic_user_message_id` 时，Runtime 只可从已核验的当前运行 assistant 调用读取真实 parentID，再独立核验该同会话用户消息；显式提供的 ID 必须逐字匹配该父消息，不得从无效 ID 回退。完整原文、时序、owner、当前 Attempt/历史摘要和二次调用校验保持不变。`allowed_next_action` 与 `resume_from_step` 必须为精确常量 `gate_owner_repair_once`，说明文字放入 reason；错误字段返回固定诊断，不产生恢复授权或重试。

17. D30 不可变 Attempt 的独立 `candidate-repair-context.json` 合同版本为 `1.0`，由 Gate owner 在创建 Attempt 时独占写入 WI/Attempt 身份、工作流路径/类型、Candidate 阶段及适用 Candidate Gate 集，和原 start/result/report/snapshot/summary 一起绑定历史摘要；旧 Attempt 字节不得迁移改写。缺少该上下文的旧记录，仅在同一完整 Attempt 覆盖全部 Candidate Gate 枚举且逐项 passed 时才能结束失败周期，不从当前可变工作流推断历史适用集合；旧失败仍参与停点判断。上下文与共享 Gate 集解析不一致时拒绝。具有有效终态 execution_status=error 回执的 Candidate Attempt 立即进入同一诊断停点，绑定实际已产生的报告和可用快照，不冒充正常完成或历史缺失；缺少终态回执仍失败关闭。停点身份与授权时间绑定最近未解决的 Candidate 失败，后续部分通过或其他阶段 Attempt 只扩展历史摘要，不替换失败身份。Gate 与同一项目已在途受控写入不得重叠；冲突请求在产生业务副作用前返回忙碌拒绝，随后必须重读状态。诊断与只读检查仍可执行。 正在执行的 Gate 自身尚未产生终态回执，不属于已完成历史：仅限同一进程内 Gate owner 的当前异步调用链，其只读执行证据消费者可依据绑定 WI/Attempt、start 与修复上下文字节的活动作用域检查全部已完成前序历史；不得跳过其他 Attempt，不授予 run/prepare 或任何写权限。作用域仅在 owner 执行期间有效，其他请求、身份漂移、重启、owner 退出后的异步工作及遗留未完成 Attempt 均不得使用该上下文；正常结束与错误结束仍须由原 Gate owner 写入终态证据。


15. D28 项目需求索引维护：新项目初始化仅创建显式 `reference_context` 的空索引，不从空索引推断需求齐备；重入初始化不得改写旧占位或用户已有索引。`sf-requirements` 通过唯一类型 `candidate_requirements_index` 写入 `candidates/project/requirements_index.md`，不接收模块归属或任意目标路径，且必须为无自有需求/验收定义的显式引用上下文。Runtime 在需求变更封存时将其纳入 Manifest、输入身份和 Gate；只有有效显式批准后的 Merge Runner 可替换正式 `requirements_index.md`。缺引用正文、错误角色、错误 owner、冻结写入或源漂移继续拒绝；不得按文件名自动豁免旧索引或由初始化/Agent 直接迁移正式真相源。

## 6.5 已合并无效 Project Spec 的补偿恢复

普通 `closed` 状态保持终态，普通状态入口不得从 `closed` 跳出。只有当同一 Work Item 的成功 Atomic Spec Merge 已进入正式 Project Spec，且 Runtime 能以当前 Project Spec、原 Candidate、原 User Decision、原 Merge Report 和原 Close 证据直接证明“当前正式规格仍由该次 Merge 产生并且规格本身无效”时，Close owner 才能执行专用补偿恢复。

专用恢复必须满足：

1. 只允许原 Work Item 的权威状态为 `closed`，原 Close Gate 与 Merge Report 均为成功，原 User Decision 仍能绑定原 Candidate；
2. 当前 `spec_manifest.last_merged_work_item` 与 Project Spec Version 必须仍对应原 Merge 结果；若后续 Work Item 已改变正式 Project Spec，恢复必须失败关闭；
3. 无效性必须来自当前正式 Project Spec 的共享正式校验，例如 Project Spec Core 版本不一致、已声明 Architecture/Data/Module ID 非法或治理闭包、Contract、Trace 不完整；实现证据或环境问题仍使用普通 `recover_invalid_closure`，不得混用；
4. 首次状态变化前，必须把旧代 Candidate、Candidate Manifest、Gate、User Decision、Merge、Verification、Formal Version、Close 及关联治理证据复制到不可变 generation archive，并生成逐文件路径、大小与 SHA-256 Manifest；
5. 旧 User Decision 必须在同一补偿事务中失效，代码权限继续保持撤销；归档或失效失败时不得推进状态；
6. 受控补偿事件只允许 `closed → candidate_preparing`，且不得把该边加入普通状态转移表；恢复记录必须绑定旧代证据 Manifest、无效性检查结果、原 Merge 版本和操作者明确确认；
7. 恢复后必须使用当前 Project Spec Version 重新生成 Candidate，重新执行适用 Gate，重新取得针对新 Candidate 的显式用户批准，再执行新的 Atomic Spec Merge、Verification / Formal Version 与 Close；原审批、原 Gate 和原 Merge 不得作为新代通过证据；
8. 必须复用原 Work Item，保留原状态事件、失败、HardStop、Merge 和 Close 历史；不得手改 `.specforge` 真相源、删除旧证据或创建替代 Work Item。

### D32 已合并、未实施工作项的受控规格修复

原 `sf-orchestrator` 可请求 Runtime 恢复同一 WI 的已合并无效规格，范围仅限完整事件历史证明当前为 `implementation_ready → blocked`、从未进入实施、代码权限撤销且未产生实施写入的情况。Runtime 必须核验当前 PSV/last_merged_work_item 仍为该 WI 的成功 Merge、原 Candidate/批准/合并完整绑定，且共享校验能直接证明正式规格无效；不能用 reason、自述、请求参数中的身份或升级版本代替证明。旧代批准尚有效只证明旧决策曾发生，不豁免缺陷。

恢复须有当前操作者明确确认，绑定当前失败、当前全部证据身份和不可变旧代归档。先归档原 Task、Candidate、Gate、批准、Merge、状态与失败证据；正式 owner 再执行审批失效及受控候选恢复。写前复核输入、权威原状态事件与历史；漂移、并发、缺档、错误 owner、未撤权、已有实施或后续 WI Merge 均在状态推进前拒绝。中断只按原归档与已完成步骤幂等恢复，不补造证据或重复失效。普通通用 `blocked → candidate_preparing` 不得绕过此已合并场景的证明与归档。

恢复复算原 implementation baseline 并绑定其相同 snapshot_id，保持原 baseline 原件而不刷新其历史时间；归档包含完整权威状态事件。恢复保留原 Task 字节和全部历史，不创建替代 WI、不直接修改正式 Project Spec、不自动授予权限。新 Candidate 的角色/规格修订仍须重新封存、Gate、用户明确批准及新 Atomic Spec Merge；旧批准不得沿用，也不得由 Agent 代批。产品扩展的批准不是业务 Candidate 批准。若保持冻结 Task 无法形成有效新 Candidate，继续阻断并说明冲突，不能暗改 Task。

D32 恢复后的原分类事实保留。若本轮登记表只是已经合并版本的原样保留，Contract Gate 可认定其不是新声明的语义变更，但必须由 StateManager 完整历史证明同一 WI 的受控恢复已经应用，并绑定原阻断事件、不可变归档及其全部文件哈希、未变化的正式代、候选基线和冻结 Task；当前正式登记表与归档正式原件、当前候选登记表与归档候选原件必须分别字节相同；两份归档原件只允许既有 Atomic Merge 对 project_spec_version 的更新差异，正式值须为恢复绑定 PSV，候选值须为原基线或该 PSV，其余字段逐项相同。不得把其他元数据或语义变化解释为继承。登记项和分类输入必须继承原件。来源、历史、归档、基线或输入缺失/漂移均拒绝；无 D32 恢复证明的普通无实质变更仍拒绝。该认定仅满足历史分类的语义变更检查，不豁免登记表 Schema、消费者、Trace、Gate、封存或新 Candidate 明确批准，也不修改原分类或 Task。

#### D32 纯文档恢复中的契约矛盾纠正

普通契约变更仍须在同一工作项覆盖全部消费者的设计、任务、代码权限、实施和验证。仅对本节已证明的、尚未实施且原任务完全由显式 documentation_context 承接的恢复代，允许以本代设计、追踪和逐项登记的后续实施验证义务承接纯规格矛盾纠正。该路径只适用于正式登记表原样继承、正式代和归档未漂移、冻结任务及其精确文档范围不变、未授予业务写权限的情况。不因触发记录未列契约、正文出现模块名或治理关系没有增量而推定满足条件。

必须比较已登记正式与候选模块契约原件，包含 Schema 投影未保留的字段和嵌套操作。只允许对照同代既有需求、验收标准及设计，消除职责说明、约束文字或证据说明的矛盾。不得改变行为、公开接口、数据形状、输入输出语义、异常、权限、契约身份、归属、依赖或消费者集合。内部验证操作的结果说明只能澄清既有证据义务，不能改变可执行接口。设计和需求责任人核实语义，编排方逐项复核。缺证、歧义或涉及业务变化即停，不能只靠自述或静态检查认定语义不变。

任务规划角色必须从当前及预期追踪关系反查每项改变的全部真实消费者。各自的已登记设计、模块追踪和总追踪须在同代覆盖实际 DD、需求、文档任务和可验证的后续实施义务。总追踪中逐对登记契约、消费者 DD、现有冻结文档任务、消费需求、后续实施边界与具体验证方法，仅作为义务清单，不能创建治理边、增加文件授权或计为已经完成实施。契约完整性 Gate 复核恢复证明、精确任务范围、原始差异及完整覆盖，输入纳入本代证据。缺项、重复、额外、漂移和不合格差异均拒绝。

本规则不免除重新封存、完整 Gate、用户单独审查批准、原子合并、权限复核或任何实际验证。后续实施必须在届时的工作项重新规划、批准、授权和验真。未满足条件时保留原断点和冻结任务，不通过修改范围或重放恢复来继续。

## 6.5.1 D31 必需精确验证与持久停点

必需验证不能由 Agent 的自然语言完成声明、handoff 结构有效、关键词命中、文件长度或 Gate 总体通过替代。首期仅支持显式来源绑定的 `candidate-exact-file-sha256/v1`：把当前 WI 候选文件的预期原始字节 SHA-256 登记为必需项。任意自然语言不得通过正则猜测为产品合同；说明性 unknowns 与必需验证项严格分离，未登记的自然语言承诺不宣称已获 Runtime 强制执行。

受控编排／委派入口须在依赖动作前核验完整声明与真实 Runtime 用户消息来源，绑定 WI、当前 Candidate 代际及正式规格基线、责任 owner、有限候选路径和预期哈希。调用者自述、截断、部分登记、跨会话、旧代或来源不明的声明均拒绝；已经声明但未登记的要求不能因跳过 handoff 或直接调用工具而绕过。登记不得新增候选路径权限或替代批准。

首期只接受已有当前 Candidate Manifest 中唯一登记的非删除、非 Task 文件，责任角色复用正式产物写入的 owner 表。代际身份由 Runtime 对 WI、正式规格 Manifest 原始哈希、实现快照身份、分类／影响／触发原件哈希和 Candidate Manifest 的范围字段共同计算；范围字段不包含待修复候选内容的 `candidate_hash` 和派生 `manifest_hash`。因此同范围候选内容修复可重新取证，范围、归属、实现或正式基线漂移则继续阻断，不能靠重新封存清除要求。必需项与证明事件复用 StateManager 的完整留存 WAL，通过同 WI 上一条必需验证事件身份执行原子比较追加，不建立独立可覆盖的当前状态文件。

Runtime owner 追加保存要求、失败与证明。pending、unavailable、failed 是持久停点，重启、换会话／stage／过滤条件、重新封存和新的 handoff 均不得消除；Agent 不得自行删除、豁免或把它改为说明性警告。合法 owner 可在既有范围内修复，并为同一要求重新取得证明；变更或取消要求须有新的可核验用户裁决，旧记录保留。

显式来源块以独立整行 `SPECFORGE_REQUIRED_VERIFICATION_V1_BEGIN` 与 `SPECFORGE_REQUIRED_VERIFICATION_V1_END` 包围严格 JSON，登记完整 requirements 集合。任何层级的重复 JSON 字段名（包括转义后同名）均拒绝，不得以最后一个值覆盖前值解释用户要求。普通登记必须非空；替换或取消只能由新的真实用户来源块携带 `replacement.prior_history_sha256`，逐字绑定当前 WI 完整必需验证事件历史的规范 JSON 哈希。替换表示新的完整集合，空集合仅在这种显式替换中表示取消；历史漂移、来源重用或 Agent 自述不得替代本次裁决。重复消费已成功应用的同一来源须幂等，不能再生成一轮替换授权。

精确验证只读取已登记、归属明确的当前 WI 普通 Candidate 文件，通过受控 owner 复核路径、物理身份与完整原始字节，再返回绑定要求、实际文件身份、哈希、真实调用和 Runtime 时间的证明。越界、符号链接／reparse／多硬链接、目录、缺失、未知或超预算输入失败关闭。不开放通用文件 API、shell、联网、ACL、LPAC 扩展或冻结 Task 修改。

handoff 就绪、封存、Gate、User Decision 与 Merge 必须共同消费同一必需证明判据；直接入口、别名和已封存候选同样复核。证明缺失、无效或输入漂移时必须在依赖副作用前拒绝；哈希相等只证明内容身份，不证明业务语义、运行或人工验收通过。完成证明不自动推进状态，不新增 Gate 修复预算，不安装权限，也不批准 Candidate。

受控工具与原生委派／写入入口不得省略真实调用身份以绕过来源登记；既有只读诊断及 HardStop 专属恢复边界保持不变。证据登记、证明生成和依赖证明的交接／封存／Gate／审批／合并必须与受控写入互斥，读取后和副作用前复核完整历史身份。拒绝用户决策仍可保留，不将其误认作批准就绪。

隔离验证的长时间执行等待不是候选文件写入。`sf_verification_run(action=run)` 的身份、配置、HardStop 与来源登记仍在候选互斥边界内完成；随后仅将受控 Verification owner 的执行与回执等待移出该边界，使真实 owner 的取消请求能够完成自己的来源核验并进入既有取消路径。项目归档恢复互斥须覆盖整个运行和清理生命周期，执行 owner、计划／源／资产的新鲜度、调用 lease、固定隔离与预算及回执校验保持不变。不得把此分离用于候选写入、证明、交接、封存、Gate、审批或 Merge，也不得跳过取消自身的身份和来源检查。

既有 Write Guard 权限查询仍只核验路径与权限并保留审计日志，其结果不证明真实调用来源已验证，也不执行写入；实际原生 before-tool 入口仍须独立完成来源登记及全部权限检查，不得把查询返回的 allowed 当作省略执行门禁的凭证。

无副作用的 handoff 单条结构校验 `validate` 与必需项查询 `required_status` 不要求为查询本身登记来源，前者明确返回 structural_only、后者明确不核验新鲜度；两者都不证明 handoff 就绪。写入、`verify_required`、`validate_all` 及后续依赖动作不得借用这两个查询的结果省略真实来源与共同证明判据，既有 HardStop 适用范围保持不变。

只有 Merge owner 已成功合并且 StateManager 留存 `merging → merged` 事件后，才能追加已消费记录。该事件必须绑定合并前完整必需验证历史、成功 Merge Report 原始哈希及结果规格 Manifest 哈希；归档时再次核对候选物理身份和完整字节，失败或无回执不得清除要求。已消费记录仅结束该次已完成合并的前置证明生命周期，保留全部失败和证明，不能替代后续 Gate。若在成功状态事件后、归档追加前重启，只由 Merge owner 核验同一回执后完成归档，不重复写入业务产物；回执缺失或漂移继续停住。

既有 Candidate 不补造历史证明，不改写旧 Attempt 或已冻结 Task。部署后原件审查与必要的补充证明须区分当前新增证据和当时执行事实；不能用事后哈希一致抹除 Agent 曾越过停点的历史。

## 6.6 验证证据完整性与已关闭 Work Item 的普通补偿恢复

Verification Gate 与 Close Gate 必须使用同一证据完整性判据。报告及 Evidence Manifest 中声明的时间不得晚于 Runtime 执行时点；对已关闭 WI 的复核必须与原 StateManager Close 事件时间对照，不能以事后观察时间使原先的未来时间变为有效。`L5/manual_acceptance` 的通过结论必须指向独立、可读取、非符号链接的原始证据文件，登记其 SHA-256 并在 Gate 时复算；Verifier 可以通过受控 `sf_artifact_write(file_type=verification_evidence)` 以不可覆盖文件名保存原始文本记录或图片字节，Runtime 返回内容哈希与记录时间，再由 Evidence Manifest 引用。仅指向 `verification_report.md`、`evidence_manifest.json` 或自然语言自述不能证明实际浏览器操作或用户验收。机器测试与代码字节同一性不能替代原始人工验收事实。用户验收的归属必须与浏览器操作员的技术测试分开记录，不得把 Agent 自测写成用户原话。

当原 WI 已是 `closed`，而同一完整性判据或既有 Formal Version 判据直接证明原关闭所依赖的实现／验证证据无效时，Close owner 在用户明确确认后可以执行普通 `recover_invalid_closure`。恢复前必须以不可变 generation archive 保存将被覆盖的原 Verification、Evidence Manifest、Semantic Closure、Gate、Formal Version 与既有恢复记录，记录逐文件大小、SHA-256 和归档 Manifest 哈希；恢复记录绑定原 Close 证据、具体失败判据、原 StateManager Close 时点和归档身份。若原始 Close 事件之前的守护拒绝数大于原审计报告记录数，该原始时间线与字节身份可证明漏审；必须一并归档原 Changed Files Audit、Write Guard 和 resolution。仅缺新引入的绑定字段、事后新增拒绝或证据不可读取均不能单独证明原关闭无效。仅以受控补偿事件执行 `closed → implementation_ready`，代码权限保持撤销，保留原 Candidate、Merge、User Decision 与全部历史事件。恢复后由相应 owner 重新取证、生成验证报告与证据清单、刷新语义闭包、重跑 Verification/Formal Version Gate，再执行 Close。普通状态入口仍禁止从 `closed` 跳出；规格本身无效时必须使用 §6.5 的独立路径，不得混用。

---

候选正式检查必须先完成 §6.4 的封存事务。统一 Gate 入口的别名、单项检查、组合检查和历史 Attempt 对账不得从未封存状态自动补走 `candidate_preparing → candidate_prepared`；必须在创建 Attempt 或推进状态前拒绝。`gates_failed` 的内容修复须先合法返回 `candidate_preparing`，再由正式封存 owner 校验并生成绑定。候选事实校验须区分肯定声明与其否定或解释，不能仅因正确说明包含“绿地新建”“实现不存在”等词语便判为矛盾；真实矛盾、内容漂移和绑定缺失继续拒绝。

# 7. Daemon

## 7.1 角色

Daemon 是独立共享治理服务，负责：

- Runtime process host
- HTTP API / SSE boundary
- authentication and client discovery
- Project Context registration
- Tool dispatch
- StateManager
- persistence coordination
- enforcement integration
- workflow/permission/config/observability component composition

## 7.2 生命周期

Daemon 生命周期属于部署层。

允许的 lifecycle owner：

- user/operator
- SpecForge CLI
- OS/service manager
- controlled deployment process

当前发布的 OS service registration 仅支持 Linux `systemd --user`。Windows 当前只支持由 user/operator、SpecForge CLI 或受控部署进程直接启动独立 Daemon 进程，不提供 Windows 系统服务注册或开机自启动能力。NSSM 不属于当前产品、安装器、发布物或运行依赖；未来引入任何 Windows 服务宿主必须先取得新的产品负责人裁决。

Thin Plugin 和 OpenCode Adapter 不得：

- auto-start Daemon
- auto-stop Daemon
- auto-restart Daemon
- kill/replace Daemon because of version mismatch

一个 Daemon 可以服务多个 OpenCode 实例和 Project Context。

## 7.3 连接发现

Daemon 启动成功后在：

~~~text
<OpenCode config>/sf-user/runtime/handshake.json
~~~

写入连接发现信息，至少承载连接所需 endpoint/process/authentication facts。

当前本机通信采用 loopback HTTP，事件流使用 SSE；客户端必须通过受控 authentication 访问。

受控工具传输必须完整保留参数和上下文。`POST /api/v1/tool/invoke` 与 `POST /api/v1/v11/write-guard/native` 的完整 JSON 请求体预算为 1 MiB（1,048,576 UTF-8 字节，包含包装与转义），不得把正文长度当作请求长度。受保护请求须在收集正文或产生 CAS 等副作用前认证；所有 HTTP 请求的接收缓冲均受同一 1 MiB 硬上限约束，必须同时检查已声明长度和实际流入字节。超限返回 HTTP 413 / `PAYLOAD_TOO_LARGE`，不得进入业务 owner、裁剪、拆写或自动重试。普通入口保留 64 KiB 处理预算；既有 `data` 兼容处理仅在认证和接收上限内运行。此传输预算不授予文件权限、不跳过原始 Write Guard、角色、冻结、HardStop 或 Dispatcher 校验，也不增加公开 CAS 或分片写入能力。正式工具与写前检查必须使用相同预算，部署验收须覆盖二者及拒绝后的零业务写入。

HTTP 成功必须代表对应 owner 已完成真实操作：状态读取进入项目 StateManager，状态推进进入受控 Dispatcher，会话列表来自 SessionRegistry。缺失 owner、拒绝的状态推进及未实现的旧 event-query/CAS/escaped-write 路由不得返回成功或伪造事件 ID；旧路由明确返回 unavailable/unsupported。此要求不新增公开 CAS 或查询产品能力。

如果 Daemon 不可用：

- Thin Plugin 必须报告连接失败。
- 治理写操作必须 fail closed。
- 不得自动退化为“无 Daemon 治理”。

---

# 8. Workflow Runtime

Workflow Runtime 负责：

- workflow identity / route
- phase orchestration
- workflow-specific prerequisites
- Gate orchestration
- transition intent and allowed workflow progression

Workflow Runtime 不负责：

- Daemon process lifecycle
- HTTP server
- client discovery
- project runtime physical path ownership
- independent workflow-state persistence

Workflow Runtime 必须通过中立 Contract 使用 State/Tool capability，不得依赖 Daemon 私有实现形成反向依赖。

---

# 9. Permission, Write Guard 与 HardStop

## 9.1 Permission

Permission Engine 是权限决策边界。它输出 allow/deny 及可审计理由，不直接成为文件系统第二执行层。

Daemon / Tool Handler / native write boundary 对 Permission 决策执行 fail-closed enforcement。

## 9.2 Code Permission 与 Write Guard

Implementation 必须有明确的 allowed-write scope。

D32 纯文档模块的 Code Permission 冻结必须共同绑定精确文件集合、原 Task、显式 Module Definition、引用 DD 正文及其约束、当前审批和合并身份。实际变更审计、Verification、Formal Version 和 Close 必须消费同一判据并复核新鲜度；缺失或变化不得沿用旧权限范围或旧通过证据。对未声明该角色的历史模块不自动迁移，不对 CORE 或单个 WI 硬编码例外。`extend` 不得将文档角色扩成普通代码权限；LPAC、Write Guard、路径与真实调用身份边界保持不变。

Write Guard 必须覆盖真实写入口，并保证：

- 未授权文件拒绝写入。
- 治理真相源不能由普通 executor 直接写。
- shell/safe-bash 等替代路径不能绕过 Write Guard。
- Thin Plugin 必须在 OpenCode `tool.execute.before` 等待 Daemon 裁决；无法取得明确 allow 必须拒绝执行。原生 edit/write 的路径、操作及活动任务状态由 Daemon 校验，调用者不得自报受控 owner 角色。原生任意 shell、无法完整识别的 patch 和未知写工具必须转到受控工具，不能凭声明目标文件或命令文本猜测放行。
- changed_files_audit 必须证明最终变化不超范围。

Write Guard 是统一写入控制机制，不建立与 Permission Engine 并列的第二权限事实源。

当前 `sf_safe_bash` 采用受控只读执行范围：只允许由 Runtime 自身实现、完整解析的有限只读操作，不将调用者文本交给 Shell，不启动外部程序或子进程。脚本、解释器、构建、测试、任意可执行文件、复合命令、环境注入和 stdin 执行均必须在执行前明确拒绝；工作项活动状态、代码权限、报告目录例外、角色和历史授权不得解除这一限制。不能把未识别到写目标当作只读证明。

这是产品负责人选择的安全封堵范围，不声明当前仍具备通用脚本、构建或测试执行能力。验证工具不得绕到另一个本地执行器执行被拒绝命令，也不得把拒绝记录为测试通过。正常只读操作须提供真实读取结果、输出限制及明确失败；其支持语法由同一受控执行器定义并由部署消费者共享。未来恢复通用执行前，必须另行建立并验证隔离环境、子进程继承边界和受控结果交付。

原生工具写前检查必须识别全部正式受控入口，包括经独立 HTTP owner 执行的 `sf_project_init`；只能按精确注册名识别，不得放行任意 `sf_*` 名称。初始化仍由 Project Init owner 保证范围和幂等性。

原生 edit/write 的路径批准不能授权同一文件的其他硬链接名称。现有目标为普通文件但链接数不为一时，执行边界必须在宿主写入前拒绝并记录守护结果；符号链接和目录联接继续拒绝。普通单链接修改与新文件创建仍须通过原权限判断。此写前检查不声明操作系统级沙箱或与外部并发文件替换之间的原子隔离能力。

Changed Files Audit 必须绑定本次读取的 Write Guard、HardStop resolution 与 write authorization 原始证据身份；Verification 与 Close 复用同一新鲜度检查。审计后出现任何新记录或证据变化，旧 PASS 立即失效，必须重新审计并验证。尚未处理的拒绝应由审计 owner 建立可恢复 HardStop，经正式 resolution 后重新审计，保留原始拒绝与处置原因，不扩大代码权限。关闭流程不得改写历史守护日志的操作类型或计数来适配最终文件差异。历史无守护来源的报告可兼容；存在来源却未绑定的报告需重做。

版本控制模式属于 Code Permission 前置冻结事实：已有 Git 项目必须在实施前绑定可验证的分支与基线；非 Git 项目必须冻结为 `filesystem` 并以 filesystem baseline、Changed Files Audit 和 Formal Version 完成闭环。filesystem Formal Version 必须保存经审计的实现文件精确集合及其逐字节内容指纹，Close Gate 必须重新计算文件集合与内容指纹；新增、删除或内容变化均使既有 Formal Version 失效，不得仅凭路径范围、文件大小、mtime 或先前 Gate 状态关闭。实施开始后出现的 `git init` 不得反向改变该事实。历史 Work Item 若缺少冻结字段，只能在原 governance scope 与 filesystem baseline 的原始字节哈希、时间线以及当前无 HEAD/零跟踪文件仓库现场均可验证时，由受控 Code Permission 工具写入追加式恢复记录；Formal Version 必须重新验证该记录，任何源漂移、Git context、HEAD、tracked file 或仓库身份变化均使恢复失效。该恢复不产生 Git 分支、提交、合并或交付义务。

Code Permission 的公开入口与范围冻结 owner 必须使用相同的项目仓库边界：项目外的祖先仓库不能单凭 Git 向上发现结果改变当前项目的模式或阻断 filesystem 项目。项目根仓库以及原 WI Git context 显式绑定的祖先仓库仍须接受主分支保护与完整分支/基线校验；Git context 无法完整读取或解析时拒绝，不以读取失败推断为非 Git。

已核验提交处于 detached HEAD 且没有本地分支的普通 Git 仓库，可在实施前由 Git owner 补齐新的分支身份。`sf_git_branch_plan` 的显式 detached bootstrap 模式必须先绑定真实项目、原 WI、完整原提交、新基线与工作分支名、原索引及跟踪文件字节，保存不可覆盖的哈希计划。`sf_git_branch_create` 只能在同一计划哈希、明确确认两分支身份的用户原话、正式状态仍处于实施前且原现场无漂移时执行。仅允许未跟踪的 `.specforge/**` 治理现场；已有分支、暂存或业务内容差异、链接、外部 Git 目录、活动代码权限、冲突上下文和并发必须在更改 Git 引用前拒绝。此能力新建用户确认的基线与 WI 分支，不恢复或猜测旧分支，不新建提交、不检出或改写业务文件、不改索引、不放宽代码权限。

两条新引用须以 Git 原子事务建立，再受控绑定 HEAD 和标准 WI Git context；每步保存原始命令与真实退出码，失败后保留哈希绑定计划和完成步骤，只能在精确匹配的中间状态重试，漂移不得覆盖。原索引和跟踪内容须在每步写前及完成后复核。禁止用 `HEAD`、`--detach` 等值冒充基线分支，禁止人工建分支或手写 context 代替 owner。普通已有基线分支路径保持兼容；此恢复不改变 D18，也不替代将来默认主线 Git Merge 的独立用户确认。

### 9.2.1 有限隔离验证（D20）

产品负责人批准先完成有限隔离验收。仅允许版本化的 Windows x64 `windows-lpac-node-readonly/v1`，使用真实 LPAC/AppContainer 与独立 Job Object；Node 权限标志、目录副本或普通子进程不能替代操作系统边界。`sf_safe_bash` 的 D18 只读合同不变。未通过合成隔离与生命周期验收前，不接入原业务，也不宣称测试执行能力已交付。

首期入口只承接已批准 Task 中的 Node 内置测试、冻结的 Node 内联验收与明确支持的只读静态检查。输入以逐字节身份冻结到不可变副本，不授予原项目、Git/治理目录、用户目录或凭据访问；仅授予固定运行文件、冻结输入及明确的最低系统资源读取。应用不得写文件，包括新建私有 profile 与临时目录。环境从零构造，不授予网络、广泛文件、COM 或注册表扩展 capability；不开放任意程序路径、环境、stdin、host cwd、安装、构建、第三方框架、服务器或联网测试。需要更宽权限、可写磁盘、另一后端或系统设置时须重新形成具体产品决定，不得静默放宽。

每次运行须使用独立 SID/profile 与 Job，在挂起态创建进程，核验 token、有效权限与 Job 后才恢复。后代进程必须继承隔离和资源上限，禁止 breakaway，关闭最后 Job 句柄终止全部成员；墙钟、进程、总内存与输出有固定上限。仅接收有界 stdout/stderr 和真实退出事实，不回写或导入应用生成的项目文件。输出不完整、退出码未知、残留进程或隔离证据不足不能产生 passed。仅可回收归属已经证明的本次资源，不能改已有系统或业务 ACL。

产品执行入口由 `sf_verification_plan` 的真实 sf-orchestrator owner 和 `sf_verification_run` 的真实 sf-verifier owner 组成，允许 implementation_running 的实施验证与 verification_running 的正式验证。两者均强制校验真实身份、权威状态、HardStop 与独立验证许可，不依赖可关闭的 RBAC 或调用者自报角色，不推进工作流，不恢复代码权限。Plan 不可覆盖，绑定项目/WI/Task、PSV/Manifest、按 §9.2.6 区分的 Git 或 filesystem 源身份、完整输入原始字节、声明命令及实际 argv、固定 Node/第一方 launcher 指纹、profile 与预算；调用者只能选择正式 Task/命令身份。运行前、接受结果前及 Gate/Close 消费时重核源身份，漂移使旧结果失效。链接、硬链接、外部路径、未知字段、依赖和权限歧义在启动前拒绝。

原始执行回执由受信 Runtime owner 追加产生，与不可信应用输出分通道；Agent 不能通过 artifact_write 伪造。回执绑定计划、输入、实际执行身份、真实 UTC、数值退出码或明确未启动、资源限制、输出哈希和完整 Job 终止事实；独立 Attempt 保留失败、取消、崩溃和恢复历史，不补写通过，不盲重跑。Verification、Evidence、Formal Version 与 Close 共享同一回执校验器。静态有限解释器必须明确记录实际执行种类、版本化解析和逐行/正则/否定/短路语义，不冒充宿主 Shell 退出；不能证明原 Task 证据语义时保持 not_executed，由原 owner 处理合同冲突，不能手改封存 Task 或弱化验收。

从属实施与验收合同为 `docs/design/windows-lpac-node-readonly-contract.md`，须先完成真实合成正例、恶意父/子/孙进程、文件/网络/注册表/COM/WMI/breakaway、资源上限、取消、launcher/daemon 中断及重启恢复，再闭合公共工具到共同 Gate/Close 的实际生产链路，并同步源码、模板、Agent/Skill、安装器和固定编译资产。每个阶段保留不足项；库测试通过不代表入口或部署可用。原 WI、审批、权限撤销和主线合并前置条件保持有效，不能因新增执行能力自动完成任务。

### 9.2.2 单项注册表权限的合成实验（D21）

只允许在自有合成环境使用独立实验profile `windows-lpac-node-readonly-registry-read-experiment/v1`，相对D20仅增加由Windows派生并经实际token核验的恰好一个registryRead capability。它可能扩大系统注册表读取面，不是单键白名单，不承诺仅Winsock可读。文件/输入/私有profile仍无应用写权限；无网络/COM或其他扩展能力；不修改已有系统/业务ACL、不安装驱动或改变系统功能。固定Node、最小环境、独立SID/profile/Job、预算、输出、原始回执与清理要求保持D20约束。

先以未调试的固定合成正例取得实际退出事实，再用本次owner唯一新建、只含假值的文件/注册表/loopback哨兵测试边界；不读取真实凭据。宿主假配置/凭据可读写、网络通达、额外capability、未知资源或残留进程均不通过，不增加第二项权限兜底。失败和中断保留独立Attempt，不改D20历史结果。调试改变时序，其trace不能替代未调试验收。

该实验profile不得被业务Plan选择，不接生产工具、Gate、部署或原WI，不推进工作流或放行代码权限。实验成功不等于完整隔离矩阵通过；是否采用进产品须依据完整证据重新裁决，D18只读与D20生产边界仍有效。

### 9.2.3 严格单进程首期候选（D22）

产品负责人选择单进程首期方案，取代未通过的多进程首期候选；旧D20零capability和D21多进程实验及其失败保留。新的合成候选标识为 `windows-lpac-node-single-process-readonly/v1`，尚不注册为业务profile。只支持不创建子进程、无第三方依赖的只读Node内置测试及能证明原证据语义的冻结内联验收；需要子进程、原生扩展、第三方框架、文件写入、服务或网络的命令明确拒绝，不自动切换普通宿主。

仅Windows x64和已固定原始字节的Node24.19。独立LPAC SID/profile、恰好由系统派生并核验的registryRead一个capability、最小环境、无应用文件写入和网络边界沿用D21；该能力不是注册表白名单，不追加其他能力、不修改已有系统/业务ACL。以DETACHED_PROCESS挂起创建，在恢复前核验实际LPAC、Job和child-process restriction的NoChildProcessCreation=1，未知值或额外策略位不得通过；只继承空stdin和有界stdout/stderr，不能向应用泄露特权进程/控制句柄，Node禁止native addons。Job进程上限1、总提交内存1GiB、stdout/stderr各1MiB、墙钟至多120s，合成限额测试可更低。控制台或其他绕行创建、额外成员、失效策略、未知退出或资源残留一律不能passed；采样后终止不替代创建前限制。

单文件内置测试可采用显式冻结的相对输入路径、preserve-symlinks、TAP和 `--test-isolation=none` 等必要归一化，但必须同时记录原声明、实际argv、冻结输入和证据语义核验；该参数不对所有原命令自动等价。不能证明原Task证据语义时保留not_executed，由原owner处理合同冲突，不手改封存Task、源码测试或降低验收。源/计划/资产/回执的新鲜度、真实owner、权威状态、HardStop、独立验证许可、共同Gate/Evidence/Formal Version/Close消费及部署资产要求继续沿用§9.2.1。

新配置须独立完成固定CJS/ESM/TypeScript正例、所有文件/别名/假凭据和注册表拒绝、网络/COM/native创建、策略override/可信父进程特权句柄/控制台绕行拒绝、进程1及墙钟/内存/输出/取消、最后Job句柄关闭、真实launcher/Daemon崩溃重启和清理中断恢复。禁止将旧多进程后代正例计为新配置覆盖；新配置禁止创建后代，须实际证明拒绝并确认没有额外成员。需要管理员的新夹具仍须单独具体授权；可只读复用已核验的边界外链接，不改旧ACL，以宿主可读和当前输入正控制区分有效拒绝与夹具缺失。

先更新从属合同并通过完整新矩阵，再依据完整证据作D21要求的独立生产采用裁决，之后才接产品工具、共同消费者、发布部署及原WI。本次范围决定本身不启用产品执行，也不代表原Task005或整体规格已经通过。

### 9.2.4 严格单进程能力的产品采用（D23）

产品负责人依据D22完整合成隔离矩阵，批准将 `windows-lpac-node-single-process-readonly/v1` 接入产品并继续完成正式工具、共同消费者、安装部署及原WI验证。D20零capability和旧多进程失败原样保留；本采用决定不把合成launcher变成业务工具，也不宣称产品验收已完成。D22固定Node24.19、Windows x64/LPAC/单registryRead、创建前child policy1、DETACHED、no-addons、Job1及文件/网络/预算边界保持不变；未知或不支持的命令不得降级执行。

sf_verification_plan只能由实际sf-orchestrator创建；sf_verification_run只能由实际sf-verifier消费，强制身份核验不依赖enableRBAC，不信任调用参数或context自报agent。身份必须从Runtime已有绑定或经可信OpenCode运行事实证明，绑定项目、会话及实际调用；无法核验即拒绝。Plan绑定已批准Task及独立只读验证许可，与代码写许可分离，只在implementation_running/verification_running合法阶段工作，不推进状态。真实StateManager、HardStop、项目/WI/PSV/Manifest、按 §9.2.6 区分的 Git 或 filesystem 源身份、完整输入和执行资产在计划、运行前后及消费时一致；源或许可漂移使结果失效。

执行期间持续复核实际工具调用的running归属；取消、调用结束或归属无法核验时，Runtime必须沿受控取消路径停止任务，不能仅依赖宿主HTTP断连事件。版本化不可变调用lease与执行回执共同绑定，由共同消费者核验；没有完整有效lease的执行不能作为passed证据。

Runtime验证owner保留不可覆盖的计划、Attempt、原始输出及受信回执，禁止Agent通过artifact写入或不可信stdout伪造。运行只消费已校验计划和固定资产，调用者不能指定宿主程序、脚本、环境、cwd或额外预算。原命令、有限解析版本、实际argv及其验收语义一并保存；不能证明语义保持则not_executed。取消、超限、崩溃、清理未知和无数值退出不能通过；恢复须先核验资源归属、稳定进程身份和历史链，不覆盖失败或补写成功。

对已批准Task的只读文件存在性与有限grep检查，可以按从属合同`finite-posix-readonly-predicate/v1`证明当前冻结输入的原判定和输出语义，再归一化为同一受限Node内联验收。必须显式记录归一化，实际数值退出来自隔离Node，不能冒称已运行shell/grep；不支持或有歧义的声明继续拒绝，sf_safe_bash边界不变。

Verification Report、Evidence Manifest、Verification Gate、Formal Version和Close必须使用共同执行证据校验器，核验计划/源/资产/回执身份、新鲜度、实际owner/状态/许可及完整终止，真实拒绝篡改、复制、越权、HardStop和陈旧结果。完成SP-I01及固定编译资产/模板/Agent/Skill/登记/安装器一致性的SP-D01、安装后新Daemon真实正反例与中断恢复后，方可在原业务启用。优先恢复原WI，由合法owner重新核验Task005及其余验收的原命令语义，不创建重复WI、不手改封存Task、不自动补写implementation_done/verification_done或跳过Gate/Audit/Merge/Close。

另批准一次Bootstrap自身故障的有限恢复：真实跟踪文件清单超出spawnSync默认缓冲引发ENOBUFS时，仅为该自修复将输出上限显式设为32MiB，并验证大于1MiB完整清单及超限/失败仍阻断；真实READY前不进行其他产品写入。此恢复不放宽后续Bootstrap门禁。

### 9.2.5 有限单调计时观测（D24）

产品负责人批准有限恢复方案：在 D23 已采用的固定 Windows x64 单进程 LPAC 配置内新增精确、版本化的同步调用耗时观测，不增加执行权限或预算。允许的时钟仅为测试入口中由字面量 `require('node:perf_hooks')` 解构取得的不可变 `performance` 绑定及无参数 `performance.now()`；不得使用绝对时钟、全局 performance、Date、process/hrtime、其他成员、别名、逃逸或动态加载。

计时入口只使用固定 node:test / node:assert/strict 绑定，一个无参数同步测试回调内连续记录起点、调用一次冻结本地核心函数、记录终点减起点、对差值作正有限毫秒字面量上限断言。上限不得超过既有墙钟预算；具体允许 AST 形态及不可逃逸证明由从属合同冻结。它证明固定隔离环境下该次同步调用的观测和数值判定，不证明跨机器相同耗时，也不把计时观测冒称为无主机观测。

旧命令仍产生原 `readonly-node-command/v1` 与原证明；新增计时命令使用 `readonly-node-command/v2` 和 `single-file-bounded-monotonic-observation/v1`，严格配对并绑定完整输入，所有共同消费者重新编译和验新。Plan、Attempt、Lease、Receipt 的既有外层合同及原生隔离配置不因嵌套命令证明增加而机械升版；旧有效记录仍按原合同核验。未知版本、规则混用或不能证明语义保持时继续拒绝。

必须完成正反例、绑定与逃逸攻防、旧 v1 回归、共同消费者和取消恢复检查、三平台全量回归，以及正式部署后真实角色工具和固定 LPAC 数值正反例，再恢复原 WI 的候选准备。非 Windows 平台不冒称运行 Windows 后端。此次决定授权产品能力修复与验收后部署，不批准业务 Candidate、不创建重复 WI、不手改 Runtime 真相源、不授权业务代码；完整业务候选与必要 Gate 就绪后仍须另行显式批准。

### 9.2.6 冻结 filesystem 模式的验证源身份（D25）

产品负责人批准有限 filesystem 验证扩展。Code Permission owner 继续独占版本控制模式、governance scope 与 filesystem baseline；Verification owner 只读绑定这些已存在的事实，不迁移模式、不初始化 Git、不改已批准 Task、不扩大 LPAC 能力。能力完成产品验收和正式部署后，重新读取原 WI 的真实权威状态和 owner，从合法断点恢复；不得因历史恢复说明而重放已经完成的 Candidate、批准、合并或实施。

旧 Git 源保持 verification-plan/v1 的严格字段和身份域。新增 verification-plan/v2 只承载显式 verification-filesystem-source/v1，不伪造 HEAD/分支或把 filesystem 对象塞入旧 Git 结构；嵌套命令 v1/v2 独立演进。Attempt、Lease、Receipt 未变的字段合同继续 v1，以不可变 planId/sourceIdentity 绑定并由全部消费者严格校验。旧 Git scope 缺少模式字段可沿用既有 Git 前提；显式未知模式拒绝，filesystem 必须明确冻结，不从 .git 是否存在推断或自动恢复旧模式。

filesystem 计划必须绑定原 WI/PSV、原始 scope/baseline 哈希、支持的 baseline 2.0/SHA-256、项目物理身份、有界完整源清单与所选输入原始字节。baseline 表示实施前快照，不要求当前合法实现等于历史内容；其治理记录不成为应用输入。使用专用严格扫描器，不复用会跳过读取失败的审计扫描器。仅复制字面量可达代码和必要祖先 package.json；不读取无关文件内容，不把完整项目、治理或凭据树交给应用。

扫描必须证明路径、目录/文件类型、物理设备/文件身份及所选字节，拒绝大小写/平台别名、软/硬链接、reparse、特殊文件、越界、读取不完整与超预算。项目根或源子树出现 Git 元数据、原 WI 出现 Git context、模式/scope/baseline/Task/审批/源清单/所选内容漂移时失败关闭；不得降级到 Git 或普通宿主。项目边界外的祖先 Git 仓库不用于推断该 WI 模式。根 .specforge 只核验物理治理目录，其内容由权威 owner 读取，永不成为应用清单。

源采集的第一方 Windows 物理检查须由构建期固定、哈希核验的 launcher 承担，受 owner 私有请求和数值预算约束；只读控制侧检查不增加应用能力、任意 shell 或新的用户工具。计划、prepare、执行前后和共同消费均重验模式/权威/源/资产。既有真实角色、StateManager、HardStop、独立只读许可、租约、取消和恢复规则不变；代码写许可撤销不等于撤销独立验证许可。

验收必须包括不变的 Git 旧合同、版本混用拒绝、完整清单与同大小/mtime内容替换、物理身份和链接攻击、权限/状态/撤销/取消恢复、真实 Windows 无 Git 普通与计时正例和 50ms 数值失败，以及 Report/Evidence/Verification/Formal Version/Close 共同消费者。三平台全量回归、发行验证和正式安装后新 Daemon/专业工具验收完成后才恢复原业务。此决定不提供未执行的性能或浏览器证据，不授权业务返工或更宽执行能力。

### 9.2.7 有限本地数据与键域证明（D26）

产品负责人批准有限语义扩展：在 D23–D25 原有固定单进程 LPAC、真实 owner、状态、独立验证许可与冻结源身份边界内，新增可证明本地数据来源的只读下标访问及有限记录键读取；不修改已批准业务 Task，不增加权限、capability、网络、文件写入或预算。不能证明的来源、改写、别名和逃逸保持拒绝。

新增 readonly-node-command/v3 严格配对 single-file-finite-local-keys/v1，仅用于冻结 CJS node:test 本地源码图。数字字面量或经词法绑定与完整写入检查证明的循环数值索引，只能读取封闭本地数组；精确 Object.keys 只接受可证明未逃逸、未改写的普通本地记录，包括冻结 CommonJS 对象字面量导出。键域必须有限且排除全部现行危险属性，不能把任意字符串或宿主对象纳入证明；下标写入、未知调用、getter/setter、原型反射、动态导出和 Object 别名均拒绝。仅有解析成功不等于执行或验收通过。

旧 v1/v2 有效声明与记录保持原身份及验证语义；当前 v3 不承接计时/新键组合。原命令和源字节不重写，实际执行仍使用固定 Node 与原隔离配置。Runtime、Report、Evidence、Gate、Formal Version、Close 使用相同严格版本配对、重新编译与新鲜度判据。安全拒绝诊断须在正式 detached 部署可获取，仅允许有界阶段与原因枚举，不回显源、路径、堆栈、任意异常或提供方内容。

先完成合同、实现、正反例与完整三平台回归/发行、官方安装和真实 OpenCode 专业工具 LPAC 验收，再部署并从原 WI 的真实断点继续；不重放已成功恢复或把原业务未执行证据记为通过。Verifier 指令须与 §6.6 的既有原始观测产物所有权一致，Runtime 私有执行回执仍不属于 Agent 写入面。

### 9.2.8 有限冻结 UTF-8 数据读取（D27）

产品负责人批准在 D23–D26 的原隔离、权限、真实 owner 和冻结源链中增加有限数据读取。新增 readonly-node-command/v4 严格配对 single-process-frozen-utf8-read/v1，仅接受 node -e 的封闭同步语法：const 绑定字面量 require('fs') 或 require('node:fs')，其引用仅限直接 readFileSync(字面量规范相对路径, 'utf8')；字符串常量与读取结果、有限字符串数组的 const for-of、includes、布尔条件、字符串连接、直接 console.log/error 和字面量 process.exit。未知语法、动态路径、解构、别名、重绑定、逃逸、反射、其他 fs API 和通用宿主对象均拒绝。

Runtime 从当前审批绑定的完整 Task 文件集合与同 WI/PSV 的冻结 governance_scope.allowed_write_files 取交集，形成数据白名单；允许同 WI 跨 Task 的已批准文件读取，不接受调用者提供权限。仅完整、严格 UTF-8 普通文件可进入数据图，路径必须规范且精确匹配；治理、Git、依赖、用户私有路径、设备、大小写别名、链接、reparse、多硬链接、特殊文件、缺失及超预算均拒绝。数据与 JavaScript 源分别证明，不能把文档当代码解析或跳过物理身份。数据边与原始字节哈希进入现有 Git/filesystem 源身份、plan、冻结复制清单及执行前后新鲜度检查；应用只能读取 owner 的冻结副本。

原命令、Task、源字节及旧 v1/v2/v3 canonical 身份保持不变。Runtime、Report、Evidence、Gate、Formal Version、Close 共同严格校验 v4 配对并根据同一权威白名单和冻结字节重新证明。任何混版、漏绑定、漂移或未知结果均拒绝，不生成 passed。固定 Node、LPAC、registryRead、Job1、无写盘/网络/子进程及全部现有预算保持不变；不增加工具、状态边、角色、代码许可或 Candidate 批准。

完成正反例、攻击/陈旧/混版回归、旧版本回归、完整本地及三平台发行验收、正式安装一致性与真实 OpenCode 专业工具的 LPAC 数值正反例和恢复验收后，才能恢复原 WI 的真实执行断点。编译成功、合成材料或传输成功不构成原业务证据。公开发布另需用户授权，不包含在本次有限语义裁决中。

### 9.2.9 治理原件完整读取与有界策略拒绝停止

治理文件的完整读取由 Daemon 的受控 `sf_governance_read` owner 提供，不扩大 D18、验证沙箱或应用文件权限。首期仅允许真实 sf-orchestrator、sf-requirements、sf-design、sf-task-planner 在现有 WI 中读取 Candidate Manifest 唯一登记且非删除的候选原件，以及该 WI 的 `implementation_baseline.json`；不接受任意路径，不读取 Runtime 私有历史、用户配置、凭据或其他 WI。读取受真实调用／角色／目录身份、权威 WI、已有 HardStop 与恢复互斥约束；不能凭调用者自报身份放行。

同一受控工具另允许上述角色读取当前活动 WI 对应的正式模块契约。artifact 必须精确等于 `.specforge/project/modules/<MODULE_CODE>/contracts.json`。Daemon 按规范模块码派生路径，核对权威 WI、Candidate Manifest 唯一的 `module_contract` 替换条目、模块码、候选路径与正式目标，以及正式 Spec Manifest 中唯一的模块登记与契约路径。WI 的基线规格版本及正式清单原字节 SHA-256 前置条件必须与当前正式清单一致。正式契约应符合模块契约 Schema，文件和各条目均归属该模块。不得以候选副本、路径别名或调用者提供的摘要代替正式原件。每块均核验两份清单与正式原件，版本绑定它们的物理身份和原字节摘要。身份歧义、漂移或无法核实均拒绝，沿用下述停止与恢复规则。

`governance-artifact-read/v1` 每次以同一打开文件核验普通单链接文件、祖先无链接、有限大小、严格 UTF-8 和读取前后物理身份。单文件至多 1 MiB，每块至多 2048 原始 UTF-8 字节，不在码点中间切割、不格式化、不补写、不静默截断。响应绑定原路径、完整文件 SHA-256、物理身份与 Manifest 身份派生的版本、偏移、下一偏移、块哈希及 EOF。后续块必须带前一版本，任何源／Manifest 漂移拒绝，不能跨版本拼接。全部连续块至 EOF 才构成完整读取；字节身份不证明业务语义或 Candidate 验收。依赖状态迁移的读取必须等待迁移真实完成，再重新读取；旧读回执不得冒充迁移后原件。

首期终止性拒绝只覆盖两类结构化结果：Runtime 明确识别的 D18 治理路径读取拒绝 `READ_PATH_REQUIRES_CONTROLLED_OWNER`，以及通过真实调用身份和当前 WI 核验后的 `sf_governance_read` 无法完整提供原件（包括缺失、非法路径／编码／链接／预算／游标和源漂移）。后者使用 `GOVERNANCE_ORIGINAL_READ_UNAVAILABLE`，不是普通业务文件不存在；普通工具错误、模型限流或任意自然语言“停”不自动解释成同一政策。Runtime 必须先以真实调用链绑定当前 WI、触发会话及原用户会话，落入现有 WI HardStop，再通过中立运行时取消能力停止该调用链的生成，保存真实取消确认或失败；不能仅返回 success=false 并让同一生成继续尝试工具。拒绝之后该受影响调用链的普通原生读取／委派／写入也不得旁路继续；其他项目或独立会话不受此 WI 停点扩散。取消失败不能报告已停，也不能撤销锁存。受控只读诊断和现有 sf-hard-stop-resolve owner 的权限不扩大。

恢复复用现有 HardStop owner、权威事件状态与 resolution 历史；不自动解除、不重发已保存指令、不重复成功步骤、不新增 Gate 修复预算。只能在原受控读取能力已验证、明确处置原拒绝且恢复动作仍属批准范围时从原 WI 断点恢复。不得通过修改冻结 Task、拷贝历史 Gate 回显拼凑原件或放宽访问权限完成修复。完整验收必须覆盖长单行、多字节边界、完整拼接及哈希、跨页漂移、非法身份／路径／链接／超限、真实 OpenCode 拒绝后取消与后续工具阻断、取消失败和恢复、既有 D18／D31／LPAC 回归及部署副本一致性。

## 9.3 HardStop

HardStop 是 recoverable safety latch，不是“任务永久结束”。

规则：

- 触发后危险动作及其依赖动作停止。
- 不允许绕过或手工删除锁存事实。
- 恢复必须记录 resolution evidence。
- 解除 HardStop 前必须由 StateManager 重放保留事件并读取该 Work Item 的权威状态；不得以 state.json 或 status 字段替代。状态 owner 缺失、历史损坏或无法确认该 Work Item 状态时，保留停点且不得追加成功恢复记录。恢复记录和 resume context 使用该次读取的权威状态。
- 恢复后重新读取 authoritative state 并从合法 resume point 继续。
- 只有没有安全恢复路径时才进入 blocked。

## 9.4 Git 忽略、可再生产物与实施范围修订

Git ignore 决定、业务代码写权限和可再生产物排除是三个不同的治理事实，不得互相冒充：

- `git_ignore_decisions.json` 保存产品负责人或用户确认的 track / ignore 决定；`ignore` 决定必须由受控 Tool 同步应用到项目根 `.gitignore`，只记录决定但未生效不构成排除依据。
- `changed_files_audit` 只有在决定文件与根 `.gitignore` 均有当前哈希来源、目标路径属于已知可再生产物类别、Git 实际判定为 ignored 且文件未被跟踪时，才可把该路径从业务代码范围中排除。
- dependency lockfile 不默认等于业务代码，也不默认等于可丢弃缓存；必须显式选择 track，或显式选择 governed-ignore。普通源文件、配置和文档不能借 ignore 决定绕过 changed-files audit。
- 实施中发现新的业务代码路径时，必须通过 `code_permission extend` 在既有 Module / Design / Contract 治理范围内修订 allowed-write scope，并记录原因、增量文件和修订后的完整范围。新增 Module 或扩大上位治理范围仍须回到规格变更链，不能用 permission extension 绕过。
- 原 Work Item 因上述能力缺口进入 HardStop / blocked 后，修复能力并验证通过时必须恢复原 Work Item 和原证据链，不创建替代 Work Item，也不删除原始 blocked 记录。

---

# 10. OpenCode Integration

## 10.1 First-party Thin Plugin

Thin Plugin 是 OpenCode 侧第一方连接组件，只负责：

- 连接已运行 Daemon
- 注册/关联 Project Context
- 转发所需 OpenCode runtime events/context
- 调用 Daemon 治理 Tool/API
- 报告 Daemon connection failure

Thin Plugin 不等于第三方 Plugin Loader。

插件注册不得隐式执行项目初始化；必须先通过 ProjectManager 的布局与 Schema 检查。被拒绝的注册不得创建或规范化 Project Spec。

注册返回 `409 PROJECT_NOT_INITIALIZED` 表示服务已响应但项目等待受控初始化，不得标记为 Daemon 不可达。传输层必须保留可验证的 HTTP 状态和结构化业务码，不能从自由文本猜测该状态或把原始响应正文写入普通诊断。Thin Plugin 只提示一次初始化入口；等待期间普通 runtime events 与 compaction 不得反复注册或刷屏，Write Guard 仍须等待原 owner 的明确裁决。

当前宿主发出 `sf_project_init` 的已完成工具事件后，Thin Plugin 可重新请求注册；同一 session/call 完成通知须去重，并发请求共享一次注册。完成信号只触发复核，不代表初始化成功或授予权限；ProjectManager 仍执行同一布局与 Schema 检查，继续拒绝时保持等待，允许后续新的初始化完成调用再次恢复。较新的完成信号若与较早的拒绝请求交错，不得丢失恢复；注册获准后才转发后续事件。该恢复不启动 Daemon、不自动初始化项目、不创建 Work Item。

对于旧布局注册在拒绝前已产生初始化写入的历史事故，Project Init owner 可通过显式 `reconstruct_git_baseline` 动作执行受控基线重建。此动作必须绑定不可变事故快照的 SHA-256、完整 Git 提交身份和操作者明确接受“Git 内容重建而非历史原始字节还原”的原话；仅允许处理初始化 owner 拥有的文件，保留当前字节与审计记录，逐文件核对事故快照哈希。已跟踪文件必须由本地 Git 对象复核基线；新建文件必须不在基线提交中且仍匹配初始化模板，移入恢复归档。链接、范围外路径、哈希漂移、缺失基线或并发恢复必须失败关闭。重试只能接受已归档计划记录的原状态或目标状态，不得覆盖后续变更。此动作不注册旧布局、不迁移布局、不推进 Work Item、不解除 HardStop；恢复失败必须保留计划与已完成步骤供同一 owner 恢复。

部署边界：

- Thin Plugin 只安装在 `<OpenCode config>/plugins/sf_specforge.ts`，作为用户级全局插件被 OpenCode 发现。
- 项目初始化不得向 `<project>/.opencode/plugins/` 复制或生成 SpecForge Plugin，避免同一进程重复注册 hooks、事件或工具。
- 可测试的依赖注入实现位于 `<OpenCode config>/sf-user/lib/`；OpenCode 自动发现入口只能暴露一个唯一 Plugin 函数值。

## 10.2 OpenCode Adapter

OpenCode Adapter 是当前目标架构中唯一 OpenCode-specific LLM Kernel adapter。

依赖方向：

~~~text
Daemon
→ neutral LLM Kernel contract
→ OpenCode Adapter
→ OpenCode
~~~

职责包括：

- spawn/manage OpenCode-side agent/session operations required by Runtime
- session translation
- prompt delivery
- prompt delivery 确认消息已被接收，不表示模型、工具或工作流已经完成。生成请求须采用异步交付，传输有界期限不能包含整个模型执行生命周期；noReply 上下文注入仍须先确认持久化顺序。后续完成、模型错误和取消必须由真实事件或消息事实分别验证，不得自动重发超时或被拒绝的生成请求，不得把接收确认当作通过证据。取消未获外部 owner 明确成功确认时必须保留失败，不能把会话标记为已取消。
- event subscription/translation
- capability discovery
- capability discovery 必须读取 OpenCode 已连接 provider 的实际模型字段；未知模型、服务不可用或响应不完整必须明确失败，不得根据模型名称编造上下文长度、视觉或工具能力。
- 必需 provider 身份、上下文、视觉和工具字段缺失或非法时继续失败关闭；接口未提供的可选能力必须明确为未知，不能把未知当成支持或不支持。中立能力合同以 `null` 表达未知；`streaming` 与 `jsonOutput` 分别描述流式输出和受约束 JSON 能力。普通文本包含 JSON 不证明受约束 JSON 支持。当前 `/provider` 未提供这两项时返回未知；只有明确证据才能返回布尔值。能力合并、查询、缓存和 HTTP 序列化必须保留此区别，新证据优先于旧缓存。`outputFormats` 是可选用的文本呈现/已证实格式列表，缺少 JSON 条目不等于证明模型不支持 JSON。
- OpenCode compatibility/version isolation

OpenCode-specific type 不得泄漏到 Daemon core contract、Project Spec 或 workflow state。

状态：

~~~text
ENABLED
~~~

Daemon production consumer、release `specforged` 部署链和 OpenCode 1.18.34 端到端验证已经完成；OpenCode Adapter 当前作为正式集成能力启用。

OpenCode Adapter 同样不得管理 Daemon 生命周期。

---

# 11. CLI

CLI 是 Daemon 的客户端和部署运维入口，不是独立治理 Runtime。

CLI 可以承担：

- human-readable command surface
- machine-readable JSON surface
- Daemon status/start/stop 等由部署层授权的 lifecycle command
- health/doctor/diagnostic command
- workflow/project operations through Daemon contract

当前正式 CLI 只发布与现行 Daemon/部署合同一致的命令。依赖未注册 `/jobs`、`/api/specs`、`/api/webhooks` 或 `/api/plugins` 路由的历史命令组不得出现在正式解析器或帮助中；未来发布须先定义、实现并端到端验证完整 Daemon 合同。

CLI 不得：

- 自建第二套 workflow state
- 绕过 Daemon 直接推进治理状态
- 直接写 Project Spec 权威文件
- 把 ~/.specforge 重新设为当前 user-level root

npm global installation 可以作为开发或未来分发技术选择，但不是当前产品部署合同。

---

# 12. Installer / Distribution

## 12.1 正式安装模型

当前正式部署方式是 SpecForge user-level installer。

Installer 必须：

- 使用 release manifest 定义唯一安装集合。
- 验证 source/install bytes 和哈希。
- 升级是否跳过受管文件必须核对当前实际目标与已验证 release manifest 的大小和哈希，不得只比较新旧清单；缺失或漂移目标须由正常安装事务修复。生成安装清单前必须逐项核对完整目标集合，缺失、非唯一普通文件或字节不匹配时拒绝，不得漏项或将漂移字节登记为发布内容。
- 将 OpenCode 侧资产安装到 OpenCode config root 的对应 agents/tools/plugins/skills 位置。
- First-party Thin Plugin 只安装到 OpenCode config root 的 plugins 目录，不生成项目级副本。
- 将 SpecForge 私有用户级资产安装到 sf-user。
- 将 specforge-manifest.json 写在 OpenCode config root。
- 支持 install / upgrade / verify / uninstall 的清晰边界。
- 升级使用原子替换或等价不会留下半安装状态的机制。
- 不创建 ~/.specforge 当前运行树。
- 安装和升级成功回执必须显示 CLI 二进制目录，并判断当前 shell 能否直接解析 `specforge`；不可解析时必须给出可复制、幂等的一次性 PATH 配置命令。
- PATH 是用户拥有的环境状态，不属于文件安装事务；Installer 不得静默改写 PATH。用户明确执行配置命令后，正常操作入口必须是短命令 `specforge`，不得要求日常记忆绝对路径。

## 12.2 安装完整性与版本

Installer Manifest 是已安装共享组件的正式安装清单。

verify 证明安装完整性；是否为最新版本必须通过显式版本/升级检查判断，不能混淆两者。 清单存在无效文件条目或安装集合为空时，verify 必须拒绝，不得丢弃条目后对缩小的集合报告完整性通过。

---

# 13. Service Management 与 Host Profile

## 13.1 Service Management

Service Management 负责部署层 Daemon/service lifecycle、health check、graceful shutdown 和必要的 reconnect policy。

它不得让 Thin Plugin 获得共享 Daemon lifecycle ownership。

当前 Service Management 的 OS service lifecycle 范围仅为 Linux `systemd --user`。Windows 上的直接 Daemon 进程启动不等同于 Windows 系统服务管理；当前产品不集成、下载、分发或要求 NSSM。

正式 CLI 生命周期入口为 `specforge daemon start --detach`、`specforge daemon status`、`specforge daemon restart` 和 `specforge daemon stop`。CLI 未进入 PATH 时，安装成功回执与派生安装文档负责提供一次性环境配置；Thin Plugin 仍不得代替 CLI 或 service manager 管理 Daemon。

## 13.2 Host Profile

Host Profile 只记录当前机器/运行环境能力，位置：

~~~text
<OpenCode config>/sf-user/host-profile.json
~~~

Host Profile 不是 Project Spec，也不承载 workflow state。

---

# 14. Observability

Observability 为 Runtime 提供中立事件、日志、诊断和策略 Contract。

必须保证：

- workflow authoritative events.jsonl 由 StateManager/Daemon owner 管理。
- Observability 不建立第二套 authoritative workflow WAL。
- 日志和诊断可以引用状态事实，但不能通过日志内容反向推进状态。
- sensitive token/credential 不得写入普通日志。
- 配置日志只记录安全的结构信息；原始配置值、嵌套对象和可能包含输入片段的解析错误不得直接进入日志。
- Gate、Permission、HardStop、Tool 和 lifecycle 重要拒绝应有可审计事件。

---

# 15. Persistent Schema Validation

当前产品保留 schema validation，但不保留 Migration 产品模块。

规则：

- 每类持久化文件必须有明确 owner。
- owner 必须声明或引用当前支持的 schema/validator。
- 已存在文件在首次读取/写入前应执行适当 precheck。
- corrupt、unknown 或 unsupported schema 必须 fail closed，并给出可诊断错误。
- 不允许为了“自动兼容”静默改写未知旧格式。
- schema validation contract 可以由中立 foundation 或各 file owner 共享实现，但不得因为复用代码而恢复 Migration 产品责任。
- 将来确需数据转换时，按 Future Capability Registry 重新立项。

---

# 16. Version Unification

Version Unification 当前只负责仓库/运行 artifact 的 code version 单一读取与必要的一致性检查。

它不负责：

- Project schema migration
- installer manifest ownership
- release scope ownership
- legacy data compatibility chain

Installer manifest 由 Installer owner 管理；release set 由 Release Governance 管理。

---

# 17. Release Governance / Scope Gate

Scope Gate 属于 Release / Build Governance，不属于业务 Runtime。

职责：

- 验证批准的 current release set。
- 检查 package exports、clean build、release manifest、installer set 和禁止能力是否越界。
- 作为 release precheck 的组成部分。

Scope Gate 不得：

- 读取 .kiro 作为产品范围 authority。
- 自己定义哪些产品模块应当存在。
- 作为 runtime feature flag / business scope registry。

Release precheck 的产品范围输入必须来自本 Product Specification / Authority Registry 的结构化 release mapping，而不是旧 V6 Kiro 文件。

---

# 18. 当前模块状态

| Component | Current product status | Role |
|---|---|---|
| @specforge/daemon-core | CURRENT_CORE | Runtime host / state / API / tool dispatch |
| @specforge/workflow-runtime | CURRENT_CORE | Workflow orchestration |
| @specforge/permission-engine | CURRENT_CORE | Permission decisions / write policy decisions |
| @specforge/configuration | CURRENT_SUPPORTING | Deterministic configuration |
| @specforge/observability | CURRENT_SUPPORTING | Neutral diagnostics / event contracts |
| @specforge/opencode-adapter | ENABLED | OpenCode isolation adapter |
| @specforge/cli | CURRENT_CLIENT | User/machine client and deployment operations |
| @specforge/types | CURRENT_FOUNDATION | Neutral shared types/path contracts |
| @specforge/host-profile | CURRENT_FOUNDATION | Host capability facts |
| @specforge/service-management | CURRENT_SUPPORTING | Deployment lifecycle / health |
| @specforge/version-unification | CURRENT_SUPPORTING | Code version truth |
| @specforge/scope-gate | RELEASE_GOVERNANCE | Build/release boundary validation |
| First-party Thin Plugin | CURRENT_INTEGRATION | OpenCode → Daemon connection bridge |
| User-level Installer | CURRENT_DELIVERY | Official installation/upgrade surface |
| @specforge/migration | REMOVE_CURRENT | Not a current product module |
| @specforge/multimodal | REMOVE_CURRENT / FUTURE | Future capability only |
| @specforge/self-healing | REMOVE_CURRENT / FUTURE | Future capability only |
| @specforge/plugin-loader | REMOVE_CURRENT / FUTURE | Future third-party extension capability |
| OpenClaw | FUTURE | External integration candidate |

Package existence does not override this status table.

---

## 18.1 Current Release Machine Projection

下列机器块是本 Product Specification 的 release-surface 投影。它与本文件属于同一权威源，不是独立 release scope 文档。

Scope Gate 只能从本块读取 current release classification，并将 source hash 绑定到本 Product Specification 当前字节。implementation matrix、Kiro、代码和测试不得成为替代 source。

<!-- SPECFORGE_RELEASE_AUTHORITY_ITEMS:START -->
```json
{
  "schemaVersion": "1.0",
  "releaseId": "specforge-current",
  "complete": true,
  "itemGroups": [
    {
      "ids": [
        "@specforge/daemon-core",
        "@specforge/cli",
        "@specforge/workflow-runtime",
        "@specforge/permission-engine",
        "@specforge/observability",
        "@specforge/opencode-adapter"
      ],
      "classification": "CURRENT_RELEASE_CORE",
      "requiredSurfaces": [
        "package_export",
        "clean_build",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "@specforge/types",
        "@specforge/configuration",
        "@specforge/service-management",
        "@specforge/host-profile",
        "@specforge/version-unification",
        "@specforge/scope-gate"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "package_export",
        "clean_build",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "@specforge/plugin-loader",
        "@specforge/self-healing",
        "@specforge/multimodal"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "runtime:specforged",
        "runtime:specforge",
        "plugin:sf_specforge"
      ],
      "classification": "CURRENT_RELEASE_CORE",
      "requiredSurfaces": [
        "clean_build",
        "installer_asset",
        "release_manifest",
        "runtime_entry"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "release:installer",
        "release:release-manifest"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "clean_build",
        "release_manifest",
        "runtime_entry"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "runtime:current-config"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "runtime:handshake"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "runtime_entry"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "workflow:feature_spec"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "dynamic_registry",
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "workflow:architecture_change",
        "workflow:bugfix_spec",
        "workflow:change_request",
        "workflow:contract_change",
        "workflow:feature_spec_design_first",
        "workflow:investigation",
        "workflow:ops_task",
        "workflow:quick_change",
        "workflow:refactor",
        "workflow:spec_migration"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "agent:sf-orchestrator",
        "agent:sf-requirements",
        "agent:sf-design",
        "agent:sf-task-planner",
        "agent:sf-executor",
        "agent:sf-debugger",
        "agent:sf-reviewer",
        "agent:sf-verifier",
        "agent:sf-knowledge",
        "agent:sf-analyst"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "dynamic_registry",
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "agent-template:_AGENT_BASE"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "agent:sf-investigator",
        "agent:sf-evidence-collector",
        "agent:sf-extension"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "skill:sf-intake",
        "skill:sf-workflow-feature-spec",
        "skill:superpowers-brainstorming",
        "skill:superpowers-writing-plans",
        "skill:superpowers-systematic-debugging",
        "skill:superpowers-code-review",
        "skill:superpowers-verification-before-completion",
        "skill:superpowers-knowledge-extraction"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "dynamic_registry",
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "skill:sf-workflow-architecture-change",
        "skill:sf-workflow-bugfix-spec",
        "skill:sf-workflow-change-request",
        "skill:sf-workflow-contract-change",
        "skill:sf-workflow-design-first",
        "skill:sf-workflow-investigation",
        "skill:sf-workflow-ops-task",
        "skill:sf-workflow-quick-change",
        "skill:sf-workflow-refactor",
        "skill:sf-workflow-spec-migration",
        "skill:superpowers-subagent-driven-development",
        "skill:superpowers-tdd",
        "skill:superpowers-engineering-lessons"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_artifact_write",
        "tool:sf_batch_verify",
        "tool:sf_changed_files_audit",
        "tool:sf_close_gate",
        "tool:sf_code_permission",
        "tool:sf_contract_register",
        "tool:sf_design_gate",
        "tool:sf_doc_lint",
        "tool:sf_doctor",
        "tool:sf_gate_run",
        "tool:sf_governance_read",
        "tool:sf_hard_stop_resolve",
        "tool:sf_knowledge_base",
        "tool:sf_merge_run",
        "tool:sf_project_init",
        "tool:sf_project_config",
        "tool:sf_requirements_gate",
        "tool:sf_safe_bash",
        "tool:sf_semantic_closure_run",
        "tool:sf_state_read",
        "tool:sf_state_transition",
        "tool:sf_tasks_gate",
        "tool:sf_trace_matrix",
        "tool:sf_user_decision_record",
        "tool:sf_verification_gate",
        "tool:sf_verification_plan",
        "tool:sf_verification_run"
      ],
      "classification": "CURRENT_RELEASE_CORE",
      "requiredSurfaces": [
        "dynamic_registry",
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_git_agent_lock_acquire",
        "tool:sf_git_agent_lock_release",
        "tool:sf_git_auth_profile_config",
        "tool:sf_git_branch_plan",
        "tool:sf_git_branch_create",
        "tool:sf_git_checkpoint_commit",
        "tool:sf_git_ignore_analyze",
        "tool:sf_git_ignore_decision_record",
        "tool:sf_git_merge_plan",
        "tool:sf_git_merge_run",
        "tool:sf_git_post_merge_verify",
        "tool:sf_git_preflight",
        "tool:sf_git_push_branch",
        "tool:sf_git_release_tag_plan",
        "tool:sf_git_release_tag_create",
        "tool:sf_git_remote_config",
        "tool:sf_git_remote_probe"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "dynamic_registry",
        "installer_asset",
        "release_manifest"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_work_item_create",
        "tool:sf_rollback",
        "tool:sf_handoff",
        "tool:sf_verification"
      ],
      "classification": "CURRENT_RELEASE_CORE",
      "requiredSurfaces": [
        "dynamic_registry",
        "clean_build"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_context_build",
        "tool:sf_continuity",
        "tool:sf_cost_report",
        "tool:sf_knowledge_graph",
        "tool:sf_knowledge_query"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_spec_migration",
        "tool:sf_v11_spec_migration",
        "tool:sf_work_item_repair_closure"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_git_pr_plan",
        "tool:sf_git_stacked_branch_plan",
        "tool:sf_git_worktree_plan",
        "tool:sf_git_worktree_create"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_git_project_adopt"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_git_changed_files_audit",
        "tool:sf_write_guard_preflight"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "tool:sf_v11_work_item_create",
        "tool:sf_v11_gate_run",
        "tool:sf_v11_merge",
        "tool:sf_v11_decision",
        "tool:sf_v11_code_permission",
        "tool:sf_v11_rollback",
        "tool:sf_v11_handoff",
        "tool:sf_v11_verification",
        "tool:sf_v11_semantic_closure_run"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "plugin-loader:static-check"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "plugin-loader:runtime-registry",
        "plugin-loader:hot-reload",
        "plugin-loader:sandbox-ipc",
        "plugin-loader:process-manager"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "self-healing:diagnose"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "self-healing:propose",
        "self-healing:approve",
        "self-healing:apply",
        "self-healing:verify"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "multimodal:text-input",
        "multimodal:nontext-rejection"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "multimodal:ocr",
        "multimodal:parser",
        "multimodal:transcription"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "@specforge/migration",
        "migration:current-schema"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "migration:legacy-discovery",
        "migration:legacy-heuristic"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "scope-gate:release-validator"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "package_export",
        "clean_build"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "scope-gate:runtime-feature-flags"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "thin-plugin:event-reporting",
        "thin-plugin:recovery-display"
      ],
      "classification": "CURRENT_RELEASE_SUPPORTING",
      "requiredSurfaces": [
        "installer_asset",
        "release_manifest",
        "runtime_entry"
      ],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "thin-plugin:daemon-start"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "thin-plugin:local-writeguard",
        "thin-plugin:shadow-state",
        "thin-plugin:business-state"
      ],
      "classification": "BUILT_NOT_ENABLED",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "legacy:daemon-project-auto-detection",
        "legacy:cli-legacy-paths",
        "legacy:setup-compatibility-cleanup",
        "legacy:version-manifest-adapter",
        "legacy:migration-project-discovery"
      ],
      "classification": "LEGACY_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    },
    {
      "ids": [
        "history:error-ledger",
        "history:gate-attempts",
        "history:audit",
        "history:reports"
      ],
      "classification": "HISTORICAL_EVIDENCE_ONLY",
      "requiredSurfaces": [],
      "dependencies": [],
      "authoritySources": [
        "docs/product-specification/specforge-product-specification.md"
      ]
    }
  ]
}
```
<!-- SPECFORGE_RELEASE_AUTHORITY_ITEMS:END -->

# 19. 当前产品验收标准

SpecForge 要被声明为符合 SPS-1.0，至少必须满足：

1. Authority Registry 只指向一份 Product Specification，不再存在并列产品 authority。
2. release precheck、Scope Gate 和 architecture-governance tests 不再把 .kiro V6 requirements/design 当作产品 authority。
3. 当前运行代码对 ~/.specforge 的写入为零。
4. user-level Manifest 位于 OpenCode config root；私有数据位于 sf-user。
5. Thin Plugin 不启动、停止或重启 Daemon。
6. Daemon 可作为独立共享服务运行，客户端连接失败时治理写入 fail closed。
7. Project workflow state 可以从 events.jsonl 重放重建；state.json 只是 checkpoint/projection。
8. 不再存在 runtime/wal.jsonl 当前合同或生产 consumer。
9. Project Spec 初始化只创建当前 Core 文件；不会默认创建 D09 暂缓的 multi-view/ADR Detail 文件。
10. Project Spec 修改必须通过 Candidate/Gate/Decision/Merge 受控链路。
11. Work Item authoritative state 不保存在 work_item.json。
12. Write Guard / code permission 覆盖真实写入口，越权写入可审计并拒绝。
13. Migration 模块退出当前 release surface；仍有效 schema validation 已迁移到中立/owner contract。
14. Multimodal、Self-Healing、third-party Plugin Loader、OpenClaw 不出现在 current release 正向运行/安装集合。
15. OpenCode Adapter 存在真实 Daemon production consumer 和端到端验证后，方可从 REQUIRED_NOT_YET_ENABLED 升为 ENABLED。
16. Version Unification 不再承担 Migration、release scope 或 installer ownership。
17. Installer 只安装 release manifest 批准的物理集合，并支持可验证的 install/upgrade/verify/uninstall。
18. Scope Gate 只验证 release/build，不作为业务 Runtime。
19. 代码、README、错误提示、帮助文本、模板、测试和安装资产与当前路径和 lifecycle 模型一致。
20. Future Capability Registry 中的内容不会仅因“文档存在”进入当前验收范围。

---

# 20. Conformance Gap 管理规则

Conformance Gap 是“当前实现或派生消费者尚未符合本规格”的工程事实，不是产品需求，也不是本规格的稳定组成部分。

1. 活动 Gap、当前阶段和下一合法动作只记录在 `docs/project-status.md`。
2. 已解决 Gap 的时间线、证据和详细实现说明进入 Git 与 `docs/archive/**`，不得长期堆积在 Product Specification 中。
3. 修复已由本规格明确决定的 Gap 不需要重新开启产品范围裁决；只有发现新的产品级冲突时才返回产品负责人。
4. 代码、README、帮助文本、生成文档和测试均是消费者；任何一项与本规格不一致，都必须作为 Gap 处理。

SPS-1.0 建立阶段 CG-001—CG-014 的完整关闭记录保存在 `docs/archive/product-specification/sps-1.0-conformance-gap-history-20261011.md`。

---

# 21. Future Capability Promotion

Future Capability Registry 中任何条目进入当前产品必须重新执行：

~~~text
fresh evidence / architecture review
→ explicit product-owner promotion
→ update SPS
→ optional ADR
→ implementation plan
→ tasks
→ verification
→ release mapping update
~~~

不得直接从旧 Kiro、v1.3 或历史代码恢复功能。

---

# 22. 仓库权威与跨会话连续性

以下规则是产品负责人对产品开发权威链和持续维护方式的正式裁决：

1. `AGENTS.md` 是新 AI 会话进入 SpecForge 仓库的稳定入口；它必须要求在分析、修改或验证前运行只读 `scripts/project-session-bootstrap.mjs`。
2. `docs/project-status.md` 是唯一当前执行状态文件，只保存当前目标、阶段、阻塞、下一合法动作和验证要求；不得保存会自引用失效的 commit/HEAD 值。
3. Product Specification 与 Authority Registry 是产品决定的唯一入口；状态文件、实现、测试、聊天或历史文档不得创造产品需求。
4. `docs/design/SpecForge架构一致性治理最终实施方案.md` 是精简的当前从属技术治理合同，必须服从本规格和 Authority Registry；2026-10-06 前的完整实施方案原样保存在 `docs/archive/design/SpecForge架构一致性治理最终实施方案.full-history-20261006.md`，仅作历史证据。
5. 旧规格、旧设计、旧标准、实施记录、报告与审计统一保存在 `docs/archive/**`；历史证据不得删除，也不得因为仍被测试读取而恢复为当前权威。
6. 仓库根不得存在 `.kiro/**`。旧 Kiro 内容统一保存在 `docs/archive/kiro/**`；只有已经明确合并进本规格、登记合同或当前实现的内容才可继续约束产品。
7. 新会话恢复器必须核验本地/远端 Git 基线、必需文件、唯一状态块、并行状态文件、根 `.kiro` 缺失及工作树变化，并在证据不足或冲突时 fail closed。
8. 产品负责人裁决（AR-DEC-05，2026-10-03）：SpecForge 开发只有两种外部执行模式——`CODEX_DIRECT`（Codex 同时负责规划、执行与验证）与 `WORKBUDDY_COORDINATED`（Codex=Planner/Auditor，WorkBuddy=Executor/Evidence Producer，用户=消息转交与产品决策）。执行与证据规则的唯一依据是 `docs/rule/specforge-execution-mode-and-evidence-protocol.md`（执行与证据规则，不是产品规格）；该协议规定新会话恢复链（AGENTS.md → bootstrap → REQUIRED_RULES → EXECUTION_MODE → RUN_ID/EVIDENCE_ROOT → LAST_EXECUTION_CHECKPOINT → NEXT_LEGAL_ACTION → STOP_CONDITION）、模式切换纪律（最新明确用户指令可切换；无明确切换时继承 project-status；阶段中途不得静默切换）与证据要求（RUN_ID、EVIDENCE_ROOT、命令四件套、真实 UTC 时间、数字退出码、observer effects、manifest 自校验、强制停点）。WORKBUDDY_COORDINATED 模式下，WorkBuddy 自述不能替代 Codex 独立审核。`docs/project-status.md` 以 `PROJECT_STATUS_SCHEMA=2` 表达当前模式、角色、RUN_ID、EVIDENCE_ROOT 与停点，并由 Bootstrap 校验。

9. 产品负责人裁决（AR-DEC-06，2026-10-05）：活动经验规则与历史账本分离。`docs/rule/specforge-active-development-rules.md` 是新会话必须完整读取的当前活动开发规则（经验规则唯一当前载体）；`docs/rule/specforge-development-error-ledger-and-experience.md` 保留为历史错误、审计与经验演化证据，不再要求每会话全文读取。新会话读取活动规则后，必须按任务关键词、涉及模块和适用 EXP 对历史账本执行定向检索，并输出 `HISTORICAL_LEDGER_SEARCH`（命中清单或 NONE_WITH_JUSTIFICATION）。新的历史错误继续追加到账本；需要长期执行的新规则必须同时进入活动规则文件。Bootstrap 的 REQUIRED_RULES 引用活动规则文件，不得重新引入历史账本全文读取要求。

---

# Appendix A — 已吸收的产品裁决

SPS-1.0 已吸收 Authority Model Recovery 阶段的 PO-001、D01—D09 与 AR-DEC-01—AR-DEC-06。完整裁决登记见 authority-registry.md。

本 Appendix 只用于可追溯，不建立第二套规则。
