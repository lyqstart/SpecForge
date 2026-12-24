---
name: sf-workflow-feature-spec
description: 当前 Feature Spec（Requirements-First）工作流的阶段执行协议，包含 created 到 closed 的状态、执行步骤和 Skill 绑定矩阵
---

## 已发出请求的未知结果对账

Verification Report/Evidence Manifest与Verification/Gate/Close客户端使用有界等待并禁止传输层自动重发。`DAEMON_OPERATION_OUTCOME_UNKNOWN`、客户端超时或连接中断不证明owner未执行或已回滚；Orchestrator须先通过正式读取入口核对规范产物、Gate报告、StateManager和必要的Runtime审计。已完成操作继续消费原结果，不重复写专业产物、重派Verifier或执行已成功测试。无法证明结果时保留unknown并说明缺少证据，不能补写pass。专业Verifier只返回原请求和事实，不越权读取自己的Runtime trace或代替Orchestrator推进状态。

<!-- SPECFORGE_V11_FINAL_GOVERNANCE_CONTRACT:START -->
## SpecForge Current Governance Contract

This Agent/Skill must follow the current governance contract below. Product scope comes from SPS-1.0; these are executable Runtime rules, not independent product authority.

### 1. State authority

- `StateManager/events.jsonl` is the only authoritative workflow state source.
- `runtime/state.json` is only a projection cache.
- work_item.json is metadata only. `work_item.json` must not be used as the actual state source.
- Do not write, repair, or advance governance state by editing `work_item.json.status`.
- Do not call or instruct use of `workflowEngine.transitionFull()` for current governance transitions.
- All state movement must go through approved SpecForge tools and the final state machine.

### 2. Final state machine

Use only the current states:

`created`, `intake_ready`, `impact_analyzing`, `impact_analyzed`, `workflow_selected`, `candidate_preparing`, `candidate_prepared`, `gates_running`, `gates_failed`, `approval_required`, `approved`, `merge_ready`, `merging`, `merged`, `post_merge_verified`, `implementation_ready`, `implementation_running`, `implementation_done`, `verification_running`, `verification_done`, `closed`, `blocked`, `rejected`, `superseded`.

The legacy mainline states `development`, `review`, `implementation`, `done`, `completed`, `intake`, `requirements`, and `design` must not be used as workflow states.

### 3. Workflow identity

- Every newly created current-release Work Item uses `workflow_type=feature_spec`.
- `workflow_path` is the fact-derived governance route and must not create a second workflow identity.
- Requirement, design, architecture, task, contract and code-only routes remain inside the same `feature_spec` lifecycle.
- Built-not-enabled or historical workflow names must fail with `UNSUPPORTED_CURRENT_RELEASE_WORKFLOW`; do not translate or persist them.
- Existing historical Work Items may be read for governed recovery, but their identity must not be copied into a new Work Item.

### 4. Approval authority

- User approval must be recorded only through `sf_user_decision_record`.
- `user_approved` requires top-level `user_response_quote` containing the user's explicit approval of the current Candidate; task prompts, recovery instructions, and standing authorization are not approval evidence.
- `auto_approved` requires `auto_approval_policy_id`.
- `comments` and `reason` are notes only. They must not be treated as structured approval evidence.
- `work_item.json` must never carry approval fields such as `decision_status`, `decision_type`, `user_response_quote`, `auto_approval_policy_id`, `approved`, `approval`, `approval_status`, `user_decision`, `decision_id`, `decided_by`, `decision_scope`, or `waivers`.

### 5. Candidate and merge authority

- Candidate artifacts must stay under the current Work Item `candidates/**` tree.
- `candidate_manifest.entries` must reference canonical candidate paths.
- For `feature_spec` on `code_only_fast_path`, `candidate_manifest.entries` must be `[]`.
- For `code_only_fast_path`, `merge_report.status=not_applicable` is valid.
- After `approved`, call `sf_merge_run`; do not manually force `approved -> merge_ready`.
- `sf_merge_run` owns `approved -> merge_ready -> merging -> merged`.

### 6. Code permission and executor boundary

- Implementation requires `sf_code_permission`.
- For the final code-only path, `sf_code_permission` owns `post_merge_verified -> implementation_ready -> implementation_running`.
- Executor may only modify files explicitly granted by code permission.
- Executor must not write `.specforge/work-items/**` or governance artifacts.
- `sf_changed_files_audit` must pass with `unresolved_blocked_write_attempts=0`, no audit violations and no out-of-scope writes before implementation can complete. Historical/resolved blocked write attempts remain visible and need not be zero; never erase them or reinterpret a resolved denial as a current violation. Audit source changes require a fresh owner audit before Gate/Close consumption.
- A newly discovered business-code path must use `sf_code_permission(action="extend", revision_reason="...")` and remain inside the existing governance scope. A dependency lockfile or other known regenerable artifact must use the governed Git-ignore route; it must not be added to Module code paths merely to satisfy audit.

### 7. Verification and close gate

- Verification must produce required evidence before close.
- `sf_close_gate` may close only from authoritative `verification_done`.
- If authoritative state is not `verification_done`, `sf_close_gate` must fail fast with `AUTHORITATIVE_STATE_MISMATCH`.
- `closed` must be written only by `close_gate`.

### 8. Required behavior on uncertainty

If a requested action conflicts with this contract, stop and report the conflict instead of using an old workflow, direct file edits, shell bypass, or hand-written governance JSON.

### 9. 可恢复 HardStop 协议

- HardStop 是 `recoverable safety latch`（可恢复安全锁存），不是终止工作流的结果。它只阻断危险动作及依赖写入/状态推进，不得丢弃已完成工作或永久停止开发。
- 专业 Agent 收到 `hard_stop=true`、`HARD_STOP_ACTIVE` 或发现未解决 `hard_stop.json` 后，必须停止被阻断动作及其依赖动作，不得绕过，也不得调用 `sf_hard_stop_resolve`。
- 专业 Agent 必须向 `sf-orchestrator` 返回 `hard_stop_id`、触发 Tool、被阻断动作/目标、原因、最后成功步骤、阻断步骤、安全替代 Tool 和 `resume_from_step`。
- `sf-orchestrator` 必须在存在安全且不扩大权限的恢复路径时，于同一工作流轮次完成分类和恢复。`operator_error`、`prohibited_action_replaced` 必须放弃原动作，改走合法 Tool，不等待用户重复批准，也不得扩大授权。
- `scope_expanded`、`user_authorized_retry`、`risk_accepted` 或安装任何新授权时，必须引用当前真实 `user_response_quote`；任务提示、业务目标、Agent 转述或历史泛化同意均不能代替用户决定。
- 只有 `sf-orchestrator` 可以调用 `sf_hard_stop_resolve`。解除后必须重读权威状态和 resolution log、重验前置条件，并从 `resume_from_step` 继续，不得重复已完成步骤。
- 当前没有安全恢复路径时，Work Item 才能进入 `blocked`，且必须记录恢复条件、责任方和 `resume_from_step`。`blocked` 可恢复，不等于 rejected、superseded 或 closed。

### D18 / D23 verification ownership

- `sf_safe_bash` remains D18 Runtime-internal readonly; it never starts a shell or child process.
- Under SPS §9.2.4 / D23, only real `sf-orchestrator` may create `sf_verification_plan`; only real `sf-verifier` may consume `sf_verification_run`. Other roles hand off declarations and evidence needs, never invoke these owners’ tools.
- The independent readonly verification grant does not reopen code permission or advance state. Only the fixed Windows x64 single-process readonly Node profile and proved finite normalization are supported. Missing, unsupported or stale evidence stays `not_executed` / `blocked`; no alternate executor, repeated impossible dispatch or waiver. A passed claim requires the current owner-bound raw receipt and common-consumer validation.

- Under SPS §9.2.5 / D24, a timed Node declaration requires readonly-node-command/v2 plus single-file-bounded-monotonic-observation/v1: only the exact literal perf_hooks performance binding, one synchronous local call and a bounded now() difference/assertion. Compilation proves the restricted shape, not execution or acceptance. Legacy no-clock commands retain v1; all other clock/alias/escape forms stay blocked. Core rules, static checks and real browser interaction require separate evidence; not_executed is never passed.
- Under SPS §9.2.7 / D26, newly supported finite local arrays and record keys require readonly-node-command/v3 plus single-file-finite-local-keys/v1. Only proven lexical numeric indices and closed local record keys are allowed; unknown aliasing, mutation, reflection or escape remains rejected. Do not rewrite frozen Tasks or source to bypass rejection. v3 does not combine timing with finite-key syntax; existing v1/v2 contracts and all isolation/owner/permission limits remain. A verification-rejection/v1 diagnostic reports only bounded stage/reason metadata; preserve failures and reconcile the actual owner result before retrying.

<!-- SPECFORGE_V11_FINAL_GOVERNANCE_CONTRACT:END -->

# SpecForge v29 feature_spec 执行裁决（最小规则）

## Governance Model Workflow Contract（依据 / 承接 / 验证 / 融合）

本 workflow skill 只定义流程控制和阶段责任，不替代 Agent 角色职责，也不替代 daemon gate。所有阶段继续遵守上方 Current Governance Contract；当本节与 daemon 返回冲突时，以 daemon 返回为准。

每个 workflow 阶段推进前，orchestrator 必须用四问模型做轻量自检：

1. **依据**：当前阶段输入是否有明确来源（用户原话、项目规格、代码观测、运行观测、环境观测或已批准决策）？不得把 unknown / assumption 当作事实继续推进。
2. **承接**：当前阶段是否承接了上游的责任项和约束项？不要求覆盖上游所有说明文字，但必须处理 Must 需求、设计决策、系统边界、验证义务、关闭阻断项。
3. **验证**：当前阶段是否产生或要求了能证明用户目标的证据？文件存在、文档非空、构建成功只能证明工程动作，不自动证明用户结果。
4. **融合**：本 WI 对项目级真相源的影响是否清楚？必须明确属于规格变更、设计变更、证据追加、知识沉淀或无项目规格变更，并在 Candidate / merge / close 产物中保持一致。

调度子 Agent 时，prompt 必须明确传入本阶段的四问重点：

```text
basis_inputs: 本阶段依据来源
upstream_to_cover: 必须承接的上游责任项/约束项
required_evidence: 本阶段或后续阶段必须产生的证据
project_integration_effect: 本 WI 对项目级真相源的预期影响
```

如果某项无法确认，orchestrator 必须选择 `ask_user`、`investigate`、`mark_unknown` 或 `block`，不得靠合理猜测继续推进。


## Feature Spec 的四问控制点

Feature Spec 是规格优先工作流，验证强度最高。必须保证用户结果从 intake 进入 requirements，再进入 design、tasks、trace、implementation 和 verification。

- **依据**：requirements 必须承接 intake 中的用户目标和明确事实；design 必须引用 Must REQ 和当前项目/代码/环境事实；tasks 必须引用 DD 和当前实现上下文。
- **承接**：requirements 覆盖 intake 的用户结果；design 覆盖 Must REQ；tasks 覆盖 DD、系统边界和 required evidence；trace_delta 追踪 REQ → DD → TASK → evidence 预期。
- **验证**：verification 不得只证明构建成功；必须逐项证明 Must REQ 的 Required Evidence，跨系统/服务器/持久化类结果需要端到端可观察证据。
- **融合**：Candidate / merge 必须说明项目级 requirements、design、trace、decision 是否被更新；不更新时必须说明 `no_project_spec_change_reason`。


本节优先于下文保留的实现细节，用于处理当前 daemon 自动推进、seal transition 与旧 `sf_state_transition` 步骤的冲突：

1. 非 seal 状态可按产物完成事实最多补一次 `sf_state_transition`；失败不得循环。
2. `gates_running -> approval_required` 不手动推进。Gate 全部通过后，直接展示 Candidate 摘要并请求用户审批。
3. 用户同意后，只执行 `sf_user_decision_record` 和 `sf_merge_run`；不得因 state.json 显示滞后而循环推进状态。
4. 专业 Candidate 文件必须通过 `sf_artifact_write` 写入 `requirements`、`design`、`tasks` / `candidate_tasks`、`trace_delta`；`candidate_manifest` 由 Runtime 在正式封存时生成，Agent 不得手写清单或绑定哈希；不得使用 shell/helper 写 `.specforge`。
5. Gate 阶段不得创建 placeholder 的 `verification_report`、`merge_report`、`evidence_manifest` 来通过当前阶段。
6. 每个阶段最多一次自检、一次修正、一次继续；仍失败则报告阻塞事实。
7. 实现完成后先由sf_changed_files_audit核验范围，再调度真实sf-verifier形成验证产物。D23只读验证使用独立plan/run许可，与代码写许可分离；已有代码撤权保持撤销，不为运行测试重新放行。Close仍要求代码权限已撤销、审计及所有验证/Gate通过，不能由验证工具自动推进状态。
8. `sf-verifier` 对业务源码和其他专业产物只读；除自己拥有的
   `verification_report` / `evidence_manifest` 外不得写文件，也不得调用
   `sf_changed_files_audit`。如果需要审计证据，应读取或引用已有
   `changed_files_audit.md`，不得重跑审计。
9. Orchestrator 依据审计来源新鲜度决定是否需要重审；已有审计仍有效时复用。撤权后需要重审时，由 `sf_changed_files_audit` owner 使用 `allowed_write_files_snapshot` 做只读审计，代码权限保持撤销；Verifier 仍不得调用审计。审计必须完成后再生成语义闭包。
# Feature Spec 当前工作流执行协议（Requirements-First）

## 工作流状态总览

<!-- AUTO-GENERATED:START:phase-table -->
```
created → intake_ready → impact_analyzing → impact_analyzed → workflow_selected → candidate_preparing → candidate_prepared → gates_running → approval_required
```

## Skill 绑定矩阵

| 阶段 | 调度的子 Agent | 加载的 Skill | 产物 |
|------|---------------|-------------|------|
| created | sf-orchestrator | — | — |
| intake_ready | — | — | intake.md |
| impact_analyzing | sf-requirements | superpowers-brainstorming | change_classification.md,impact_analysis.md |
| impact_analyzed | — | — | trigger_result.json |
| workflow_selected | — | — | Gate 判定（pass→candidate_preparing, fail→blocked） |
| candidate_preparing | sf-requirements | — | requirements_delta.md,tasks.md,trace_delta.md,candidate_manifest.json,candidates/project/requirements_index.md,candidates/project/design_index.md |
| candidate_prepared | — | — | — |
| gates_running | — | — | Gate 判定（pass→approval_required, fail→gates_failed） |
| approval_required | — | — | — |
<!-- AUTO-GENERATED:END:phase-table -->

<!-- SPECFORGE_PHASE11_CURRENT_AUTHORITY_ALIGNMENT:START -->
## 当前权威对齐：Impact Scope / Candidate Manifest / Gate Retry

本节优先于本文件中历史 V4/V7 的 manifest 示例与旧字段说明；与 Runtime 返回冲突时以当前 Runtime 和唯一权威为准。

### Impact Scope 固定结构

`trigger_result.json -> impact_scope` 只按当前权威写正式字段：

```text
affected_modules
architecture_refs
data_model_refs
design_refs
project_contract_refs
module_contract_refs
planned_code_paths
```

使用 `affected_modules`，不使用 `modules`、`declared_modules` 或 `effective_modules` 代替该正式字段。Agent 提出初始范围，Runtime 再根据正式 Spec、Trace 与 code_paths 补全可确定关系；无法唯一确定时进入 blocked。

### Candidate Manifest 所有权

```text
Runtime -> candidate_manifest.json
Orchestrator -> 组织专业 Candidate、执行 candidate_preparing -> candidate_prepared、读取并验收 Runtime 最终物化结果
```

Orchestrator 不手工写 `candidate_manifest.json`，不猜 `candidate_path`、`target_path`、required candidate types 或规范化算法。`data_model_changed=true`、`module_contract_changed=true` 等正式 Classification 必须由 Runtime 消费并决定完整 merge set。

### Gate 修复次数

一次 Gate Attempt 正常完成但未通过后，只允许基于其 immutable blocking issues 做一轮责任 Agent 修复并产生下一 Attempt；下一 Attempt 仍失败时停止并报告 blocker，交回产品/用户诊断，不连续试错。终态 execution_status=error 立即进入诊断停点；缺少终态回执仍失败关闭，不得补造结果。

Runtime 从不可变 Attempt 历史执行 `GATE_REPAIR_STOP`。重启、改 Gate 别名、部分通过、重新封存或换工具均不能补给预算；不得用 `repaired`、`false_positive` 或泛化“继续”解除。保留当前部分产物和历史失败，停止业务写入。仅当新的真实用户诊断授权绑定当前 WI、失败 Attempt 与历史摘要时，由 sf-orchestrator 调用 `sf_hard_stop_resolve`，使用 `user_authorized_retry`、`retry_after_authorization`、`allowed_next_action=resume_from_step=gate_owner_repair_once`、`retry_original_action=true`、精确 `hard_stop_id`；`diagnostic_user_message_id` 可省略，由 Runtime 从已核验当前调用的真实用户父消息定位，显式提供时必须一致。授权消息包含独立绑定行 `gate_owner_repair_once <WI> <attempt> <history_sha256>`；Runtime 独立读取消息和当前运行调用验证来源。该授权只允许一轮 owner 修复再验证，不是 Candidate 批准，不安装权限。解除后重读权威状态，从真实断点恢复；再次失败必须重新停住。

Gate 诊断的 `user_response_quote` 必须包含当前用户消息的完整正文，包括首尾空白和末尾 LF/CRLF；不得 trim、改换行或只引用绑定行。无法确定逐字原文时停止并报告，不猜测补齐，也不把被拒绝的引用视为已经取得恢复授权。
<!-- SPECFORGE_PHASE11_CURRENT_AUTHORITY_ALIGNMENT:END -->

## 各阶段执行协议

### 阶段 1：创建并进入 intake_ready（需求收集）

**目标：** 收集用户的功能描述，生成 intake.md

**执行步骤：**
1. 调用 `sf_state_read` 确认当前无进行中的同名 Work Item
2. 与用户对话，确认原始请求和功能描述的关键信息
3. 只调用 `sf_work_item_create`（user_request=<用户原始请求>, classification=<当前分类事实>）创建新 Work Item；通常省略 work_item_id，由该唯一 owner 分配。classification 必须完整填写十一个必需布尔事实字段（含 data_model_changed、module_contract_changed）和字符串数组 unknowns；从缺失或占位状态创建首份正式真相源也属于对应 changed=true。不得传 workflow_path、workflow_type、intent 或 change_type 覆盖路由
4. 确认返回状态为 `intake_ready`，并只读核对 intake.md 已原样保存用户原始请求；不得再用 `sf_state_transition("" → "created")` 或手工补建目录/metadata

**产物：** `intake.md`、`spec.json`（自动创建）

### 阶段 2：intake_ready → impact_analyzed（影响分析）

**目标：** 分析功能变更的影响范围

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `intake_ready`
2. 调用 `sf_state_transition`（from_state="intake_ready"，to_state="impact_analyzing"，evidence="starting impact analysis"）
3. 读取 intake.md，分析变更对现有代码和模块的影响
4. 生成影响分析摘要（受影响模块、风险等级、依赖关系）
5. 调用 `sf_state_transition`（from_state="impact_analyzing"，to_state="impact_analyzed"，evidence="impact analysis completed"）

**产物：** 影响分析结果（嵌入 spec.json 或单独文件）

### 阶段 3：impact_analyzed → workflow_selected（工作流选择）

**目标：** 根据影响分析结果确认工作流类型

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `impact_analyzed`
2. 确认 workflow_type 为 `requirements-first`（本 Skill 专用）
3. 调用 `sf_state_transition`（from_state="impact_analyzed"，to_state="workflow_selected"，evidence="workflow_type confirmed: requirements-first"）

**产物：** workflow_type 写入 spec.json

### 阶段 4：workflow_selected → candidate_prepared（Candidate 生成）

**目标：** 生成 requirements.md、design.md、tasks.md，输出到 candidates/ 目录，并生成 candidate_manifest.json

**执行步骤：**

#### Step 4.1：进入 candidate_preparing 状态

1. 调用 `sf_state_read` 确认当前状态为 `workflow_selected`
2. 调用 `sf_state_transition`（from_state="workflow_selected"，to_state="candidate_preparing"，evidence="starting candidate preparation"）
3. 重读 Runtime 落盘的 `implementation_baseline.json`，核对返回的 `snapshot_id`、planned paths、现有文件哈希与旧 Candidate basis；发生冲突时先由原 owner 修正 `impact_analysis.md` / `trigger_result.json`，再调度专业 Candidate。

#### Step 4.2：生成 Requirements

1. 读取当前 Work Item 的 intake、classification、impact analysis 与权威状态，作为 Requirements Agent 的受控上下文。
2. **使用 `task` 工具调度子 Agent `sf-requirements`**，在 prompt 中包含：
   - work_item_id 和 spec_directory 路径
   - intake.md 的内容
   - 输出路径：`candidates/requirements.md`
   - 指令：加载 `superpowers-brainstorming` skill，从 7 个维度进行头脑风暴，生成 requirements.md
3. 等待子 Agent 完成，确认 `candidates/requirements.md` 已生成
4. 调用 `sf_doc_lint`（work_item_id, doc_type="requirements"）检查文档结构

#### Step 4.3：生成 Design

1. 读取当前 Work Item 的权威状态和已冻结上游 Candidate，构建设计阶段上下文。
2. 读取 `trigger_result.json`、change classification、影响分析和 candidates/requirements.md，确定本次 Design Agent 分析范围：
   - 涉及新模块、模块边界、数据模型或数据语义、权限、状态机或状态权威、核心流程、跨模块协议、公共接口或架构变化时，设置 `analysis_scope: system_governance`；
   - 其余边界明确、现有架构可直接承载的功能，设置 `analysis_scope: solution_design`；
   - 无法判断时不得默认为普通设计，必须 `mark_unknown`、`investigate` 或 `block`。
3. **使用 `task` 工具调度子 Agent `sf-design`**，在 prompt 中包含：
   - work_item_id 和 spec_directory 路径
   - candidates/requirements.md、trigger_result.json、change classification、影响分析及真实架构证据的内容或路径
   - 输出路径：`candidates/design.md`
   - 已确定的 `analysis_scope` 和触发依据
   - 指令：基于需求生成 design.md，必须引用需求编号；当范围为 `system_governance` 时，严格按 `sf-design` 契约写入 `capability_verdict` 和七个固定章节
4. 等待子 Agent 完成，确认 `candidates/design.md` 已生成
5. 调用 `sf_doc_lint`（work_item_id, doc_type="design"）检查文档结构

#### Step 4.4：生成 Tasks

1. 读取当前 Work Item 的权威状态、Requirements Candidate 与 Design Candidate，构建任务阶段上下文。
2. **使用 `task` 工具调度子 Agent `sf-task-planner`**，在 prompt 中包含：
   - work_item_id 和 spec_directory 路径
   - candidates/requirements.md 和 candidates/design.md 的内容或路径
   - 输出路径：`candidates/tasks.md`
   - 指令：加载 `superpowers-writing-plans` skill，将设计拆分为可执行任务，每个 task 必须包含 verification_commands
3. 等待子 Agent 完成，确认 `candidates/tasks.md` 已生成
4. 调用 `sf_doc_lint`（work_item_id, doc_type="tasks"）检查文档结构

#### Step 4.5：由 Runtime 物化 candidate_manifest.json

所有专业 Candidate 完成后，Orchestrator 直接调用正式 `sf_state_transition(candidate_preparing → candidate_prepared)`；该封口转换先校验 Runtime-owned implementation baseline 未漂移、Architecture/Design/Tasks 都绑定同一 `snapshot_id`、没有与现有代码冲突的 greenfield/new-file 声明，再由 Runtime 根据正式 Classification、实际 Candidate 和规范路径最终物化 `candidate_manifest.json`。

Orchestrator 随后只读最终 `candidate_manifest.json`，确认 required candidate types、candidate_path、target_path 与实际 Candidate 一致；不得手工创建或覆盖 manifest。

#### Step 4.6：流转到 candidate_prepared

确认 Step 4.5 的正式封存已成功，读取权威状态确认为 `candidate_prepared`；不要重复调用同一次转换。封存失败时保留原始错误，禁止改用 Gate 补走状态或手写清单。

**产物：** 专业 Candidate + Runtime 物化的 `candidate_manifest.json`

### 阶段 5：candidate_prepared → gates_running（统一门禁执行）

**目标：** 对所有 Candidate 文件执行统一质量门禁

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `candidate_prepared`
2. 调用 `sf_state_transition`（from_state="candidate_prepared"，to_state="gates_running"，evidence="starting gate execution"）
3. 调用 `sf_gate_run`（work_item_id=<id>）
   - Gate Runner 统一读取 candidate_manifest.json，对 requirements、design、tasks 逐一执行质量检查
   - design 声明 `analysis_scope: system_governance` 时，现有 Design Gate 额外校验七个固定章节、`capability_verdict` 和新增能力证明
   - 返回统一的 Gate 结果（pass / fail + blocking_issues）
4. 根据 Gate 结果路由：
   - **全部通过** → 调用 `sf_state_transition`（from_state="gates_running"，to_state="approval_required"，evidence="all gates passed"）
   - **任一失败** → 调用 `sf_state_transition`（from_state="gates_running"，to_state="gates_failed"，evidence="gate failures: <具体失败项>"）→ 进入修复循环

**工具：** `sf_gate_run`

### 阶段 5b：gates_failed（门禁失败修复）

**目标：** 修复 Gate 失败的 Candidate，重新进入 candidate_preparing

**执行步骤：**
1. 读取 `sf_gate_run` 返回的 blocking_issues
2. 先调用 `sf_state_transition`（from_state="gates_failed"，to_state="candidate_preparing"，evidence="re-entering candidate preparation to fix: <issues>"），成功后才能修改 Candidate
3. 针对失败的 Candidate 重新调度对应专业 Agent 修复，保留原始失败 Attempt 并重新完成受影响的 handoff
4. 重复阶段 4 中对应的 Step，正式执行 `candidate_preparing → candidate_prepared`，由 Runtime 重新物化 candidate_manifest.json 及绑定；Agent 不得手工生成
5. 确认封存成功后回到阶段 5，以新 Attempt 重新执行 Gate；不能直接在 gates_failed 运行 Gate 或对账旧 Attempt 来恢复状态

### 阶段 6：approval_required（用户审批）

**目标：** 请求用户审批 Candidate

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `approval_required`
2. 向用户展示 Candidate 摘要（requirements、design、tasks 的关键内容）
3. 停止并等待用户针对本代候选的明确决定；只有收到真实用户回复后，才按该回复调用 `sf_user_decision_record`。展示摘要、用户要求恢复验收或历史批准都不能代替本代批准。
   - 记录用户的决定：approve / reject / request_changes
4. 根据用户决定路由：
   - **approve** → 调用 `sf_state_transition`（from_state="approval_required"，to_state="approved"，evidence="user approved candidates"）
   - **reject** → 调用 `sf_state_transition`（from_state="approval_required"，to_state="rejected"，evidence="user rejected candidates"）— 工作流终止
   - **request_changes** → 回退到 `candidate_preparing`，重新修改后再过 Gate

**工具：** `sf_user_decision_record`

### 阶段 7：approved → merged（合并执行）

**目标：** 将 Candidate 合并为正式 Spec 文件

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `approved`
2. 调用 `sf_state_transition`（from_state="approved"，to_state="merge_ready"，evidence="preparing merge"）
3. **调用 `sf_merge_run`**（work_item_id=<id>）
   - Merge Runner 将 candidates/ 目录下的文件合并为正式 Spec 文件（requirements.md、design.md、tasks.md 移动到 Work Item 根目录）
4. 调用 `sf_state_transition`（from_state="merge_ready"，to_state="merging"，evidence="merge in progress"）
5. 等待 Merge Runner 完成
6. 调用 `sf_state_transition`（from_state="merging"，to_state="merged"，evidence="candidates merged to spec"）

**工具：** `sf_merge_run`

### 阶段 8：merged → post_merge_verified（合并后验证）

**目标：** 验证合并后的 Spec 文件完整性

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `merged`
2. 验证正式 Spec 文件存在且内容与 Candidate 一致（requirements.md、design.md、tasks.md）
3. 调用 `sf_state_transition`（from_state="merged"，to_state="post_merge_verified"，evidence="merged spec files verified"）

**产物：** 合并验证通过

### 阶段 9：post_merge_verified → implementation_done（开发执行）

**目标：** 执行 tasks.md 中的每个 task，支持独立 Task 并行执行

**执行步骤：**

#### Step 1：进入 implementation_ready 并读取 tasks.md

1. 调用 `sf_state_read` 确认当前状态为 `post_merge_verified`
2. 读取 `.specforge/work-items/<work_item_id>/candidates/tasks.md`，解析每个 Task 的：
   - Task 编号和描述
   - `修改文件`（files_to_modify）列表
   - `依赖` 声明
   - `verification_commands`
3. 完成 `sf_git_preflight` 和实施前版本控制身份绑定；无分支 detached 项目使用下文 D19 的哈希计划/明确两分支确认，不手工补分支或 context。
4. 在版本控制前置条件全部成立后调用 `sf_code_permission`（action="enable", work_item_id=<id>, allowed_write_files=[<从 tasks.md 提取的修改文件列表>]）；由 owner 统一放行并推进实施状态，不手动补 `implementation_ready`。
5. 读取 `.specforge/config/project.json`，获取 `max_parallel_executors` 值（字段不存在时默认为 3）

#### Step 2：Independence_Analysis（独立性分析）

对所有 Task 执行独立性分析：

1. **文件冲突检测**：对所有 Task 两两比较 `修改文件` 列表，如果两个 Task 的列表存在交集（至少一个相同文件路径），标记为 File_Conflict
2. **依赖关系检测**：检查每个 Task 的 `依赖` 字段，如果 Task B 声明依赖 Task A（如"依赖 Task 1"、"在 Task N 完成后执行"），标记 B 依赖 A
3. **独立性判定**：两个 Task 满足 Task_Independence 当且仅当：无 File_Conflict 且无依赖关系

#### Step 3：生成 Execution_Plan

基于 Independence_Analysis 结果生成执行计划：

1. 将所有互相独立的 Task 分组为 Parallel_Batch
2. 每个 Parallel_Batch 内的 Task 数量不超过 `max_parallel_executors`，超过时拆分为多个子批次
3. 存在依赖关系的 Task 按依赖顺序排列为串行 Task
4. 如果所有 Task 之间都存在冲突或依赖，生成全串行的 Execution_Plan（Serial_Fallback）

#### Step 4：向用户展示 Execution_Plan

向用户展示结构化的执行计划摘要：

```
📋 Task 执行计划
━━━━━━━━━━━━━━━━━━━━
总任务数: N
执行模式: 并行（M 个批次）/ 串行
最大并行数: <max_parallel_executors>
━━━━━━━━━━━━━━━━━━━━
批次 1（并行）: Task 1, Task 3, Task 5
批次 2（并行）: Task 2, Task 4
串行: Task 6（原因: 依赖 Task 5 的输出文件 xxx.ts）
━━━━━━━━━━━━━━━━━━━━
```

#### Step 4.5：构建 Task Context

对每个即将调度的 Task：
1. 从冻结的 Task、Requirements、Design、Impact Scope 和权威状态提取该 Task 的必要上下文。
2. 将可追溯的文件路径和必要内容注入 sf-executor prompt，不引入其他 Work Item 的推测性上下文。
3. 无法形成充分上下文时返回 blocked 并说明缺失证据，不使用已退出的推荐 Fragment 或 Knowledge Graph 路径补足。

#### Step 5：按 Execution_Plan 执行

**5a. 并行批次执行：**

对每个 Parallel_Batch：

1. 向用户报告批次启动信息（批次编号、包含的 Task 列表）
2. 为该批次中的每个 Task 生成独立的 run_id（格式 `<work_item_id>-sf-executor-<全局序号>`）
3. 记录每个 Task 的 start_time
4. **在同一条 assistant 消息中**，为该批次的所有 Task 各发起一个 `task` 工具调用，调度独立的 sf-executor 子 Agent，每个调用包含：
   - task 描述、verification_commands、修改文件列表、相关上下文
   - 独立的 run_id 和 archive_path（`.specforge/archive/agent_runs/<run_id>/`）
5. 等待该批次所有 executor 返回结果
6. 记录每个 Task 的 end_time
7. 为该批次中的每个 executor 创建 Agent_Run_Archive（见并行 Archive 协议）
8. 向用户报告 Batch_Result 摘要（成功/失败的 Task 列表及耗时）
9. 如果有失败的 Task，将其移出并行批次，进入并行失败重试协议（见路由层）
10. 确认当前批次处理完成后，继续执行下一个 Parallel_Batch

**5b. 串行 Task 执行：**

对每个串行 Task，按串行协议执行：
1. 生成 run_id，记录 start_time
2. 使用 `task` 工具调度 sf-executor
3. 等待完成，记录 end_time
4. 创建 Agent_Run_Archive
5. 如果失败，进入标准失败重试协议

**5c. Serial_Fallback 模式：**

当 Execution_Plan 为全串行时，逐个执行所有 Task，行为与 5b 相同。

#### Step 6：implementation 阶段完成

所有 Parallel_Batch 和串行 Task 执行完成且全部成功后：
1. 调用 `sf_changed_files_audit`（work_item_id=<id>）对比实际修改文件与 allowed_write_files
2. 调用 `sf_state_transition`（from_state="implementation_running"，to_state="implementation_done"，evidence="all tasks completed"）
3. 向用户报告 implementation 阶段总结（总耗时、并行节省的估算时间、各 Task 最终状态）

**注意：** 在开始执行第一个 Task 前，必须核验 Code Permission owner 已成功将状态推进到 `implementation_running`，不得自行补该转换。

**产物：** 代码文件（由 executor 生成）

### 阶段 10：implementation_done → verification_done（验证）

**目标：** 执行验证，确认所有验收标准满足

**执行步骤：**
1. 调用 `sf_state_read` 确认当前合法断点；`implementation_done` 进入正式验证，已有 `verification_running` 从原断点继续，不重复实施或创建 WI。代码权限若尚未撤销，先由 `sf_code_permission(action="revoke")` 撤销；已有撤权保持不变，在冻结正式验证计划后不得重新放行或改变其权限依据。
2. 仅当当前为 `implementation_done` 时，由 Orchestrator 调用受控 `sf_state_transition`（from_state="implementation_done"，to_state="verification_running"，evidence="starting verification"）；已有 `verification_running` 不重复转换。D23 正式计划只在该合法阶段创建，不能用实施目的的回执替代正式验证。
3. **使用 `task` 工具调度子 Agent `sf-verifier`**，在 prompt 中包含：
   - work_item_id 和 spec_directory 路径
   - tasks.md 的路径（含 verification_commands）
   - requirements.md 的路径（含验收标准）
   - 指令：加载 `superpowers-verification-before-completion` skill，逐项核验当前原始证据与验收标准。D18 的 `sf_safe_bash` 保持只读；D23 支持的固定单进程只读 Node 验证，只由真实 Orchestrator 用 `sf_verification_plan` 从正式 Task 选择主体，再交真实 Verifier 用 `sf_verification_run` prepare/run。已有当前且可消费的正式回执复用，不重跑；owner 证明缺失或失效时才创建新计划。未知或不支持的声明保持 blocked/skipped/not_executed，不转交 Shell 或备用执行器。
   - 给出对应 plan_id、task_id、verification_type 与该类别内从 0 开始的 command_index；序号不得跨验证类别累计。handoff 与报告必须原样保留 Runtime 返回的 receipt_id、attempt_record_id、主体、数值退出、完整输出和清理事实，不重新生成或手工改造标识。
   - **必须明确告知返回验证 JSON 的完整要求**：
     ```
     你必须返回验证 JSON 对象，包含以下字段：
     1. conclusion: "pass" | "fail" | "blocked"
     2. verification_commands: 逐条列出 pass/fail/skipped，保留未执行原因
     3. acceptance_criteria: 验收标准逐项确认
     4. e2e_tests: 端到端测试结果
     5. side_effects: 无副作用检查
     6. summary: 验证总结
     7. semantic_closure: 同一专业报告的完整 typed 对象
     8. contract_reviews: 对不能机器证明的实际 Contract 消费者，登记真实技术 reviewer、files/modules、review_method、结论及 Evidence ID；不得冒称用户亲自验收
     ```
4. 等待 sf-verifier 完成；确认其已受控写入 `verification_report` 与 `evidence_manifest`，获取包含 typed `semantic_closure` 的验证 JSON
5. Orchestrator 先核验 `sf_changed_files_audit` 的来源新鲜度；需要重审时由原审计 owner 只读重审，保持代码撤权。专业报告、Evidence Manifest 和审计全部完成后，**调用 `sf_semantic_closure_run`**（work_item_id=<id>, semantic_closure=<验证 JSON 中的原样对象>）。任何被绑定输入随后更新都会使闭包失效，必须重新生成闭包后再继续 Gate；不得删除 provenance 或改造专业结论。
6. **调用 `sf_artifact_write`** 写入工作日志：
   - `sf_artifact_write`（work_item_id=<id>, file_type="work_log", run_id=<run_id>, agent_content=<验证 JSON 的 summary>）
7. 如果闭包有效：调用 `sf_gate_run(gate_ids=["verification_gate"])`；Gate Runner 通过后自动推进 `verification_done`
8. 如果验证失败：先按 blocking_issues 区分报告错误、真实失败和能力/证据缺口。仅当问题已由责任 owner 解决且存在可核验的新证据时，**生成新的 run_id**（如 WI-001-sf-verifier-2）重新调度；D18 下无法执行的任务保持 blocked，不得重复派发或口头豁免

**⚠️ 重要规则：**
- 每次重新调度 sf-verifier 必须使用新的 run_id 和新的 archive_path，不得复用之前的
- sf-verifier 自己受控写入验证报告与 Evidence；Orchestrator 只写 work_log，并把 `semantic_closure` 原样提交给专用 Tool

**产物：** 验证报告（由 sf_artifact_write 渲染写入）

### 阶段 11：verification_done → closed（关闭门禁）

**目标：** 执行最终关闭门禁，确认工作流完整

**执行步骤：**
1. 调用 `sf_state_read` 确认当前状态为 `verification_done`
2. **调用 `sf_close_gate`**（work_item_id=<id>）
   - Close Gate 验证：所有 Spec 文件存在、验证报告通过、无未解决的 blocking_issues
3. 根据 Close Gate 结果路由：
   - **通过** → Close Gate owner 写入 `closed` 事件；调用 `sf_state_read` 核验权威状态与关闭证据，继续消费原结果
   - **失败** → 依据 Close Gate 返回的 blocking_issues，从相应 owner 提供的合法恢复入口继续修复

**工具：** `sf_close_gate`

**⚠️ 重要规则：**
- 只有 `sf_close_gate` 可以推进到 `closed`；不得额外手动推进关闭状态
- `closed` 是普通状态机的终态；无效关闭或规格级恢复只能走相应专用 owner 合同，不得用通用状态入口回退

<!-- SPECFORGE_V11_GOVERNANCE_POLICY_START -->

## 当前 Post-P0 治理硬约束

以下规则是 daemon-core P0 治理修复后的工作流约束。Skill 只能引导 Agent 遵守流程，不能替代 daemon 的硬约束；当 Skill 规则与 daemon 返回冲突时，以 daemon 返回为准，不得自行猜测或绕行。

1. Gate failed 或 gates_running 状态下不得记录 user_approved。
2. 用户审批只能通过 `sf_user_decision_record` 记录；`decided_by` 必须是 `user`，Agent 只能作为 `recorded_by`。
3. merge failed 不得 enable code_permission。
4. merge success 后才允许 enable code_permission。
5. merge success 后不得 invalidate user_decision。
6. close_gate failed 后不得 invalidate 已 merge 的 user_decision。
7. 不得因当前 Work Item 卡住就新建 WI 绕过阻塞。
8. 状态滞后时必须调用受控 tool 读取或推进状态，不得手工猜状态、手写状态文件或伪造报告。
9. 每阶段最多一次修复；失败后报告阻塞事实、失败证据和下一步需要的用户决策。
10. 实施及其验证完成后，必须在冻结 D23 正式验证计划前 revoke code_permission；已有撤权保持不变，不能在正式回执产生后重新放行或改变其权限依据。
11. close_gate 是正式关闭入口，不能用“实际已完成”替代 closed。
12. 只读调查分类必须禁止进入 code_permission。
13. `feature_spec` 的 `code_only_fast_path` 必须保持 fast-path boundary，不得把小改动扩大成未审批的设计变更或重构。

<!-- SPECFORGE_V11_GOVERNANCE_POLICY_END -->


<!-- SpecForge V7 Candidate Completeness Governance BEGIN -->

# V7 Candidate Completeness Preflight

本节优先于旧版 Step 4.5 / Step 5。

## 一、Gate 前硬条件

Preflight 分为封存前与 Gate 前两步。调用 `sf_state_transition(candidate_preparing → candidate_prepared)` 前验证下列第 1–4、6 项；只有封存成功后，才验证 Runtime 生成的第 5、7、8 项并调用 `sf_gate_run`。不得在封存前要求已生成的绑定，也不得手工补清单或哈希。统一 Gate 的别名、单项选择及历史 Attempt 恢复均不能替代正式封存。

Preflight 必须确认：

```text
1. requirements candidate 已存在
2. design candidate 已存在
3. tasks candidate 已存在
4. trace_delta.md 已存在
5. candidate_manifest.json 已由 Runtime 在 `candidate_preparing → candidate_prepared` 封口转换中物化
6. implementation_baseline.json 由 Runtime 在进入 `candidate_preparing` 时物化，Architecture/Design/Tasks 已绑定其 snapshot_id，且不存在实现事实冲突；本代全部 REQ 定义和引用均为可精确解析的三位 canonical ID
7. Runtime 根据正式 Classification 与实际 Candidate 纳入全部 required candidate types；Agent 不维护固定四类清单
8. Orchestrator 只读验收 manifest 中每个 candidate_path / target_path 与实际 Candidate 一致
```

## 二、禁止旧行为

禁止以下旧行为：

```text
1. candidate_manifest.json 只包含 requirements / design / tasks；
2. trace_delta.md 缺失时仍进入 Gate；
3. Gate 失败后由 Orchestrator 临时手写 trace_delta.md；
4. 不读取实际路径，按旧固定路径 candidates/requirements.md、candidates/design.md 猜测；
5. 反复 sf_gate_run 试错。
```

## 三、责任 Agent

Candidate 产物责任分配：

```text
requirements candidate：sf-requirements
design candidate：sf-design
tasks candidate：sf-task-planner
trace_delta.md：sf-task-planner
candidate_manifest.json：Runtime（`candidate_preparing → candidate_prepared` 最终物化）
```

如果 `trace_delta.md` 缺失，Orchestrator 必须重新调度 `sf-task-planner`，不能自行补写。

## 四、manifest 只读验收（Runtime-owned）

Orchestrator 不定义固定 manifest schema 子集，不手工维护 candidate entries。封口转换成功后只读 Runtime 最终结果，并确认正式 Classification 要求的 Candidate 均在 merge set；例如 `data_model_changed=true` 必须包含 Data Model，`module_contract_changed=true` 必须包含 Module Contract。

## 五、失败处理

如果 Preflight 失败：

```text
- 不进入 candidate_prepared；
- 不调用 sf_gate_run；
- 报告缺失项；
- 只重新调度责任 Agent 一次；
- 仍失败则报告 blocked。
```

<!-- SpecForge V7 Candidate Completeness Governance END -->



<!-- SpecForge V9 Post-Merge Invocation Alignment BEGIN -->

# V9 后半段受控工具调用协议

本节优先于旧版阶段 8、阶段 9、阶段 10、阶段 11 中关于手动 `sf_state_transition` 的描述。

## 阶段 8：merged → post_merge_verified

废止的完成方式：

```text
sf_state_transition merged → post_merge_verified
```

废止。

新行为：

```text
sf_gate_run(work_item_id=WI-XXXX, gate_ids=["post_merge_gate"])
```

要求：

```text
1. sf_merge_run 成功后，只能通过 post_merge_gate 验证合并后的正式规格；
2. post_merge_gate 通过后，由 gate_runner 自动推进 merged → post_merge_verified；
3. 不得因为 state.json 滞后而手动补 post_merge_verified；
4. 如果 post_merge_gate 失败，修复 merge/spec 产物后最多重跑一次。
```

## 阶段 9：post_merge_verified → implementation_running

实施前 `sf_git_preflight` 若证明仓库处于无本地分支的 detached 原提交，使用 D19：`sf_git_branch_plan(bootstrap_from_detached=true, expected_head=<完整提交>, base_branch=<新基线>, branch_name=<新WI分支>)` 保存哈希计划；向用户确认两条**新建**分支身份。已有同代真实确认时不重复索要。再由 `sf_git_branch_create(confirmed=true, bootstrap_plan_sha256=..., bootstrap_confirmation_quote=<真实两分支名确认原话>, base_branch=..., branch_name=...)` 执行，核验标准 Git context 后才启用代码权限。禁止手工建 main、伪 base_branch、改 context、重新合并规格或切换 filesystem 模式。候选批准不自动确认分支名，新分支确认也不替代以后默认主线 Git Merge 确认；D18 不变。

旧行为：

```text
sf_state_transition post_merge_verified → implementation_ready
sf_code_permission(action="enable")
```

废止。

新行为：

```text
sf_code_permission(
  work_item_id=WI-XXXX,
  action="enable",
  allowed_write_files=[从正式 tasks.md 提取的文件列表]
)
```

要求：

```text
1. sf_code_permission 在 post_merge_verified 状态下调用；
2. allowed_write_files 必须显式传入；
3. 由 sf_code_permission 负责推进 post_merge_verified → implementation_ready → implementation_running；
4. 如果 sf_code_permission 拒绝，按工具返回原因处理，不得先手动补 implementation_ready。
```

## 阶段 10：verification 由 verification_gate 收口

旧行为：

```text
sf_state_transition verification_running → verification_done
```

废止。

新行为：

```text
implementation_running → implementation_done
代码权限尚未撤销时先 sf_code_permission(action="revoke")，已有撤权保持不变
仅 implementation_done 由 Orchestrator 受控进入 verification_running，已有正式阶段复用
sf_verification_plan 仅为缺失或失效的正式 Task 主体创建当前计划
调度 sf-verifier
sf_verification_run prepare/run；复用已有当前正式回执，未知声明不执行
sf_artifact_write verification_report
sf_artifact_write evidence_manifest
Orchestrator 核验审计新鲜度；必要的只读重审必须在下述闭包之前完成
sf_semantic_closure_run(work_item_id=WI-XXXX, semantic_closure=<verifier 原样输出>)
sf_gate_run(work_item_id=WI-XXXX, gate_ids=["verification_gate"])
```

要求：

```text
1. implementation_running → implementation_done 只允许在 executor 全部完成且 changed_files_audit passed 后执行一次；
2. sf-verifier 对业务源码只读，仅通过受控 Writer 写入自己拥有的验证产物，
   不得调用 changed_files_audit；
3. verification_report、evidence_manifest 和 changed_files_audit 完成后，必须先调用 semantic_closure_run；
4. 只有 semantic_closure_valid=true 才能调用 verification_gate；
5. D23 正式执行前由 Orchestrator 通过受控入口进入 verification_running；verification_gate 通过后仅由 gate_runner 推进 verification_done；
6. 不得手动推进 verification_done；失败且未冻结的验证输入由原 owner 在当前合法断点修正。未关闭但 Verification Gate 已通过或输入已冻结时，必须先使用正式 owner 的恢复入口，再修订输入和重建受影响的闭包/Gate；已关闭时只走专用 Close 恢复合同，不直接改冻结产物。
```

## 阶段 11：verification_done → closed

关闭仍由 `sf_close_gate` 执行。

正确顺序：

```text
确认 code_permission_revoked=true，正式计划前已撤销的权限保持不变
sf_close_gate(work_item_id=WI-XXXX)
```

禁止：

```text
sf_state_transition verification_done → closed
```

## 执行检查

Orchestrator 在后半段每次继续前必须自检：

```text
1. merged 后是否先调用 post_merge_gate？
2. 是否没有手动补 post_merge_verified？
3. 是否没有手动补 implementation_ready？
4. verification_report / evidence_manifest 是否已写入？
5. semantic_closure 是否在 verification_gate 前生成并通过？
6. verification_done 是否由 verification_gate 推进？
7. closed 是否由 close_gate 推进？
```

任一为否，必须停止并按本节修正流程。

<!-- SpecForge V9 Post-Merge Invocation Alignment END -->



<!-- SpecForge V11 Implementation Artifact Write Guard BEGIN -->

# Implementation Artifact Write Guard 工作流要求（实现标识 V11）

implementation 阶段中，executor 只允许写 `sf_code_permission` 白名单中的业务代码文件。

禁止 executor 修改：

```text
.specforge/work-items/WI-XXXX/*.md
.specforge/work-items/WI-XXXX/*.json
.specforge/work-items/WI-XXXX/candidates/**
.specforge/project/**
```

`sf_changed_files_audit` 不只检查 allowed writes，也必须检查 Write Guard blocked writes。

如果存在任何 blocked write attempt：

```text
changed_files_audit = failed
blocked_write_attempts > 0
implementation_done = forbidden
close_gate = forbidden
```

缺陷修复或 `code_only_fast_path` 中，如果子 Agent 需要写工作流产物：

```text
- 不得使用 sf_safe_bash 写 .specforge/work-items/；
- 必须由 Orchestrator 调用 sf_artifact_write；
- sf_safe_bash 对 .specforge/work-items/ 的写入拒绝应是 retryable policy violation，不应直接造成不可恢复 HardStop。
```

<!-- SpecForge V11 Implementation Artifact Write Guard END -->



<!-- SpecForge V12 Workflow Authority + Approval Boundary BEGIN -->

# Feature Workflow 当前执行合同（实现标识 V12）

feature_spec 的权威身份为：

```text
workflow_type=feature_spec
workflow_path=requirement_change_path
workflow_skill=sf-workflow-feature-spec
```

创建 WI 只能从 `created` 开始，不得使用 legacy `intake` 状态。

用户审批必须来自用户明确回复。记录审批时必须带：

```text
user_response_quote="用户原话"
```

没有用户原话，不得记录 `user_approved`。

<!-- SpecForge V12 Workflow Authority + Approval Boundary END -->

## Contract 消费者闭环

- 设计阶段用 `DD-* constrained_by Contract-ID` 在 `candidates/trace_delta.md` 的 `SPECFORGE_GOVERNANCE_DELTA_START/END` 标记区段登记消费者变化；同一文件原有的 REQ→AC→DD→TASK 追溯内容继续保留。
- 除下文 D32 纯文档恢复中已核实的规格矛盾纠正外，Contract 变化必须从 Prospective Trace 展开全部消费 Module，并在同一个 WI 中完成 Design、Task、Code Permission、Implementation 和 Verification 闭环。
- Merge 保留 `trace_delta.md` 中完整的 REQ 追溯内容，并仅对正式 `trace_matrix.md` 的 Governance Relations 标记区段执行 `Current Governance Relations + ADD - REMOVE`；不得用治理 Delta 覆盖整个正式 Trace 文档。
- Module `trace.md` 由正式 Project Trace 自动生成，不得独立编辑。

### D32 纯文档恢复的消费者义务（SPS §6.5）

仅限 Runtime 证明的原 WI 已合并、从未实施且已受控恢复，正式代和归档无漂移、登记表原样继承、冻结 Task 仅对应显式 `documentation_context` 的精确普通 Markdown 文件且无业务写权限。无证明仍按普通规则，不能改变冻结 Task、范围或权限。

- `sf-design` 与 `sf-requirements` 对照本代设计、业务 REQ 与 AC，逐项比较全部已登记的正式与候选模块契约原件，含 Schema 投影未保留的字段和嵌套操作。只可澄清既有职责、约束或证据说明。行为、接口、数据形状、输入输出、异常、权限、身份、归属、依赖和消费者均须不变。缺证、语义变化或歧义即停，不接受摘要或自述替代。
- `sf-task-planner` 从正式 Trace 与 Prospective Trace 的 `DD-* constrained_by Contract-ID` 反查全部消费者，不依赖触发清单或治理边增量。核对每个消费者 DD 的同代设计、DD 正文明确引用且归属该消费模块的业务 REQ 与 AC、模块 Trace、总追踪矩阵和冻结文档任务。两张追踪表中该 REQ 的行均须有该 DD。
- 仅由 `sf-task-planner` 在现有 `candidates/trace_delta.md` 治理关系标记区外，为每个变更契约与消费 DD 的组合各写一行普通文本，列格式如下。

D32-DOC | <Contract-ID> | <DD-ID> | <TASK-ID> | <REQ-ID> | <具体后续实施义务> | <验证方法及预期>

行首尾不加竖线，列内不得含竖线，不使用代码围栏、列表前缀或表头。按真实 ID 填写，写明具体实施边界、验证步骤与可观察预期。末列至少列一个与义务相符且在该 REQ 两张追踪表中均已列明的证据通道，可选 `E-IT`、`E-API`、`E-UI`、`E-DOC`、`E-EXT`、`E-LIC`、`E-UNIT`、`E-MANUAL`。空项、占位、复制、遗漏、重复、额外或漂移均拒绝。`sf-orchestrator` 逐对复核后才能重新封存、执行完整 Gate 并请用户单独批准新 Candidate。清单不创建治理边，不扩大权限，不计作已实施或验证通过。后续实施必须另行规划、批准、授权和验真。

### 治理原件完整读取与拒绝停机（SPS §9.2.9）

- 当前 WI 已登记的非删除候选和 `implementation_baseline.json` 使用 `sf_governance_read`。
- 对当前活动 WI 的正式模块契约，先核对 Candidate Manifest 中唯一的 `module_contract` 替换条目与正式 Spec Manifest 的模块登记。确认模块码、候选路径和正式目标后，优先用 `sf_governance_read` 读取正式目标，`artifact` 必须精确为 `.specforge/project/modules/<MODULE_CODE>/contracts.json`。Daemon 每块核验两份清单、基线规格版本、正式清单 SHA-256 前置条件和契约归属。不得猜测路径、试探未核实的目标或用候选替代正式原件。
- 每份原件分别分页。从 offset=0 开始，后续保持同一 version，以返回的 next_offset 作为下一块 offset，连续读到 eof=true 后停止翻页，保留完整 sha256 与版本。不把单块、原生 Read 的长行截断、Grep 命中、Gate 回显或历史副本拼凑为完整当前原件。读取版本漂移或拒绝时停止依赖该原件的修复，不能猜测覆盖。
- `sf_safe_bash` 仍不能读取治理文件。明确治理路径策略拒绝会由 Runtime 锁存 HardStop 并取消当前委派链生成；取消失败仍保留停点，不得换 read/grep/task 或其他入口继续本轮。恢复只由正式 owner 处理原拒绝和 resolution，不重发已保存指令，不扩大权限、不改冻结 Task。普通文件不存在、模型限流不等同这一特定策略拒绝。
- 状态迁移及依赖其结果的读取必须串行：先等待迁移真实成功，再重新读取当前原件。相同 snapshot_id 不证明 captured_at、候选内容或全部未来路径均未变化。
- 原始字节完整不证明业务语义通过，诊断 handoff 不等于 Candidate 就绪。原审查问题必须逐项给出真实修改、独立验证或未解决状态，不代用户批准。

Gate 诊断省略 `diagnostic_user_message_id` 时，Runtime 只可从已核验的当前运行 assistant 调用读取真实 parentID，再独立核验该同会话用户消息；显式提供的 ID 必须逐字匹配该父消息，不得从无效 ID 回退。完整原文、时序、owner、当前 Attempt/历史摘要和二次调用校验保持不变。`allowed_next_action` 与 `resume_from_step` 必须为精确常量 `gate_owner_repair_once`，说明文字放入 reason；错误字段返回固定诊断，不产生恢复授权或重试。
