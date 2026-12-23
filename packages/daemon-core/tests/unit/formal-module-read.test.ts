import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canonicalProjectSpecModuleEntry, projectSpecManifest } from '@specforge/types';
import type { RequiredVerificationSourceRequest } from '@specforge/types/trusted-tool-invocation';
import { getHandler } from '../../src/tools/ToolDispatcher';
import '../../src/tools/handlers/sf-governance-read';
import {
  GOVERNANCE_READ_FILE_LIMIT,
  readGovernanceArtifact,
} from '../../src/tools/lib/governance-artifact-read';
import { checkHardStop, guardHardStop } from '../../src/tools/lib/hard-stop-latch';
import { checkNativeTool } from '../../src/tools/lib/native-write-boundary';
import { authoritativeStateFixture } from '../helpers/authoritative-state-fixture';
import { requiredVerificationDepsForFixture } from '../helpers/required-verification-fixture';

const roots: string[] = [];
const wi = 'WI-0042';
const artifact = '.specforge/project/modules/DEMO/contracts.json';
const candidate = 'candidates/project/modules/DEMO/contracts.candidate.json';
const args = { work_item_id: wi, artifact };
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const registration = canonicalProjectSpecModuleEntry('DEMO', { include_governance: true });
const binding = {
  candidate_path: candidate,
  target_path: artifact,
  type: 'module_contract',
  module_id: 'DEMO',
  operation: 'replace',
};
const empty = { shared_enums: [], invariants: [], public_interfaces: [], extension_points: [] };
const invariant = {
  id: 'OnlyThisModule',
  owner_module: 'DEMO',
  scope: 'module',
  source_refs: ['DD-DEMO-001'],
  enforcement: 'Read back the original',
  rule: 'formal',
};
function original(rule: string) {
  return JSON.stringify({
    schema_version: '1.0',
    owner_module: 'DEMO',
    contracts: { ...empty, invariants: [{ ...invariant, rule }] },
  });
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'sf-formal-read-'));
  roots.push(root);
  const work = path.join(root, '.specforge', 'work-items', wi);
  const file = path.join(root, artifact);
  const spec = projectSpecManifest(root);
  const manifest = path.join(work, 'candidate_manifest.json');
  const draft = path.join(work, candidate);
  const project = {
    schema_version: '1.0',
    project_spec_version: 'PSV-0027',
    project_name: 'Synthetic formal read',
    project: {
      extension_registry: '.specforge/project/extension_registry.json',
      requirements_index: '.specforge/project/requirements_index.md',
      design_index: '.specforge/project/design_index.md',
      architecture: '.specforge/project/architecture.md',
      glossary: '.specforge/project/glossary.md',
      decisions: '.specforge/project/decisions.md',
      trace_matrix: '.specforge/project/trace_matrix.md',
    },
    default_module: 'DEMO',
    modules: [registration],
    last_merged_targets: [artifact],
  };
  // Bind the exact serialized manifest, including insignificant whitespace.
  const bind = async (raw: string | Buffer, overrides: Record<string, unknown> = {}) => {
    await writeFile(spec, raw);
    await writeFile(
      manifest,
      JSON.stringify({
        schema_version: '1.0',
        work_item_id: wi,
        workflow_path: 'requirement_change_path',
        workflow_type: 'feature_spec',
        merge_required: true,
        base_spec_version: project.project_spec_version,
        project_spec_precondition_sha256: 'sha256:' + sha(raw),
        entries: [binding],
        ...overrides,
      })
    );
  };
  const raw = JSON.stringify(project, null, 2) + '\r\n';
  await mkdir(path.dirname(file), { recursive: true });
  await mkdir(path.dirname(draft), { recursive: true });
  await bind(raw);
  await writeFile(draft, original('different candidate content'));
  await writeFile(file, original('正式🙂'.repeat(800)));
  return { root, file, spec, manifest, draft, project, bind, raw };
}

describe('formal module contract read — SPS 9.2.9', () => {
  it('returns only the registered formal bytes, including an emoji crossing the page boundary', async () => {
    const f = await fixture();
    const start = original('PLACEHOLDER').indexOf('PLACEHOLDER');
    const bytes = Buffer.from(original('x'.repeat(2047 - start) + '🙂中"\\'.repeat(1000)) + '\r\n');
    expect(bytes[2047]).toBe(0xf0);
    await writeFile(f.file, bytes);
    const parts: Buffer[] = [];
    let version: string | undefined;
    let offset = 0;
    do {
      const page = await readGovernanceArtifact(f.root, { ...args, offset, version });
      const part = Buffer.from(page.content);
      expect(page).toMatchObject({
        ...args,
        success: true,
        contract: 'governance-artifact-read/v1',
        truncated: false,
        sha256: sha(bytes),
        chunk_sha256: sha(part),
        total_bytes: bytes.length,
        offset,
        next_offset: offset + part.length,
        eof: offset + part.length === bytes.length,
      });
      expect(part.length).toBeGreaterThan(0);
      expect(part.length).toBeLessThanOrEqual(2048);
      expect(part.equals(bytes.subarray(offset, page.next_offset))).toBe(true);
      if (version === undefined) {
        expect(page.next_offset).toBe(2047);
        expect(page.version).toMatch(/^[0-9a-f]{64}$/);
        version = page.version;
      } else expect(page.version).toBe(version);
      parts.push(part);
      offset = page.next_offset;
    } while (offset < bytes.length);
    expect(Buffer.concat(parts).equals(bytes)).toBe(true);
    expect(await readFile(f.draft, 'utf8')).toBe(original('different candidate content'));
    await expect(readGovernanceArtifact(f.root, { ...args, offset: 2047 })).rejects.toThrow();
    for (const bad of [-1, 0.5, 2048, bytes.length + 1]) {
      await expect(
        readGovernanceArtifact(f.root, { ...args, version, offset: bad })
      ).rejects.toThrow();
    }
  });

  it('accepts an empty registry and preserves additional interface metadata verbatim', async () => {
    const f = await fixture();
    for (const contracts of [
      empty,
      {
        ...empty,
        public_interfaces: [
          { id: 'Lookup', owner_module: 'DEMO', kind: 'REST', operations: [{ method: 'GET' }] },
        ],
      },
    ]) {
      const raw = JSON.stringify({ schema_version: '1.0', owner_module: 'DEMO', contracts }) + '\n';
      await writeFile(f.file, raw);
      expect(await readGovernanceArtifact(f.root, args)).toMatchObject({
        content: raw,
        sha256: sha(raw),
        eof: true,
      });
    }
  });

  it.each([
    'project/modules/DEMO/contracts.json',
    '.specforge/project/modules/demo/contracts.json',
    '.specforge/project/modules/DEMO/contracts.json.bak',
    '.specforge/project/modules/DEMO/../DEMO/contracts.json',
    '.specforge/project/modules/DEMO//contracts.json',
    '.specforge/project/modules/DEMO/module.json',
    '.specforge/project/modules/DEMO/design.md',
    '.specforge/project/modules/OTHER/contracts.json',
    '.specforge/project/extension_registry.json',
    '.specforge/runtime/events.jsonl',
    '.specforge/work-items/WI-0099/candidates/project/modules/DEMO/contracts.candidate.json',
    artifact.replaceAll('/', '\\'),
    './' + artifact,
  ])('never expands the read scope to %s', async invalid => {
    const f = await fixture();
    await expect(readGovernanceArtifact(f.root, { ...args, artifact: invalid })).rejects.toThrow();
  });

  it.each([
    ['wrong WI', { work_item_id: 'WI-0043' }],
    ['stale PSV', { base_spec_version: 'PSV-0026' }],
    ['missing digest', { project_spec_precondition_sha256: undefined }],
    ['wrong digest', { project_spec_precondition_sha256: 'sha256:' + 'f'.repeat(64) }],
    ['no binding', { entries: [] }],
    ['duplicate binding', { entries: [binding, binding] }],
    ['duplicate target', { entries: [binding, { ...binding, candidate_path: 'candidates/x' }] }],
    ['duplicate source', { entries: [binding, { ...binding, target_path: 'project/x' }] }],
    [
      'duplicate module',
      {
        entries: [
          binding,
          { ...binding, candidate_path: 'candidates/x', target_path: 'project/x' },
        ],
      },
    ],
    [
      'shadow target',
      {
        entries: [
          binding,
          {
            ...binding,
            module_id: 'OTHER',
            candidate_path: 'candidates/x',
            target_path: './' + artifact,
          },
        ],
      },
    ],
    [
      'shadow source',
      {
        entries: [
          binding,
          {
            ...binding,
            module_id: 'OTHER',
            candidate_path: './' + candidate,
            target_path: 'project/x',
          },
        ],
      },
    ],
    ['wrong kind', { entries: [{ ...binding, type: 'module_definition' }] }],
    ['wrong module', { entries: [{ ...binding, module_id: 'OTHER' }] }],
    ['unowned', { entries: [{ ...binding, module_id: undefined }] }],
    ['delete', { entries: [{ ...binding, operation: 'delete' }] }],
    ['create', { entries: [{ ...binding, operation: 'create' }] }],
    ['aliased source', { entries: [{ ...binding, candidate_path: './' + candidate }] }],
    ['aliased target', { entries: [{ ...binding, target_path: './' + artifact }] }],
  ] as const)('rejects a candidate manifest with %s', async (_, patch) => {
    const f = await fixture();
    await f.bind(f.raw, patch);
    await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
  });

  it.each([
    ['missing', []],
    ['duplicated', [registration, registration]],
    ['conflicting module alias', [{ ...registration, module_id: 'OTHER' }]],
    ['wrong module', [{ ...registration, module_code: 'OTHER' }]],
    ['misplaced module', [{ ...registration, path: '.specforge/project/modules/OTHER' }]],
    [
      'foreign definition',
      [{ ...registration, module_file: '.specforge/project/modules/OTHER/module.json' }],
    ],
    ['missing contract reference', [{ ...registration, contracts: undefined }]],
    ['noncanonical target', [{ ...registration, contracts: './' + artifact }]],
    ['different target', [{ ...registration, contracts: artifact.replace('DEMO', 'OTHER') }]],
    [
      'shared target',
      [registration, { ...canonicalProjectSpecModuleEntry('OTHER'), contracts: artifact }],
    ],
  ] as const)(
    'rejects a %s formal registration even when its exact bytes were bound',
    async (_, modules) => {
      const f = await fixture();
      await f.bind(JSON.stringify({ ...f.project, modules }));
      await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
    }
  );

  it('rejects malformed JSON, foreign owners and invalid UTF-8 inside a valid JSON string', async () => {
    const f = await fixture();
    const good = original('MARK');
    for (const raw of [
      '{',
      good.replace('"owner_module":"DEMO"', '"owner_module":"OTHER"'),
      good.replace('"extension_points":[]', '"extension_points":null'),
      Buffer.from(good.replace('MARK', '\u0000'), 'utf8').map(b => (b === 0 ? 0xff : b)),
    ]) {
      await writeFile(f.file, raw);
      await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
    }
  });

  it.each([
    ['invariants', invariant],
    ['shared_enums', { id: 'Lifecycle', values: ['started'] }],
    ['public_interfaces', { id: 'Query', description: 'Synthetic API' }],
    ['extension_points', { id: 'Lookup', interface: 'LookupProvider', extend_by: 'Adapter' }],
  ] as const)('checks every %s entry against its file owner', async (field, entry) => {
    const f = await fixture();
    const body = (owner: string) =>
      JSON.stringify({
        schema_version: '1.0',
        owner_module: 'DEMO',
        contracts: { ...empty, [field]: [{ ...entry, owner_module: owner }] },
      });
    await writeFile(f.file, body('DEMO'));
    expect((await readGovernanceArtifact(f.root, args)).content).toBe(body('DEMO'));
    await writeFile(f.file, body('OTHER'));
    await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
  });

  it('binds an optional target hash to the formal bytes, never to a candidate copy', async () => {
    const f = await fixture();
    const bindFile = async (file: string) =>
      f.bind(f.raw, {
        entries: [{ ...binding, target_base_hash: 'sha256:' + sha(await readFile(file)) }],
      });
    await bindFile(f.file);
    expect((await readGovernanceArtifact(f.root, args)).sha256).toBe(sha(await readFile(f.file)));
    await bindFile(f.draft);
    await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
  });

  it.each(['file', 'spec', 'manifest'] as const)(
    'rejects escaped duplicate JSON keys in %s',
    async key => {
      const f = await fixture();
      const text = await readFile(f[key], 'utf8');
      const field = key === 'file' ? 'owner_module' : key === 'spec' ? 'module_code' : 'module_id';
      const name = JSON.stringify(field);
      const duplicate = '"\\u00' + field.charCodeAt(0).toString(16) + field.slice(1) + '"';
      const altered = text.replace(name, duplicate + ':"OTHER",' + name);
      // A last-key-wins parser alone would accept the otherwise unchanged registration.
      expect(JSON.parse(altered)).toEqual(JSON.parse(text));
      expect(altered).not.toBe(text);
      if (key === 'spec') await f.bind(altered);
      else await writeFile(f[key], altered);
      await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
    }
  );

  it.each(['file', 'spec', 'manifest'] as const)(
    'binds the physical identity of %s even for identical bytes',
    async key => {
      const f = await fixture();
      const page = await readGovernanceArtifact(f.root, args);
      const bytes = await readFile(f[key]);
      // Retain the old object so the filesystem cannot immediately reuse its file ID.
      await rename(f[key], f[key] + '.old');
      await writeFile(f[key], bytes);
      await expect(
        readGovernanceArtifact(f.root, { ...args, offset: page.next_offset, version: page.version })
      ).rejects.toThrow();
      expect((await readGovernanceArtifact(f.root, args)).version).not.toBe(page.version);
    }
  );

  it.each(['file', 'spec', 'manifest'] as const)(
    'rejects byte drift in %s and disallows mixing generations',
    async key => {
      const f = await fixture();
      const page = await readGovernanceArtifact(f.root, args);
      await writeFile(f[key], (await readFile(f[key], 'utf8')) + ' ');
      if (key === 'spec') {
        // PSV is unchanged. The byte precondition must still fail, even for a fresh first page.
        await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
        await f.bind(f.raw + ' ');
      }
      await expect(
        readGovernanceArtifact(f.root, { ...args, offset: page.next_offset, version: page.version })
      ).rejects.toThrow();
      expect((await readGovernanceArtifact(f.root, args)).version).not.toBe(page.version);
    }
  );

  it.each(['file', 'spec', 'manifest'] as const)(
    'refuses a hard-linked %s without modifying either name',
    async key => {
      const f = await fixture();
      const bytes = await readFile(f[key]);
      const alias = path.join(f.root, 'alias');
      await link(f[key], alias);
      await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
      expect((await readFile(f[key])).equals(bytes)).toBe(true);
      expect((await readFile(alias)).equals(bytes)).toBe(true);
    }
  );

  it('refuses a linked ancestor of the formal file', async () => {
    const f = await fixture();
    const parent = path.dirname(f.file);
    const moved = path.join(f.root, 'moved');
    await rename(parent, moved);
    await symlink(moved, parent, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
  });

  it('measures the raw byte limit before paging, even for valid one-line JSON', async () => {
    const f = await fixture();
    const body = original('文');
    const raw = body + ' '.repeat(GOVERNANCE_READ_FILE_LIMIT - Buffer.byteLength(body));
    await writeFile(f.file, raw);
    expect(await readGovernanceArtifact(f.root, args)).toMatchObject({
      total_bytes: GOVERNANCE_READ_FILE_LIMIT,
      eof: false,
    });
    await writeFile(f.file, raw + ' ');
    await expect(readGovernanceArtifact(f.root, args)).rejects.toThrow();
  });
});

// Only the source adapter and StateManager are synthetic. The registered handler,
// latch persistence, source binding and refusal checks are production code.
function caller(directory: string, agent = 'sf-design') {
  const context = { directory, agent, sessionID: 'ses_reader', callID: 'call_read' };
  const deps = requiredVerificationDepsForFixture(
    authoritativeStateFixture({ [wi]: 'candidate_preparing' })
  );
  const verifier = deps.toolInvocationVerifier;
  const source = verifier.readRequiredVerificationSource;
  verifier.readRequiredVerificationSource = async (input: RequiredVerificationSourceRequest) => ({
    ...(await source(input)),
    agent,
  });
  return { context, deps, verifier, handler: getHandler('sf_governance_read')! };
}

describe('formal read handler authority and refusal', () => {
  it.each(['sf-orchestrator', 'sf-requirements', 'sf-design', 'sf-task-planner'])(
    'accepts the verified %s caller on the active WI',
    async agent => {
      const f = await fixture();
      const { context, deps, handler } = caller(f.root, agent);
      expect(await handler(args, context, deps)).toMatchObject({
        success: true,
        artifact,
        sha256: sha(await readFile(f.file)),
      });
      expect(checkHardStop(f.root, wi).blocked).toBe(false);
    }
  );

  it('rejects an untrusted call or an unauthorized actor before exposing the file', async () => {
    const f = await fixture();
    const { context, deps, handler } = caller(f.root);
    const executor = caller(f.root, 'sf-executor');
    for (const response of [
      await handler(args, { ...context, callID: undefined }, deps),
      await handler(args, { ...context, sessionID: undefined }, deps),
      await handler(args, context, { ...deps, toolInvocationVerifier: undefined }),
      await handler(args, { ...context, agent: 'sf-orchestrator' }, deps),
      await handler(args, executor.context, executor.deps),
    ]) {
      expect(response).toMatchObject({ success: false });
      expect(response).not.toHaveProperty('content');
    }
    expect(checkHardStop(f.root, wi).blocked).toBe(false);
  });

  it.each(['closed', 'superseded', 'rejected', 'missing', 'unknown'])(
    'refuses a %s WI even if its files exist',
    async state => {
      const f = await fixture();
      const { context, deps, handler } = caller(f.root);
      const states = state === 'missing' ? { 'WI-0007': 'candidate_preparing' } : { [wi]: state };
      const result = await handler(args, context, {
        ...deps,
        ...authoritativeStateFixture(states),
      });
      expect(result).toMatchObject({ success: false });
      expect(result).not.toHaveProperty('content');
    }
  );

  it('rejects an ambiguous active WI even if the duplicate has the same state', async () => {
    const f = await fixture();
    const { context, deps, handler } = caller(f.root);
    const item = { work_item_id: wi, current_state: 'candidate_preparing' };
    deps.projectManager = {
      getProjectStateManager: async () => ({
        listWorkItems: () => [item, { ...item }],
      }),
    };
    const result = await handler(args, context, deps);
    expect(result).toMatchObject({ success: false });
    expect(result).not.toHaveProperty('content');
  });

  it.each(['closed', 'candidate_prepared'])(
    'rechecks a transition to %s before disclosing the page',
    async state => {
      const f = await fixture();
      const { context, deps, handler } = caller(f.root);
      let calls = 0;
      const manager = {
        rebuildState: vi.fn(async () => undefined),
        listWorkItems: () => [
          { work_item_id: wi, current_state: ++calls === 1 ? 'candidate_preparing' : state },
        ],
      };
      deps.projectManager = { getProjectStateManager: async () => manager };
      const result = await handler(args, context, deps);
      expect(calls).toBeGreaterThanOrEqual(2);
      expect(result).toMatchObject({ success: false });
      expect(result).not.toHaveProperty('content');
    }
  );

  it.each([true, false])(
    'latches before cancellation and preserves the stop (acknowledged=%s)',
    async acknowledged => {
      const f = await fixture();
      const { context, deps, handler, verifier } = caller(f.root);
      const before = await readFile(f.draft);
      await rename(f.file, f.file + '.missing');
      let latchedBeforeCancel = false;
      verifier.stopGovernanceInvocation = async () => {
        latchedBeforeCancel = checkHardStop(f.root, wi).blocked;
        if (!acknowledged) throw new Error('SYNTHETIC_CANCEL_FAILURE');
        return { stoppedSessionIds: [context.sessionID], acknowledgedAt: new Date().toISOString() };
      };
      const result = await handler(args, context, deps);
      expect(result).toMatchObject({
        success: false,
        hard_stop: true,
        retry_allowed: false,
        cancellation: { acknowledged },
      });
      expect(result).not.toHaveProperty('content');
      expect(latchedBeforeCancel).toBe(true);
      expect(checkHardStop(f.root, wi).record).toMatchObject({
        policy_code: 'GOVERNANCE_ORIGINAL_READ_UNAVAILABLE',
        blocked_target: artifact,
        triggering_agent: context.agent,
      });
      expect(guardHardStop(f.root, wi, 'sf_governance_read').allowed).toBe(false);
      expect(
        await checkNativeTool(
          deps,
          f.root,
          'read',
          { filePath: f.file },
          {
            sessionID: context.sessionID,
            callID: 'call_fallback',
          }
        )
      ).toMatchObject({ allowed: false });
      expect((await readFile(f.draft)).equals(before)).toBe(true);
    }
  );
});
