import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const authorityPath = resolve(repoRoot, 'docs/design/SpecForge架构一致性治理最终实施方案.md');
const featureSkillPath = resolve(repoRoot, 'setup/userlevel-opencode/skills/sf-workflow-feature-spec/SKILL.md');
const plannerPath = resolve(repoRoot, 'setup/userlevel-opencode/agents/sf-task-planner.md');
const designPath = resolve(repoRoot, 'setup/userlevel-opencode/agents/sf-design.md');
const orchestratorPath = resolve(repoRoot, 'setup/userlevel-opencode/agents/sf-orchestrator.md');

describe('Phase 11 agent guidance authority contract', () => {
  it('keeps session continuity in the stable entry and dual execution-mode protocol', async () => {
    const authority = await readFile(authorityPath, 'utf8');
    for (const token of [
      'GOV-CONT-001',
      'AGENTS.md',
      'node scripts/project-session-bootstrap.mjs',
      'docs/project-status.md 的 NEXT_LEGAL_ACTION',
      'GOV-EXECUTION-MODE-001',
      'CODEX_DIRECT',
      'WORKBUDDY_COORDINATED',
      'docs/rule/specforge-execution-mode-and-evidence-protocol.md',
    ]) expect(authority, token).toContain(token);
    expect(authority).not.toContain('GOV-STAGE-AGENT-SESSION-001');
  });

  it('locks feature workflow to the canonical Impact Scope and Runtime-owned manifest', async () => {
    const skill = await readFile(featureSkillPath, 'utf8');
    for (const token of [
      'affected_modules', 'architecture_refs', 'data_model_refs', 'design_refs',
      'project_contract_refs', 'module_contract_refs', 'planned_code_paths',
      'Runtime -> candidate_manifest.json',
      'Orchestrator 不手工写 `candidate_manifest.json`',
      '下一 Attempt 仍失败时停止并报告 blocker',
    ]) expect(skill, token).toContain(token);
    expect(skill).toContain('不使用 `modules`、`declared_modules` 或 `effective_modules` 代替该正式字段');
  });

  it('locks task planner to formal DATA/DD/Contract trace semantics', async () => {
    const planner = await readFile(plannerPath, 'utf8');
    for (const token of [
      'DATA-* | constrained_by | ARCH-*',
      'DD-* | constrained_by | ARCH-*',
      'DD-* | constrained_by | DATA-*',
      'DD-* | constrained_by | <Project 或 Module Contract ID>',
      '<Project Contract ID> | enforces | <其每个 ARCH-/DATA- source_ref>',
      '<Module Contract ID> | enforces | <其每个 DD- source_ref>',
    ]) expect(planner, token).toContain(token);
  });

  it('keeps D32 document obligations separate from governance edges and execution authority', async () => {
    const agents = resolve(repoRoot, 'setup/userlevel-opencode/agents');
    const loadAgent = (name: string) => readFile(resolve(agents, `sf-${name}.md`), 'utf8');
    const roles = ['orchestrator', 'requirements', 'design', 'task-planner', 'reviewer', 'executor', 'verifier'];
    const texts = await Promise.all(roles.map(loadAgent));
    const workflow = await readFile(featureSkillPath, 'utf8');
    const row = 'D32-DOC | <Contract-ID> | <DD-ID> | <TASK-ID> | <REQ-ID> | <具体后续实施义务> | <验证方法及预期>';
    for (const text of [...texts, workflow]) {
      for (const item of ['已合并', '从未实施', '已受控恢复', '登记表原样继承', '冻结 Task', 'documentation_context', 'D32-DOC']) {
        expect(text).toContain(item);
      }
    }
    const [orchestrator, requirements, design, planner, reviewer, executor, verifier] = texts;
    for (const text of [orchestrator, requirements, design, planner, workflow]) {
      for (const item of ['Schema 投影未保留的字段和嵌套操作', '正式 Trace 与 Prospective Trace', '正文明确引用', '模块 Trace', '总追踪矩阵']) {
        expect(text).toContain(item);
      }
    }
    for (const text of [planner, workflow]) {
      const lines = text.split(/\r?\n/);
      expect(lines.filter(line => line.includes('D32-DOC |'))).toEqual([row]);
      const before = lines.slice(0, lines.indexOf(row));
      expect(before.filter(line => /^\s*```/.test(line)).length % 2).toBe(0);
      expect(before.lastIndexOf('<!-- SPECFORGE_GOVERNANCE_DELTA_START -->')).toBeLessThanOrEqual(
        before.lastIndexOf('<!-- SPECFORGE_GOVERNANCE_DELTA_END -->'),
      );
      for (const token of ['治理关系标记区外', '首尾不加竖线', '列内不得含竖线', '该 REQ 两张追踪表中均已列明',
        'E-IT', 'E-API', 'E-UI', 'E-DOC', 'E-EXT', 'E-LIC', 'E-UNIT', 'E-MANUAL', '可观察预期', '不创建治理边']) {
        expect(text).toContain(token);
      }
    }
    expect(planner).toContain('不能改冻结 Task');
    expect(workflow).toContain('同一个 WI 中完成 Design、Task、Code Permission、Implementation 和 Verification 闭环');
    expect(orchestrator).toContain('仍需用户单独批准新 Candidate');
    expect(reviewer).toContain('不得将摘要、义务行或文档交付视为业务实施');
    expect(executor).toContain('不授予业务写权限');
    expect(verifier).toContain('未执行的业务验证仍为 `not_executed`');
  });

  it('locks task planner write scope to approved Impact Scope and Module ownership', async () => {
    const planner = await readFile(plannerPath, 'utf8');
    for (const token of [
      '精确文件 / 目录前缀 / glob',
      'Task 可以把目录或 glob 收窄为具体文件，但不得扩大',
      'SCOPE_EXPANSION_REQUIRED',
      '0 个 Module 或多个 Module',      'affected_modules',
      'task-document/v1',
      '- **allowed_write_files**: [<repo-relative-file-1>, <repo-relative-file-2>]',
      '多行反引号列表仅用于 legacy 只读兼容',
    ]) expect(planner, token).toContain(token);
  });
  it('locks sf-design to the canonical Module Contract Candidate producer contract', async () => {
    const design = await readFile(designPath, 'utf8');
    for (const token of [
      'ModuleContractFileSchema',
      'sf_artifact_write(file_type=candidate_module_contract, module_id=<MODULE>)',
      '"schema_version": "1.0"',
      '"owner_module": "<MODULE>"',
      '"contracts": {',
      '"shared_enums": []',
      '"invariants": []',
      '"public_interfaces": []',
      '"extension_points": []',
      'candidate_manifest.json',
      'Runtime 独占物化',
    ]) expect(design, token).toContain(token);
    expect(design).not.toContain('- 在 `candidate_manifest.json` 中正确登记 Candidate 条目。');
    expect(design).toContain('不得另造顶层 `internal_interfaces`');
    expect(design).toContain('不得另造顶层 `boundary_constraints`');
  });

  it('locks orchestrator to affected_modules instead of invented aliases', async () => {
    const orchestrator = await readFile(orchestratorPath, 'utf8');
    for (const token of [
      'affected_modules', 'architecture_refs', 'data_model_refs', 'design_refs',
      'project_contract_refs', 'module_contract_refs', 'planned_code_paths',
      '不得以 `modules`、`declared_modules`、`effective_modules` 替代正式字段',
    ]) expect(orchestrator, token).toContain(token);
  });

  it('persists the dual execution-mode and evidence protocol across authority documents', async () => {
    const [authority, agents, registry, projectStatus] = await Promise.all([
      readFile(authorityPath, 'utf8'),
      readFile(resolve(repoRoot, 'AGENTS.md'), 'utf8'),
      readFile(resolve(repoRoot, 'docs/product-specification/authority-registry.md'), 'utf8'),
      readFile(resolve(repoRoot, 'docs/project-status.md'), 'utf8'),
    ]);
    expect(authority).toContain('docs/rule/specforge-execution-mode-and-evidence-protocol.md');
    expect(authority).toContain('CODEX_DIRECT');
    expect(authority).toContain('WORKBUDDY_COORDINATED');
    expect(authority).toContain('所有 current-handoff 类旧表达均已失效');
    expect(agents).toContain('CODEX_DIRECT');
    expect(agents).toContain('WORKBUDDY_COORDINATED');
    expect(agents).toContain('docs/rule/specforge-execution-mode-and-evidence-protocol.md');
    expect(registry.split('AR-DEC-05').length - 1).toBeGreaterThanOrEqual(1);
    expect(registry).toContain('执行与证据规则，不是产品规格');
    expect(projectStatus).toContain('PROJECT_STATUS_SCHEMA=2');
    expect(projectStatus).toContain('EXECUTION_MODE=');
    expect(projectStatus).toContain('EXECUTION_STATE=');
    expect(projectStatus).toContain('EXECUTION_PROTOCOL=');
    expect(projectStatus).toContain('EXECUTION_PLANNER=');
    expect(projectStatus).toContain('EXECUTION_ACTOR=');
    expect(projectStatus).toContain('EXECUTION_AUDITOR=');
    expect(projectStatus).toContain('EXECUTION_RUN_ID=');
    expect(projectStatus).toContain('EXECUTION_EVIDENCE_ROOT=');
    expect(projectStatus).toContain('LAST_EXECUTION_CHECKPOINT=');
    expect(projectStatus).toContain('NEXT_EXECUTION_STOP=');
  });
});
