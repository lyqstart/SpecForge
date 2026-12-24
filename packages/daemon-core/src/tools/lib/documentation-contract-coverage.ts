import { isValidModuleCode } from '@specforge/types';
import { SPEC_DIR_NAME } from '@specforge/types/directory-layout';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readVerificationFile } from '../../verification/owner-store';
import { documentationContractChanges } from './documentation-contract-diff';
import {
  declaredDesignBodies,
  inspectModuleImplementationKind,
  isDocumentationFilePath,
} from './documentation-module-policy';
import { parseFormalSourceJson } from './formal-module-read';
import type { ProjectGovernanceContractConsumerSnapshot as Snapshot } from './project-governance-v2.js';
import { validateTaskArtifactContract } from './sf_markdown_verification_parser.js';

type Input = {
  projectRoot: string;
  workItemDir: string;
  current: Snapshot;
  prospective: Snapshot;
  recoveryVerified: boolean;
};
type Entry = {
  type: string;
  module_id?: string;
  operation: string;
  candidate_path: string;
  target_path: string;
};
type Pair = { owner: string; design: string; contract: string };
const moduleNames = {
  module_contract: 'contracts.json',
  module_definition: 'module.json',
  requirements: 'requirements.md',
  design: 'design.md',
  module_trace: 'trace.md',
};
const project = SPEC_DIR_NAME + '/project/';
const delta = 'candidates/trace_delta.md';

function requireProof(value: unknown, reason: string): asserts value {
  if (!value) throw new Error('D32_DOC_' + reason);
}

function sameSet(a: string[], b: string[]) {
  return new Set(a).size === a.length && isDeepStrictEqual([...a].sort(), [...b].sort());
}

function registration(
  entries: Entry[],
  type: string,
  candidate: string,
  target: string,
  code?: string
) {
  const key = (s: string) => path.posix.normalize(s.trim().replaceAll('\\', '/')).toLowerCase();
  const matched = entries.filter(
    e =>
      key(e.candidate_path) === key(candidate) ||
      key(e.target_path) === key(target) ||
      (e.type === type && e.module_id === code)
  );
  const [entry] = matched;
  requireProof(
    matched.length === 1 &&
      entry.type === type &&
      entry.operation === 'replace' &&
      entry.module_id === code &&
      entry.target_path === target &&
      entry.candidate_path === candidate,
    'REGISTRATION_' + type
  );
  return entry;
}

function moduleEntry(entries: Entry[], type: keyof typeof moduleNames, code: string) {
  requireProof(typeof code === 'string' && isValidModuleCode(code), 'MODULE_ID');
  const name = moduleNames[type];
  return registration(
    entries,
    type,
    'candidates/project/modules/' + code + '/' + name.replace('.', '.candidate.'),
    project + 'modules/' + code + '/' + name,
    code
  );
}

// Exclude non-authoritative examples, comments and the machine relation table.
function visible(text: string) {
  let fence = '';
  return text
    .replace(
      /<!--\s*SPECFORGE_GOVERNANCE_DELTA_START\s*-->[\s\S]*?(?:<!--\s*SPECFORGE_GOVERNANCE_DELTA_END\s*-->|$)/g,
      ''
    )
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .split(/\r?\n/)
    .filter(line => {
      const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker)
          fence = '';
        return false;
      }
      return !fence && !/^(?: {4}|\t| {0,3}>)/.test(line);
    });
}

function obligations(text: string) {
  const rows = visible(text).filter(line => line.includes('D32-DOC'));
  requireProof(rows.length === (text.match(/D32-DOC/g) ?? []).length, 'HIDDEN_OBLIGATION');
  return rows.map(line => {
    const cells = line.split('|').map(s => s.trim());
    const [tag, contract, design, task, req, duty, method] = cells;
    requireProof(
      line.startsWith('D32-DOC |') &&
        tag === 'D32-DOC' &&
        cells.length === 7 &&
        cells.every(Boolean),
      'OBLIGATION_FORMAT'
    );
    const channels = method.match(/\bE-[A-Z][A-Z0-9-]*\b/g) ?? [];
    requireProof(
      channels.length > 0 && channels.every(s => /^E-(IT|API|UI|DOC|EXT|LIC|UNIT|MANUAL)$/.test(s)),
      'EVIDENCE_CHANNEL'
    );
    for (const value of [duty, method.replace(/\bE-[A-Z][A-Z0-9-]*\b/g, '')]) {
      requireProof(
        !/TODO|TBD|待定|待补|占位|未指定|[<>]|\bN\/A\b/i.test(value) &&
          (value.match(/[\p{L}\p{N}]/gu) ?? []).length >= 6,
        'OBLIGATION_CONTENT'
      );
    }
    return { contract, design, task, req, duty, method, channels };
  });
}

function criteria(text: string, req: string) {
  const sections = visible(text)
    .join('\n')
    .split(/^#{1,6} +/m)
    .slice(1)
    .filter(section => section.split(/\s/)[0] === req);
  requireProof(sections.length === 1, 'REQUIREMENT_DEFINITION');
  const lines = visible(text);
  const start = lines.findIndex(line => line.match(/^#{1,6} +(\S+)/)?.[1] === req);
  const level = lines[start].indexOf(' ');
  const ac: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const heading = /^(#{1,6})\s+/.exec(line);
    if (heading && heading[1].length <= level) break;
    if (/^-\s+AC-/.test(line)) {
      requireProof(
        line.startsWith('- AC-' + req.slice(4) + '-') && /^- AC-\w+-\d{3}-\d+\s+\S/.test(line),
        'AC_ID'
      );
      ac.push(line.trim());
    }
  }
  requireProof(
    ac.length && new Set(ac.map(line => line.split(' ')[1])).size === ac.length,
    'AC_DEFINITION'
  );
  return ac;
}

function traceRow(text: string, req: string, dd: string, channels: string[], ac: string[]) {
  const rows = visible(text)
    .filter(line => line.startsWith('|') && line.trimEnd().endsWith('|'))
    .map(line =>
      line
        .trimEnd()
        .slice(1, -1)
        .split('|')
        .map(s => s.trim())
    )
    .filter(cells => cells[0] === req);
  requireProof(rows.length === 1 && rows[0].length >= 5, 'TRACE_ROW');
  const [, acs, decisions] = rows[0];
  const ids = ac.map(s => s.split(' ')[1]);
  const range = ids[0] + '~' + ids.at(-1)?.split('-').at(-1);
  requireProof(
    (acs === range && ids.every((id, i) => id === 'AC-' + req.slice(4) + '-' + (i + 1))) ||
      sameSet(ids, acs.split(/[\s,、/]+/)),
    'TRACE_AC'
  );
  const tokens = decisions.split(/[\s,、/]+/);
  requireProof(
    tokens.includes(dd) || (tokens[0].startsWith(dd.slice(0, -3)) && tokens.includes(dd.slice(-3))),
    'TRACE_DESIGN'
  );
  const evidence: string[] = rows[0].at(-1)?.match(/\bE-[A-Z][A-Z0-9-]*\b/g) ?? [];
  requireProof(
    channels.every(c => evidence.includes(c)),
    'TRACE_EVIDENCE'
  );
}

function consumers(snapshot: Snapshot, contract: string, code: string): Pair[] {
  const definitions = snapshot.contracts.filter(c => c.id === contract);
  requireProof(
    definitions.length === 1 &&
      definitions[0].module_internal &&
      definitions[0].owner_module === code,
    'CONTRACT_OWNER'
  );
  const pairs = snapshot.consumers
    .filter(c => c.contract_id === contract)
    .map(c => {
      requireProof(
        c.edge.relation === 'constrained_by' &&
          c.edge.to === contract &&
          c.edge.from === c.design_id &&
          c.design_id.startsWith('DD-' + c.module_code + '-') &&
          /^DD-[A-Z][A-Z0-9]{1,11}-\d{3}$/.test(c.design_id),
        'CONSUMER_EDGE'
      );
      return { owner: c.module_code, design: c.design_id, contract };
    });
  requireProof(
    pairs.length && new Set(pairs.map(c => c.design)).size === pairs.length,
    'CONSUMERS'
  );
  return pairs.sort((a, b) => a.design.localeCompare(b.design));
}

async function exists(file: string) {
  try {
    await fs.lstat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export async function checkDocumentationContractCoverage(input: Input) {
  const { projectRoot, workItemDir, current, prospective } = input;
  const files = new Map<string, Buffer>();
  const result = (applicable: boolean, passed: boolean, details: string) => ({
    applicable,
    passed,
    details,
    inputFiles: [...files.keys()],
  });
  const skip = () => result(false, true, 'No documentation correction claimed');
  const work = (name: string) => path.join(workItemDir, name);
  const formal = (name: string) => path.join(projectRoot, name);
  async function bytes(file: string) {
    const saved = files.get(file);
    if (saved) return saved;
    const b = await readVerificationFile(file);
    files.set(file, b);
    return b;
  }
  const read = async (file: string) =>
    new TextDecoder('utf-8', { fatal: true }).decode(await bytes(file));
  const json = async (file: string) =>
    parseFormalSourceJson(await bytes(file)) as Record<string, unknown>;
  try {
    const total = (await exists(work(delta))) ? await read(work(delta)) : '';
    const claimed = total.includes('D32-DOC');
    const record = work('preimplementation_spec_recovery.json');
    if (!claimed && !input.recoveryVerified && !(await exists(record))) return skip();
    const manifest = await json(work('candidate_manifest.json'));
    const entries = manifest.entries as Entry[];
    const targets = entries.filter(
      e => e.type === 'module_contract' || /\/contracts\.json$/i.test(e.target_path)
    );
    if (!claimed && !targets.length) return skip();
    const recovery = await json(record);
    if (!claimed && recovery.status !== 'applied' && !input.recoveryVerified) return skip();
    const wi = path.basename(workItemDir);
    const trigger = await json(work('trigger_result.json'));
    const scope = trigger.impact_scope as {
      affected_modules: string[];
      planned_code_paths: string[];
    };
    const planned = scope?.planned_code_paths;
    // A mutable declaration cannot opt a frozen document task out of checking.
    // Keep non-document work in the ordinary contract path.
    const tasks = validateTaskArtifactContract(await read(work('candidates/tasks.md')), {
      requireAllowedWriteFiles: true,
    });
    if (
      !claimed &&
      tasks.valid &&
      tasks.tasks.some(t => t.allowed_write_files.some(p => !isDocumentationFilePath(p)))
    )
      return skip();
    const pairs: Pair[] = [];
    for (const target of targets) {
      const code = target.module_id ?? '';
      const entry = moduleEntry(entries, 'module_contract', code);
      const before = await json(formal(entry.target_path));
      const after = await json(work(entry.candidate_path));
      if (isDeepStrictEqual(before, after)) continue;
      for (const id of documentationContractChanges(before, after, code)) {
        const previous = consumers(current, id, code);
        requireProof(
          isDeepStrictEqual(previous, consumers(prospective, id, code)),
          'CONSUMER_DRIFT'
        );
        pairs.push(...previous);
      }
    }
    if (!claimed && !pairs.length) return skip();
    requireProof(
      input.recoveryVerified && recovery.status === 'applied' && recovery.work_item_id === wi,
      'RECOVERY_PROOF'
    );
    requireProof(
      pairs.length &&
        [current, prospective].every(
          s =>
            s.active &&
            !s.already_merged &&
            !s.trace_issues.length &&
            !s.trace_delta_operations.length
        ),
      'TRACE_PROJECTION'
    );
    registration(entries, 'trace_delta', delta, project + 'trace_matrix.md');
    const spec = await json(formal(project + 'spec_manifest.json'));
    const modules = spec.modules as Array<Record<string, unknown>>;
    requireProof(
      spec.project_spec_version === manifest.base_spec_version &&
        spec.last_merged_work_item === wi &&
        Array.isArray(modules),
      'FORMAL_VERSION'
    );
    for (const target of targets) {
      const owners = modules.filter(
        m => m.module_code === target.module_id || m.contracts === target.target_path
      );
      requireProof(
        owners.length === 1 &&
          owners[0].module_code === target.module_id &&
          owners[0].contracts === target.target_path,
        'FORMAL_REGISTRATION'
      );
    }
    const workItem = await json(work('work_item.json'));
    requireProof(
      [workItem, manifest, trigger].every(
        v =>
          v.work_item_id === wi &&
          v.workflow_type === workItem.workflow_type &&
          v.workflow_path === workItem.workflow_path
      ),
      'IDENTITY'
    );
    requireProof(
      workItem.code_change_allowed === false &&
        Array.isArray(workItem.allowed_write_files) &&
        !workItem.allowed_write_files.length,
      'WRITE_AUTHORITY'
    );
    const paths: string[] = [];
    requireProof(
      Array.isArray(scope.affected_modules) && scope.affected_modules.length > 0,
      'DOC_MODULES'
    );
    for (const code of scope.affected_modules) {
      const entry = moduleEntry(entries, 'module_definition', code);
      const module = await json(work(entry.candidate_path));
      const policy = inspectModuleImplementationKind(module);
      requireProof(
        module.module_code === code &&
          policy.kind === 'documentation_context' &&
          !policy.errors.length,
        'DOC_CONTEXT'
      );
      const declared = module.code_paths as string[];
      requireProof(
        sameSet(declared, current.module_code_paths[code]) &&
          sameSet(declared, prospective.module_code_paths[code]),
        'MODULE_PATHS'
      );
      paths.push(...declared);
    }
    const taskIds = new Set(tasks.tasks.map(t => t.task_id));
    requireProof(
      tasks.valid &&
        taskIds.size > 0 &&
        taskIds.size === tasks.tasks.length &&
        tasks.tasks.every(
          t =>
            t.task_id.startsWith('TASK-' + wi + '-') &&
            t.allowed_write_files.length &&
            t.allowed_write_files.every(isDocumentationFilePath)
        ) &&
        sameSet(paths, planned) &&
        sameSet(paths, [...new Set(tasks.tasks.flatMap(t => t.allowed_write_files))]),
      'FROZEN_TASKS'
    );
    const rows = obligations(total);
    requireProof(
      rows.length === pairs.length &&
        new Set(rows.map(r => r.duty + '|' + r.method)).size === rows.length,
      'OBLIGATION_COUNT'
    );
    for (const { owner, contract, design } of pairs) {
      const matches = rows.filter(r => r.contract === contract && r.design === design);
      requireProof(matches.length === 1, 'CONSUMER_OBLIGATION');
      const [{ task, req, channels }] = matches;
      requireProof(
        taskIds.has(task) &&
          req.startsWith('REQ-' + owner + '-') &&
          /^REQ-[A-Z][A-Z0-9]{1,11}-\d{3}$/.test(req),
        'TASK_REQUIREMENT'
      );
      const dd = moduleEntry(entries, 'design', owner);
      const bodies = declaredDesignBodies(
        visible(await read(work(dd.candidate_path))).join('\n')
      ).get(design);
      requireProof(
        bodies?.length === 1 && bodies[0].match(/\bREQ-[A-Z0-9]+-\d{3}\b/g)?.includes(req),
        'DESIGN_REFERENCE'
      );
      const requirements = moduleEntry(entries, 'requirements', owner);
      const ac = criteria(await read(formal(requirements.target_path)), req);
      requireProof(
        isDeepStrictEqual(ac, criteria(await read(work(requirements.candidate_path)), req)),
        'AC_DRIFT'
      );
      const trace = moduleEntry(entries, 'module_trace', owner);
      traceRow(await read(work(trace.candidate_path)), req, design, channels, ac);
      traceRow(total, req, design, channels, ac);
    }
    for (const [file, b] of files)
      requireProof(b.equals(await readVerificationFile(file)), 'INPUT_DRIFT');
    return result(
      true,
      true,
      'Verified ' +
        pairs.length +
        ' consumer obligations. Implementation and verification remain pending.'
    );
  } catch (error) {
    const detail =
      error instanceof Error && error.message.startsWith('D32_')
        ? error.message
        : 'D32_DOC_INPUT_INVALID';
    return result(true, false, detail);
  }
}
