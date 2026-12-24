import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkDocumentationContractCoverage } from './documentation-contract-coverage';
import { checkContractIntegrity } from './contract-integrity';
import { inspectProjectGovernanceContractConsumers } from './project-governance-v2';
import { validateTaskArtifactContract } from './sf_markdown_verification_parser';

const roots: string[] = [];
const wi = 'WI-0042';
const taskId = `TASK-${wi}-001`;
const docPath = 'docs/plan.md';
const apiId = 'OrderPublishApi';
const dd = 'DD-ORD-001';
const req = 'REQ-ORD-001';
const duty = '后续工作项实施发布前审批人校验，缺失审批人时阻止部署';
const method = 'E-IT 提交未配置审批人的订单，预期发布失败且无部署记录';
const record = ['D32-DOC', apiId, dd, taskId, req, duty, method].join(' | ');
const row = `| ${req} | AC-ORD-001-1 | ${dd} | phase-5 后续 WI | ${method} |`;
const matrix = ['| REQ | AC | DD | Task | Evidence |', '|---|---|---|---|---|', row].join('\n');
const deltaHeader = '| Operation | From | Relation | To |\n|---|---|---|---|';
const task = [
  `### ${taskId} 发布实施计划`,
  '- **refs**: [REQ-ORD-002, DD-ORD-002]',
  `- **allowed_write_files**: [${docPath}]`,
  '- **verification_commands**:',
  '  - unit:',
  "    - `node -e \"require('node:assert')(require('node:fs').existsSync('docs/plan.md'))\"`",
  '',
].join('\n');

afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (
      path.dirname(root) !== path.resolve(os.tmpdir()) ||
      !path.basename(root).startsWith('sf-doc-coverage-')
    )
      throw new Error('UNSAFE_TEST_CLEANUP');
    await fs.rm(root, { recursive: true, force: true });
  }
});

function registry(owner: string, description: string) {
  const publish = {
    id: apiId,
    name: '订单发布',
    kind: 'REST',
    owner_module: owner,
    source_refs: [dd],
    enforcement: 'EVREQ-ORD-001-1 发布预检集成测试',
    description,
    operations: [
      {
        signature: 'POST /api/orders/{id}/publish',
        request: '{orderId}',
        response: '{version}',
        errors: ['APPROVER_MISSING'],
      },
    ],
  };
  return {
    schema_version: '1.0',
    owner_module: owner,
    contracts: {
      shared_enums: [],
      invariants: [],
      public_interfaces: owner === 'ORD' ? [publish] : [],
      extension_points: [],
    },
  };
}

// The authenticated recovery verdict is the caller's input. This fixture exercises
// its consumer only. A marker on disk is never an independent proof of recovery.
async function fixture(options: { secondConsumer?: boolean; ordinary?: boolean } = {}) {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-doc-coverage-'));
  roots.push(projectRoot);
  const workItemDir = path.join(projectRoot, '.specforge/work-items', wi);
  const formal = (name: string) => '.specforge/project/' + name;
  const work = (name: string) => `.specforge/work-items/${wi}/${name}`;
  const candidate = (name: string) => work('candidates/project/modules/' + name);
  const targets = {
    original: formal('modules/ORD/contracts.json'),
    proposed: candidate('ORD/contracts.candidate.json'),
    design: candidate('ORD/design.candidate.md'),
    requirements: candidate('ORD/requirements.candidate.md'),
    trace: candidate('ORD/trace.candidate.md'),
    declaration: candidate('DOC/module.candidate.json'),
    delta: work('candidates/trace_delta.md'),
    tasks: work('candidates/tasks.md'),
    metadata: work('work_item.json'),
    trigger: work('trigger_result.json'),
    manifest: work('candidate_manifest.json'),
  };
  async function write(relative: string, value: string | object) {
    const file = path.join(projectRoot, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  }
  const read = (relative: string) => fs.readFile(path.join(projectRoot, relative), 'utf8');
  async function replace(relative: string, previous: string, next: string) {
    const text = await read(relative);
    expect(text).toContain(previous);
    await write(relative, text.replace(previous, next));
  }
  const modules = ['DOC', 'ORD'].map(module_code => ({
    module_code,
    code_paths: module_code === 'DOC' ? [docPath] : ['src/orders/**'],
    module_file: formal(`modules/${module_code}/module.json`),
    requirements: formal(`modules/${module_code}/requirements.md`),
    design: formal(`modules/${module_code}/design.md`),
    contracts: formal(`modules/${module_code}/contracts.json`),
    trace: formal(`modules/${module_code}/trace.md`),
  }));
  await write(formal('spec_manifest.json'), {
    schema_version: '1.0',
    project_spec_version: 'PSV-0002',
    last_merged_work_item: wi,
    default_module: 'DOC',
    project: {},
    modules,
  });
  await write(
    formal('architecture.md'),
    '# Architecture\n### ARCH-ORD-001 发布边界\n应用服务编排发布。\n'
  );
  await write(formal('data_model.md'), '# Data\n### DATA-ORD-001 订单\n约束见 ARCH-ORD-001。\n');
  const relations = [
    '| From | Relation | To |',
    '|---|---|---|',
    '| DATA-ORD-001 | constrained_by | ARCH-ORD-001 |',
    `| ${dd} | constrained_by | DATA-ORD-001 |`,
    '| DD-ORD-002 | constrained_by | ARCH-ORD-001 |',
    `| ${apiId} | enforces | ${dd} |`,
    `| ${dd} | constrained_by | ${apiId} |`,
  ];
  const secondMethod = 'E-DOC 复核发布计划中的审批人预检步骤，预期包含缺失审批人时的阻断条件';
  const secondRow = row.replaceAll('ORD-001', 'ORD-002').replace(method, secondMethod);
  const secondRecord = record
    .replaceAll('ORD-001', 'ORD-002')
    .replace(duty, '后续工作项在发布计划中列出审批人缺失时的阻断条件')
    .replace(method, secondMethod);
  if (options.secondConsumer) relations.push(`| DD-ORD-002 | constrained_by | ${apiId} |`);
  const rows = options.secondConsumer ? matrix + '\n' + secondRow : matrix;
  const obligations = options.secondConsumer ? record + '\n' + secondRecord : record;
  await write(formal('trace_matrix.md'), rows + '\n\n' + relations.join('\n') + '\n');
  const entries = [];
  const requirements = [
    '### REQ-ORD-001 发布前校验',
    '应用服务校验审批人后才可部署。',
    '#### 验收标准',
    '- AC-ORD-001-1 [Ubiquitous]: 缺少审批人时拒绝发布且不得部署。',
    '- required_evidence: EVREQ-ORD-001-1 发布失败且没有部署记录 (E-IT)。',
    '### REQ-ORD-002 发布计划',
    '实施计划列出审批人校验步骤。',
    '#### 验收标准',
    '- AC-ORD-002-1 [Ubiquitous]: 发布计划包含缺少审批人的拒绝场景。',
    '',
  ].join('\n');
  const design = [
    '#### DD-ORD-001 发布预检',
    '依照 REQ-ORD-001，应用服务编排发布，订单模块预检审批人。约束见 OrderPublishApi。',
    '#### DD-ORD-002 发布计划',
    '依照 REQ-ORD-002，记录发布前的审批人校验和缺失时的拒绝场景。',
    '',
  ].join('\n');
  const updated = registry('ORD', '由应用服务编排，订单模块负责发布前的审批人校验。');
  for (const mod of modules) {
    const id = mod.module_code;
    const isDoc = id === 'DOC';
    const definition = {
      schema_version: '1.0',
      module_code: id,
      status: 'active',
      code_paths: mod.code_paths,
      contracts: mod.contracts,
    };
    const body = isDoc ? '# 计划\n参考 DD-ORD-002。\n' : design;
    const reqText = isDoc
      ? '---\nrequirements_role: reference_context\n---\n# 索引\nREQ-ORD-002\n'
      : requirements;
    await write(mod.module_file, definition);
    await write(mod.requirements, reqText);
    await write(mod.design, body);
    await write(mod.contracts, registry(id, '订单模块编排发布并校验审批人。'));
    await write(mod.trace, relations.slice(0, isDoc ? 2 : undefined).join('\n') + '\n');
    const files: Array<[string, string, string | object]> = [
      [
        'module.json',
        'module_definition',
        isDoc ? { ...definition, implementation_kind: 'documentation_context' } : definition,
      ],
      ['requirements.md', 'requirements', reqText],
      ['design.md', 'design', isDoc ? body : body.replace('编排发布', '统一编排发布')],
      ['contracts.json', 'module_contract', isDoc ? registry(id, '') : updated],
      ['trace.md', 'module_trace', isDoc ? '# 计划索引\n' : rows + '\n'],
    ];
    for (const [name, type, value] of files) {
      const candidate_path = `candidates/project/modules/${id}/${name.replace('.', '.candidate.')}`;
      await write(work(candidate_path), value);
      entries.push({
        candidate_path,
        target_path: formal(`modules/${id}/${name}`),
        module_id: id,
        type,
        operation: 'replace',
      });
    }
  }
  const registryPath = 'candidates/project/extension_registry.json';
  const inherited = { schema_version: '1.0', contracts: registry('DOC', '').contracts };
  await write(formal('extension_registry.json'), {
    ...inherited,
    project_spec_version: 'PSV-0002',
  });
  await write(work(registryPath), { ...inherited, project_spec_version: 'PSV-0001' });
  entries.push(
    {
      candidate_path: registryPath,
      target_path: formal('extension_registry.json'),
      type: 'extension_registry',
      operation: 'replace',
    },
    {
      candidate_path: 'candidates/trace_delta.md',
      target_path: formal('trace_matrix.md'),
      type: 'trace_delta',
      operation: 'replace',
    }
  );
  const identity = {
    work_item_id: wi,
    workflow_type: 'feature_spec',
    workflow_path: 'requirement_change_path',
  };
  await write(targets.manifest, {
    ...identity,
    schema_version: '1.0',
    base_spec_version: 'PSV-0002',
    merge_required: true,
    entries,
  });
  await write(targets.metadata, {
    ...identity,
    schema_version: '1.1',
    code_change_allowed: false,
    allowed_write_files: [],
  });
  const scope = {
    affected_modules: ['DOC'],
    planned_code_paths: [docPath],
    design_refs: [],
    project_contract_refs: [],
    module_contract_refs: [],
  };
  await write(targets.trigger, { ...identity, impact_scope: scope });
  await write(targets.tasks, task);
  const delta = [
    '## 追溯矩阵',
    rows,
    '',
    '## 后续实施验证义务',
    options.ordinary ? '' : obligations,
    '',
    '<!-- SPECFORGE_GOVERNANCE_DELTA_START -->',
    deltaHeader,
    '<!-- SPECFORGE_GOVERNANCE_DELTA_END -->',
    '',
  ].join('\n');
  await write(targets.delta, delta);
  if (!options.ordinary) {
    await write(work('preimplementation_spec_recovery.json'), {
      work_item_id: wi,
      status: 'applied',
    });
  }
  async function snapshots() {
    const input = { projectRoot, workItemDir };
    const current = await inspectProjectGovernanceContractConsumers({
      ...input,
      prospective: false,
    });
    const prospective = await inspectProjectGovernanceContractConsumers({
      ...input,
      prospective: true,
    });
    return { ...input, current, prospective };
  }
  async function check(recoveryVerified = !options.ordinary) {
    return checkDocumentationContractCoverage({ ...(await snapshots()), recoveryVerified });
  }
  return {
    projectRoot,
    targets,
    check,
    snapshots,
    read,
    write,
    replace,
    updated,
    secondRecord,
    entries,
  };
}

async function expectBlocked(f: Awaited<ReturnType<typeof fixture>>, verified = true) {
  const result = await f.check(verified);
  expect(result.applicable, result.details).toBe(true);
  expect(result.passed, result.details).toBe(false);
  expect(result.details.trim()).not.toBe('');
}

describe('D32 documentation-only recovery of contradictory module contracts', () => {
  test('requires trace coverage despite empty trigger contract refs and zero relation delta', async () => {
    const f = await fixture();
    const input = await f.snapshots();
    const validation = validateTaskArtifactContract(task, { requireAllowedWriteFiles: true });
    expect(validation.valid, JSON.stringify(validation.issues)).toBe(true);
    expect(validation.tasks[0].refs).not.toContain(dd);
    for (const snapshot of [input.current, input.prospective]) {
      expect(snapshot.trace_issues).toEqual([]);
      expect(snapshot.consumers.filter(c => c.contract_id === apiId)).toMatchObject([
        { design_id: dd, module_code: 'ORD' },
      ]);
    }
    expect(input.prospective.trace_delta_operations).toEqual([]);
    const original = await f.read(f.targets.original);
    const result = await checkDocumentationContractCoverage({ ...input, recoveryVerified: true });
    expect(result.applicable, result.details).toBe(true);
    expect(result.passed, result.details).toBe(true);
    const evidence = result.inputFiles.map(file => path.resolve(f.projectRoot, file));
    for (const file of Object.values(f.targets)) {
      expect(evidence).toContain(path.join(f.projectRoot, file));
    }
    expect(await f.read(f.targets.tasks)).toBe(task);
    expect(await f.read(f.targets.original)).toBe(original);
  });

  test('ordinary, unmarked edits do not enter the documentation exception', async () => {
    const f = await fixture({ ordinary: true });
    expect((await f.check(false)).applicable).toBe(false);
  });

  test('a recovery marker and coverage text cannot replace authenticated recovery', async () => {
    await expectBlocked(await fixture(), false);
  });

  test('the integrity entry point rejects claimed coverage without the owner proof', async () => {
    const f = await fixture();
    const { workItemDir, projectRoot } = await f.snapshots();
    const result = await checkContractIntegrity({ workItemDir, projectRoot });
    expect(result.checks).toContainEqual(
      expect.objectContaining({
        check_id: 'documentation_contract_consumer_coverage',
        passed: false,
        severity: 'error',
        details: 'D32_DOC_RECOVERY_PROOF',
      })
    );
  });

  test('an omitted obligation and a widened trigger cannot hide a frozen document task', async () => {
    const f = await fixture();
    await f.replace(f.targets.delta, record, '');
    await f.replace(f.targets.trigger, docPath, 'src/orders/api.ts');
    await expectBlocked(f);
  });

  test('rejects an ambiguous key in the raw operation before schema projection', async () => {
    const f = await fixture();
    await f.replace(
      f.targets.proposed,
      '"response":',
      '"respo\\u006ese": "different", "response":'
    );
    await expectBlocked(f);
  });

  test('a corrected AC cannot silently change the existing requirement', async () => {
    const f = await fixture();
    await f.replace(f.targets.requirements, '拒绝发布且不得部署', '允许发布和部署');
    await expectBlocked(f);
  });

  test('each real consumer requires an independent obligation even with one contract owner', async () => {
    const f = await fixture({ secondConsumer: true });
    const result = await f.check();
    expect(result.applicable, result.details).toBe(true);
    expect(result.passed, result.details).toBe(true);
    await f.replace(f.targets.delta, f.secondRecord, '');
    await expectBlocked(f);
  });

  test.each([
    ['missing', ''],
    ['duplicate', record + '\n' + record],
    ['extra', record + '\n' + record.replace(apiId, 'OtherPublishApi')],
    ['wrong consumer', record.replace(dd, 'DD-ORD-002')],
    ['wrong module', record.replace(dd, 'DD-DOC-001')],
    ['foreign task', record.replace(taskId, 'TASK-WI-0043-001')],
    ['unknown task', record.replace(taskId, 'TASK-WI-0042-099')],
    ['unrelated requirement', record.replace(req, 'REQ-ORD-002')],
    ['empty obligation', record.replace(duty, '')],
    ['no evidence channel', record.replace(method, '检查是否拒绝发布并核对记录')],
    ['empty evidence', record.replace(method, '')],
    ['mismatched channel', record.replace('E-IT', 'E-API')],
    ['unknown channel', record.replace('E-IT', 'E-FAKE')],
    ['placeholder', record.replace(duty, 'TODO')],
    ['list item', '- ' + record],
    ['extra field', record + ' | E-IT'],
    ['pipe table', '| ' + record + ' |'],
    ['fenced example', '```text\n' + record + '\n```'],
    ['comment', '<!--\n' + record + '\n-->'],
  ])('rejects an invalid obligation: %s', async (_name, replacement) => {
    const f = await fixture();
    await f.replace(f.targets.delta, record, replacement);
    await expectBlocked(f);
  });

  test('an obligation cannot be hidden in the governance delta', async () => {
    const f = await fixture();
    await f.replace(f.targets.delta, record, '');
    await f.replace(f.targets.delta, deltaHeader, record + '\n\n' + deltaHeader);
    await expectBlocked(f);
  });

  test.each(['trace', 'delta'] as const)(
    'requires an independent evidence row in %s',
    async key => {
      const f = await fixture();
      await f.replace(f.targets[key], row, row.replace(method, '后续工作项负责'));
      await expectBlocked(f);
    }
  );

  test.each(['trace', 'delta'] as const)('binds the exact requirement and DD in %s', async key => {
    const f = await fixture();
    await f.replace(f.targets[key], row, row.replace(dd, 'DD-ORD-002'));
    await expectBlocked(f);
  });

  test.each<[keyof Awaited<ReturnType<typeof fixture>>['targets'], string, string]>([
    ['design', '#### DD-ORD-001 发布预检', '说明中提到 DD-ORD-001 发布预检'],
    ['design', '依照 REQ-ORD-001', '依照 REQ-ORD-002'],
    ['requirements', '### REQ-ORD-001 发布前校验', '### REQ-ORD-003 发布前校验'],
    ['metadata', '"code_change_allowed": false', '"code_change_allowed": true'],
    ['metadata', '"allowed_write_files": []', '"allowed_write_files": ["src/orders/api.ts"]'],
    ['tasks', docPath, 'src/orders/api.ts'],
    ['tasks', docPath, 'docs/other.md'],
    ['tasks', '**verification_commands**', '**untyped_commands**'],
    ['declaration', 'documentation_context', 'implementation'],
    ['declaration', docPath, 'docs/*.md'],
    ['trigger', docPath, 'docs/other.md'],
    ['trigger', '"DOC"', '"ORD"'],
  ])('rejects incompatible %s content (%s → %s)', async (key, from, to) => {
    const f = await fixture();
    await f.replace(f.targets[key], from, to);
    await expectBlocked(f);
  });

  test.each(['ADD', 'REMOVE'] as const)('rejects %s of a formal consumer edge', async op => {
    const f = await fixture();
    const consumer = op === 'ADD' ? 'DD-ORD-002' : dd;
    const addition = `| ${op} | ${consumer} | constrained_by | ${apiId} |`;
    await f.replace(f.targets.delta, deltaHeader, deltaHeader + '\n' + addition);
    const { prospective } = await f.snapshots();
    expect(prospective.trace_delta_operations).toHaveLength(1);
    expect(prospective.trace_issues).toEqual([]);
    await expectBlocked(f);
  });

  test.each(['signature', 'request', 'response', 'errors'] as const)(
    'rejects nested REST %s drift omitted from the schema projection',
    async key => {
      const f = await fixture();
      const before = await f.snapshots();
      const operation = f.updated.contracts.public_interfaces[0].operations[0];
      if (key === 'errors') operation.errors.push('UNAUTHORIZED');
      else operation[key] += ' changed';
      await f.write(f.targets.proposed, f.updated);
      const after = await f.snapshots();
      expect(after.prospective.contracts).toEqual(before.prospective.contracts);
      await expectBlocked(f);
    }
  );

  test.each(['ownership', 'identity', 'source', 'duplicate'] as const)(
    'rejects altered contract %s',
    async change => {
      const f = await fixture();
      const list = f.updated.contracts.public_interfaces;
      if (change === 'ownership') list[0].owner_module = 'DOC';
      if (change === 'identity') list[0].id = 'ReplacementApi';
      if (change === 'source') list[0].source_refs = ['DD-ORD-002'];
      if (change === 'duplicate') list.push({ ...list[0] });
      await f.write(f.targets.proposed, f.updated);
      await expectBlocked(f);
    }
  );

  test.each(['module_contract', 'design', 'module_trace', 'requirements'] as const)(
    'rejects a duplicate %s registration instead of taking the last copy',
    async type => {
      const f = await fixture();
      const entry = f.entries.find(
        e => e.type === type && 'module_id' in e && e.module_id === 'ORD'
      );
      expect(entry).toBeDefined();
      const manifest = JSON.parse(await f.read(f.targets.manifest)) as Record<string, unknown>;
      await f.write(f.targets.manifest, { ...manifest, entries: [...f.entries, entry] });
      await expectBlocked(f);
    }
  );
});
