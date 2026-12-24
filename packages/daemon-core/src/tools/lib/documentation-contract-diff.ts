import { isDeepStrictEqual } from 'node:util';
import { isValidModuleCode, ModuleContractFileSchema } from '@specforge/types';

type Raw = Record<string, unknown>;
const groups = ['shared_enums', 'invariants', 'public_interfaces', 'extension_points'] as const;

function reject(field: string): never {
  // Diagnostics identify the location, never either contract's contents.
  throw new Error(`D32_DOCUMENTATION_CONTRACT_INVALID: ${field}`);
}

function object(value: unknown, field: string): Raw {
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject(field);
  return value as Raw;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || /[\p{Cc}\p{Cf}]/u.test(value)) reject(field);
  return value;
}

function explanation(value: unknown, field: string): string {
  const prose = text(value, field);
  if (/^\s*(?:[[{]|```|~~~|<\?xml)/iu.test(prose)) reject(field);
  return prose;
}

// The schema validates known fields. Its output is deliberately never used for comparison:
// e.g. public_interfaces[].operations is not part of the schema projection.
function registry(file: unknown, owner: string): Raw {
  const check = ModuleContractFileSchema.safeParse(file);
  if (!check.success) reject(check.error.issues[0]?.path.join('.') || 'contracts.schema');
  const raw = object(file, 'file');
  if (raw.owner_module !== owner) reject('owner_module');
  return object(raw.contracts, 'contracts');
}

function changes(a: Raw, b: Raw, allowed: readonly string[], path: string): string[] {
  const changed: string[] = [];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) reject(`${path}.keys`);
    if (isDeepStrictEqual(a[key], b[key])) continue;
    if (!allowed.includes(key)) reject(`${path}.immutable_field`);
    changed.push(key);
  }
  return changed;
}

function responsibilityNote(before: string, after: string): boolean {
  // Only a trailing attribution note can be replaced. Never split a rule at a comma,
  // or at a parenthesis embedded in its normative predicate.
  const note = /^(.+?)(?:（([^（）]+)）|\(([^()]+)\))[。.!！]?$/u.exec(before);
  const attribution =
    /负责|职责|责任|编排|归属|\b(?:owner|owned by|responsible|orchestrated by)\b/iu;
  const annotation = note?.[2] ?? note?.[3] ?? '';
  const onlyAttribution =
    attribution.test(annotation) &&
    !/必须|不得|禁止|仅当|除非|例外|\b(?:must|shall|unless|except)\b/iu.test(annotation);
  const main = note && onlyAttribution ? note[1] : before;
  if (!after.startsWith(main)) return false;
  const suffix = after.slice(main.length);
  return (
    /^(?:[，,。.;；（(：:]|\s)/u.test(suffix) &&
    attribution.test(suffix) &&
    !/例外|除外|除非|无需|不再|可跳过|可绕过|\b(?:unless|except|optional|bypass)\b/iu.test(suffix)
  );
}

type Interval = { prefix: string; width: number; start: number; end: number };

function scenarioRanges(list: string, path: string): Interval[] {
  const result: Interval[] = [];
  for (const item of list.split('/')) {
    const range = /^([A-Z][A-Z_-]*)(\d+)(?:~([A-Z][A-Z_-]*)(\d+))?$/.exec(item);
    if (!range) reject(path);
    const [, prefix, first, otherPrefix, last = first] = range;
    const start = Number(first);
    const end = Number(last);
    if (
      (otherPrefix && otherPrefix !== prefix) ||
      first.length !== last.length ||
      !Number.isSafeInteger(end) ||
      start > end ||
      (result.length && (prefix !== result[0].prefix || first.length !== result[0].width))
    ) {
      reject(path);
    }
    result.push({ prefix, width: first.length, start, end });
  }
  result.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const item of result) {
    const prev = merged.at(-1);
    if (prev && item.start <= prev.end) reject(path);
    if (prev && item.start === prev.end + 1) prev.end = item.end;
    else merged.push(item);
  }
  return merged;
}

function scenarioOutput(value: unknown, path: string) {
  const output = text(value, path);
  // A result summary must begin with its complete scenario set and a human evidence
  // channel. A type, schema, generic return value or incidental scenario mention is not one.
  const head =
    /^(\S+)\s+((?:集成|单元|端到端|自动化|测试|验证|E2E)(?:测试|套件|逐项|\s)*(?:结果|输出|报告)|(?:integration|unit|test|E2E)\s+(?:results?|output|report)|E-[A-Z][A-Z0-9-]*)(?=$|[（(，,：:；;])/iu.exec(
      output
    );
  if (
    !head ||
    /[{}[\]<>=`]|(?:返回|响应|输出)(?:值|类型|结构|格式|字段)|\b(?:returns?|type|schema|json|xml|void|bool(?:ean)?|string|number|object|array|int\d*|float|double)\b/iu.test(
      output
    )
  ) {
    reject(path);
  }
  const ranges = scenarioRanges(head[1], path);
  const tail = output.slice(head[0].length);
  // If an aggregate is broken down by channel, the breakdown must cover exactly
  // that aggregate. References in commentary cannot fill a missing case.
  if (/^[：:]/u.test(tail)) {
    const parts = tail
      .slice(1)
      .split(/[；;]/u)
      .map(part => {
        const split = /^(\S+)\s+[^；;]*?\bE-[A-Z][A-Z0-9-]*\b/u.exec(part.trim());
        if (!split) reject(path);
        return split[1];
      });
    if (!isDeepStrictEqual(scenarioRanges(parts.join('/'), path), ranges)) reject(path);
  }
  return { ranges, label: head[2] };
}

function compareOperations(a: Raw, b: Raw, path: string): void {
  const oldOps = a.operations;
  const newOps = b.operations;
  if (!Array.isArray(oldOps) || !Array.isArray(newOps) || oldOps.length !== newOps.length)
    reject(path);
  const signatures = new Set<string>();
  for (let i = 0; i < oldOps.length; i++) {
    const op = `${path}[${i}]`;
    const oldOp = object(oldOps[i], op);
    const newOp = object(newOps[i], op);
    const signature = text(oldOp.signature, `${op}.signature`).normalize('NFKC').trim();
    if (!signature || signatures.has(signature)) reject(`${op}.signature`);
    signatures.add(signature);
    if (!changes(oldOp, newOp, ['response'], op).length) continue;
    if (a.kind !== 'INTERNAL_SPI' || b.kind !== a.kind) reject(`${path}.kind`);
    const field = `${op}.response`;
    const original = scenarioOutput(oldOp.response, field);
    const next = scenarioOutput(newOp.response, field);
    if (/^E-/i.test(original.label) && original.label !== next.label) reject(field);
    for (const prior of original.ranges) {
      const covered = next.ranges.some(
        item =>
          item.prefix === prior.prefix &&
          item.width === prior.width &&
          item.start <= prior.start &&
          item.end >= prior.end
      );
      if (!covered) reject(field);
    }
  }
}

/**
 * SPS §6.5 structural eligibility only. The owners still have to establish semantic
 * equivalence, and the Gate must bind both originals and every actual consumer.
 */
export function documentationContractChanges(
  before: unknown,
  after: unknown,
  moduleCode: string
): string[] {
  if (typeof moduleCode !== 'string' || !isValidModuleCode(moduleCode)) reject('owner_module');
  const oldRegistry = registry(before, moduleCode);
  const newRegistry = registry(after, moduleCode);
  changes(object(before, 'file'), object(after, 'file'), ['contracts'], 'file');
  changes(oldRegistry, newRegistry, groups, 'contracts');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const group of groups) {
    const previous = oldRegistry[group] as Raw[];
    const next = newRegistry[group] as Raw[];
    if (previous.length !== next.length) reject(`contracts.${group}.length`);
    for (let i = 0; i < previous.length; i++) {
      const a = previous[i];
      const b = next[i];
      const path = `contracts.${group}[${i}]`;
      const id = text(a.id, `${path}.id`);
      const key = id.normalize('NFKC').toLowerCase();
      if (id !== id.trim() || id !== b.id || seen.has(key)) reject(`${path}.id`);
      seen.add(key);
      if (a.owner_module !== moduleCode || b.owner_module !== moduleCode)
        reject(`${path}.owner_module`);
      const allowed = ['enforcement'];
      if (group === 'invariants') allowed.push('rule', 'rationale');
      else allowed.push('description');
      if (group === 'public_interfaces') allowed.push('operations');
      const fields = changes(a, b, allowed, path);
      if (
        group === 'public_interfaces' &&
        (fields.includes('operations') ||
          (a.kind === 'INTERNAL_SPI' && Array.isArray(a.operations)))
      ) {
        compareOperations(a, b, `${path}.operations`);
      }
      for (const field of fields) {
        if (field === 'operations') continue;
        const location = `${path}.${field}`;
        const oldValue = explanation(a[field], location);
        const newValue = explanation(b[field], location);
        if (field === 'rule' && !responsibilityNote(oldValue, newValue)) reject(location);
      }
      if (fields.length) result.push(id);
    }
  }
  return result.sort();
}
