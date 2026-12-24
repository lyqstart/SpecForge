import { describe, expect, test } from 'vitest';
import { ModuleContractFileSchema } from '@specforge/types';
import { documentationContractChanges } from './documentation-contract-diff.js';

function fixture() {
  const common = { owner_module: 'DEMO', source_refs: ['DD-DEMO-001'], enforcement: '核验回执' };
  return {
    schema_version: '1.0',
    owner_module: 'DEMO',
    metadata: { version: 1 },
    contracts: {
      shared_enums: [{ ...common, id: 'Mode', values: ['a', 'b'] }],
      invariants: [
        {
          ...common,
          id: 'Validate',
          scope: 'module',
          rule: '若输入无效，必须拒绝（由登记方负责）。',
        },
        { ...common, id: 'Audit', scope: 'module', rule: '无回执不能计为完成。' },
      ],
      public_interfaces: [
        {
          ...common,
          id: 'RunChecks',
          kind: 'INTERNAL_SPI',
          name: '核验',
          description: '逐项测试',
          operations: [
            {
              signature: 'run checks',
              request: '-',
              response: 'TC02/TC04~TC06 集成结果',
              errors: ['失败记为未通过'],
              permissions: { role: 'reviewer' },
            },
            {
              signature: 'run interactions',
              request: '-',
              response: 'TC01/TC03/TC05 E2E 结果（TC05 需要授权）',
              errors: ['阻塞记为未执行'],
              permissions: { role: 'reviewer' },
            },
          ],
        },
        {
          ...common,
          id: 'Export',
          kind: 'RPC',
          name: '归档',
          description: '回执归档',
          operations: [],
        },
        {
          ...common,
          id: 'Report',
          kind: 'INTERNAL_SPI',
          name: '报告',
          description: '报告说明',
          operations: [],
        },
      ],
      extension_points: [{ ...common, id: 'Hook', interface: 'Sink', extend_by: 'plugin' }],
    },
  };
}

type File = ReturnType<typeof fixture>;
const diff = (a: File, b: File) => documentationContractChanges(a, b, 'DEMO');
const api = (f: File) => f.contracts.public_interfaces[0];
const op = (f: File) => api(f).operations[0];
const error = /D32_DOCUMENTATION_CONTRACT_INVALID/;
const summary =
  'TC01~TC06 集成套件逐项输出：TC01~TC03/TC05~TC06 E-IT（含 TC01 回读）；TC04 直连 E-API，保留断言';

describe('D32 full module contract comparison', () => {
  test('does not mutate inputs, report object key order, or manufacture a change', () => {
    const original = fixture();
    const before = JSON.stringify(original);
    const reordered = Object.fromEntries(Object.entries(original).reverse());
    expect(documentationContractChanges(original, reordered, 'DEMO')).toEqual([]);
    expect(JSON.stringify(original)).toBe(before);
    const empty = {
      schema_version: '1.0',
      owner_module: 'DEMO',
      contracts: { shared_enums: [], invariants: [], public_interfaces: [], extension_points: [] },
    };
    expect(documentationContractChanges(empty, empty, 'DEMO')).toEqual([]);
  });

  test('reports each changed id once across responsibility, explanation and output corrections', () => {
    const a = fixture(),
      b = fixture();
    b.contracts.invariants[0].rule = '若输入无效，必须拒绝，禁止继续。由验证方负责检查。';
    b.contracts.invariants[1].enforcement = '逐项核验执行回执与审查结论';
    b.contracts.public_interfaces[1].description = '归档责任由记录方承担';
    b.contracts.public_interfaces[2].description = '区分执行与审查';
    b.contracts.public_interfaces[2].enforcement = '回执与说明分别核验';
    op(b).response = summary;
    api(b).operations[1].response = 'TC01/TC03~TC05 E-UI，含 TC04 前端校验；受限子项另行核验';
    const oldBytes = JSON.stringify(a),
      newBytes = JSON.stringify(b);
    expect(diff(a, b)).toEqual(['Audit', 'Export', 'Report', 'RunChecks', 'Validate']);
    expect(JSON.stringify(a)).toBe(oldBytes);
    expect(JSON.stringify(b)).toBe(newBytes);
  });

  test('detects nested changes even when the shared schema would erase all differences', () => {
    const a = fixture(),
      b = fixture();
    op(b).response = summary;
    expect(ModuleContractFileSchema.parse(a)).toEqual(ModuleContractFileSchema.parse(b));
    expect(diff(a, b)).toEqual(['RunChecks']);
    op(b).permissions.role = 'delegate';
    expect(ModuleContractFileSchema.parse(a)).toEqual(ModuleContractFileSchema.parse(b));
    expect(() => diff(a, b)).toThrow(error);
  });

  const forbidden: Array<[string, (b: File) => void]> = [
    [
      'schema',
      b => {
        b.schema_version = '2.0';
      },
    ],
    [
      'file owner',
      b => {
        b.owner_module = 'OTHER';
      },
    ],
    [
      'entry owner',
      b => {
        api(b).owner_module = 'OTHER';
      },
    ],
    [
      'unknown file metadata',
      b => {
        b.metadata.version++;
      },
    ],
    [
      'unknown registry field',
      b => {
        Object.assign(b.contracts, { hidden: true });
      },
    ],
    [
      'removed entry',
      b => {
        b.contracts.shared_enums.pop();
      },
    ],
    [
      'added entry',
      b => {
        b.contracts.invariants.push({ ...b.contracts.invariants[0], id: 'New' });
      },
    ],
    [
      'entry reorder',
      b => {
        b.contracts.invariants.reverse();
      },
    ],
    [
      'renamed id',
      b => {
        api(b).id = 'Different';
      },
    ],
    [
      'renamed display name',
      b => {
        api(b).name = 'Different';
      },
    ],
    [
      'new optional field',
      b => {
        Object.assign(api(b), { surface: 'v2' });
      },
    ],
    [
      'removed description',
      b => {
        Reflect.deleteProperty(api(b), 'description');
      },
    ],
    [
      'blank enforcement',
      b => {
        api(b).enforcement = ' ';
      },
    ],
    [
      'serialized schema',
      b => {
        api(b).description = '{"schema":"record"}';
      },
    ],
    [
      'non-text description',
      b => {
        Object.assign(api(b), { description: { type: 'record' } });
      },
    ],
    [
      'invariant scope',
      b => {
        b.contracts.invariants[0].scope = 'global';
      },
    ],
    [
      'source DD',
      b => {
        api(b).source_refs = ['DD-DEMO-002'];
      },
    ],
    [
      'enum values',
      b => {
        b.contracts.shared_enums[0].values.reverse();
      },
    ],
    [
      'extension',
      b => {
        b.contracts.extension_points[0].interface = 'NewSink';
      },
    ],
    [
      'interface kind',
      b => {
        api(b).kind = 'PUBLIC';
      },
    ],
    [
      'operation order',
      b => {
        api(b).operations.reverse();
      },
    ],
    [
      'operation removal',
      b => {
        api(b).operations.pop();
      },
    ],
    [
      'signature',
      b => {
        op(b).signature = 'new command';
      },
    ],
    [
      'request',
      b => {
        op(b).request = 'payload';
      },
    ],
    [
      'error',
      b => {
        op(b).errors = [];
      },
    ],
    [
      'nested permissions',
      b => {
        op(b).permissions.role = 'admin';
      },
    ],
    [
      'unknown return structure',
      b => {
        Object.assign(op(b), { returnType: 'integer' });
      },
    ],
    [
      'different return type',
      b => {
        Object.assign(op(b), { response: { value: 1 } });
      },
    ],
  ];
  test.each(forbidden)('rejects %s even alongside valid changes', (_, mutate) => {
    const b = fixture();
    b.contracts.invariants[1].enforcement = '补充审查步骤';
    mutate(b);
    expect(() => diff(fixture(), b)).toThrow(error);
  });

  test('rejects duplicate and ambiguous identities in the originals', () => {
    for (const duplicate of ['Mode', 'mode', ' Mode ', 'Ｍｏｄｅ']) {
      const file = fixture();
      api(file).id = duplicate;
      expect(() => diff(file, file)).toThrow(error);
    }
    const a = fixture();
    api(a).operations[1].signature = op(a).signature;
    expect(() => diff(a, a)).toThrow(/\.signature/);
    const b = structuredClone(a);
    op(b).response = summary;
    expect(() => diff(a, b)).toThrow(error);
  });

  test.each([
    '若输入无效，由核验方负责。',
    '若输入无效，必须接受，由核验方负责。',
    '若输入无效，必须拒绝失效，由核验方负责。',
    '若输入无效，必须拒绝，管理员例外，由核验方负责。',
    '若输入无效，必须拒绝。',
  ])('does not replace or shorten the operative clause (%s)', replacement => {
    const b = fixture();
    b.contracts.invariants[0].rule = replacement;
    expect(() => diff(fixture(), b)).toThrow(/\.rule/);
  });

  test('retains a parenthetical requirement even when it also names a responsible party', () => {
    const a = fixture(),
      b = fixture();
    a.contracts.invariants[0].rule = '输入无效时拒绝（必须留痕，由检查方负责）。';
    b.contracts.invariants[0].rule = '输入无效时拒绝，由记录方负责。';
    expect(() => diff(a, b)).toThrow(/\.rule/);
  });

  test.each([
    'Record[]',
    'TC01~TC06 string',
    'TC01~TC06 集成结果，返回类型为 boolean',
    'TC01/TC02/TC04/TC06 集成结果（TC05 另述）',
    'TC01~TC06 集成套件逐项输出：TC01~TC04 E-IT；TC06 E-API',
    'TC01~TC06/TC04 集成结果',
    'TC06~TC01 集成结果',
    'TC01~XY06 集成结果',
    'OTHER01~OTHER06 集成结果',
    'TC1~TC6 集成结果',
  ])('rejects non-evidence, ambiguous or incomplete output (%s)', response => {
    const b = fixture();
    op(b).response = response;
    expect(() => diff(fixture(), b)).toThrow(/\.response/);
  });

  test('never turns a public operation or a machine-valued SPI into an evidence description', () => {
    const a = fixture(),
      b = fixture();
    op(b).response = summary;
    api(a).kind = api(b).kind = 'PUBLIC';
    expect(() => diff(a, b)).toThrow(error);
    api(a).kind = api(b).kind = 'INTERNAL_SPI';
    op(a).response = 'ResultRecord';
    expect(() => diff(a, b)).toThrow(error);
  });

  test('rejects bad input and never embeds original data in diagnostics', () => {
    for (const file of [undefined, null, [], { contracts: {} }]) {
      expect(() => documentationContractChanges(file, fixture(), 'DEMO')).toThrow(error);
    }
    const b = fixture();
    op(b).response = 'private-response-data';
    expect(() => diff(fixture(), b)).toThrow(/operations\[0\]\.response$/);
    expect(() => diff(fixture(), b)).not.toThrow(/private-response-data|TC02/);
  });
});
