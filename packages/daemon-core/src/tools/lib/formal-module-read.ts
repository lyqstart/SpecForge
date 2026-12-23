import path from 'node:path';
import {
  canonicalProjectSpecModuleEntry,
  type CandidateManifest,
  MODULE_CODE_PATTERN,
  ModuleContractFileSchema,
  normalizeModuleCodeReference,
  resolveSpecModuleIdentity,
  SpecManifestSchema,
} from '@specforge/types';
import { projectSpecManifest, SPEC_DIR_NAME } from '@specforge/types/directory-layout';
import {
  canonicalVerificationJson,
  readVerificationFileSnapshot,
  verificationId,
} from '../../verification/owner-store';

type Snapshot = Awaited<ReturnType<typeof readVerificationFileSnapshot>>;

export function isFormalSource(artifact: string): boolean {
  return artifact.startsWith(SPEC_DIR_NAME + '/');
}

// Parse for validation only. Returned chunks always come from the original Buffer.
export function parseFormalSourceJson(bytes: Buffer): unknown {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const value: unknown = JSON.parse(text);
  // JSON.parse keeps only the last occurrence. Compare decoded keys per object,
  // including escaped spellings, before using any registration or owner field.
  const objects: Set<string>[] = [];
  for (const match of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"\s*:?|[{}]/g)) {
    const token = match[0];
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1)) as string;
      const keys = objects[objects.length - 1];
      if (keys.has(key)) throw new Error('GOVERNANCE_READ_DUPLICATE_JSON_KEY');
      keys.add(key);
    }
  }
  return value;
}

// Aliases count as collisions, never as authority to open a file.
function comparisonKey(value: string): string {
  const normalized = path.posix.normalize(value.trim().replaceAll('\\', '/')).toLowerCase();
  const prefix = SPEC_DIR_NAME + '/';
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

function registeredModule(artifact: string, manifest: CandidateManifest) {
  const code = artifact.split('/')[3];
  if (!code || !MODULE_CODE_PATTERN.test(code))
    throw new Error('GOVERNANCE_READ_UNREGISTERED_ARTIFACT');
  const expected = canonicalProjectSpecModuleEntry(code, { include_governance: true });
  if (!('contracts' in expected) || artifact !== expected.contracts)
    throw new Error('GOVERNANCE_READ_UNREGISTERED_ARTIFACT');
  const source = `candidates/project/modules/${code}/contracts.candidate.json`;
  const matches = manifest.entries.filter(
    entry =>
      comparisonKey(entry.target_path) === comparisonKey(artifact) ||
      comparisonKey(entry.candidate_path) === comparisonKey(source) ||
      (entry.type === 'module_contract' && normalizeModuleCodeReference(entry.module_id) === code)
  );
  const [entry] = matches;
  if (
    matches.length !== 1 ||
    entry.type !== 'module_contract' ||
    entry.operation !== 'replace' ||
    entry.module_id !== code ||
    entry.candidate_path !== source ||
    entry.target_path !== artifact
  )
    throw new Error('GOVERNANCE_READ_UNREGISTERED_ARTIFACT');
  return { code, expected, baseHash: entry.target_base_hash };
}

export function snapshotBinding(snapshot: Snapshot) {
  return { identity: snapshot.identity, sha256: verificationId(snapshot.bytes) };
}

export async function assertUnchanged(file: string, before: Snapshot, limit: number) {
  const after = await readVerificationFileSnapshot(file, limit);
  if (
    canonicalVerificationJson(snapshotBinding(before)) !==
    canonicalVerificationJson(snapshotBinding(after))
  )
    throw new Error('GOVERNANCE_READ_SOURCE_CHANGED');
}

export async function readFormalModuleContract(
  root: string,
  artifact: string,
  manifest: CandidateManifest,
  limit: number
) {
  const { code, expected, baseHash } = registeredModule(artifact, manifest);
  const specFile = projectSpecManifest(root);
  const spec = await readVerificationFileSnapshot(specFile, limit);
  const raw = parseFormalSourceJson(spec.bytes);
  const parsed = SpecManifestSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.project_spec_version !== manifest.base_spec_version ||
    manifest.project_spec_precondition_sha256 !== 'sha256:' + verificationId(spec.bytes)
  )
    throw new Error('GOVERNANCE_READ_SPEC_PRECONDITION_FAILED');

  // Check identity aliases on the raw entries before schema projection drops them.
  const original = (raw as { modules: unknown[] }).modules;
  const modules = parsed.data.modules.filter((mod, index) => {
    const identity = resolveSpecModuleIdentity(original[index]);
    if (!identity.valid || identity.moduleCode !== mod.module_code)
      throw new Error('GOVERNANCE_READ_MODULE_AMBIGUOUS');
    return (
      mod.module_code === code ||
      comparisonKey(mod.path) === comparisonKey(expected.path) ||
      comparisonKey(mod.module_file) === comparisonKey(expected.module_file) ||
      (mod.contracts !== undefined && comparisonKey(mod.contracts) === comparisonKey(artifact))
    );
  });
  const [module] = modules;
  if (
    modules.length !== 1 ||
    module.module_code !== code ||
    module.path !== expected.path ||
    module.module_file !== expected.module_file ||
    module.contracts !== expected.contracts
  )
    throw new Error('GOVERNANCE_READ_FORMAL_REGISTRATION_INVALID');

  const file = path.join(root, expected.contracts);
  const snapshot = await readVerificationFileSnapshot(file, limit);
  const contract = ModuleContractFileSchema.safeParse(parseFormalSourceJson(snapshot.bytes));
  if (
    !contract.success ||
    contract.data.owner_module !== code ||
    Object.values(contract.data.contracts).some(entries =>
      entries.some(entry => entry.owner_module !== code)
    )
  )
    throw new Error('GOVERNANCE_READ_CONTRACT_OWNER_INVALID');
  if (baseHash !== undefined && baseHash !== 'sha256:' + verificationId(snapshot.bytes))
    throw new Error('GOVERNANCE_READ_SOURCE_CHANGED');
  return {
    snapshot,
    specBinding: snapshotBinding(spec),
    async recheck() {
      await assertUnchanged(file, snapshot, limit);
      await assertUnchanged(specFile, spec, limit);
    },
  };
}
