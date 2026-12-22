import type { Task } from './task-generator.js';

export const modules = {
  'src/sample/shipping.ts': 'calculateShipping',
  'src/sample/discount.ts': 'calculateDiscount',
  'src/sample/order.ts': 'processOrder',
} as const;

export function sample(task: Task) {
  const file = task.sourceFile?.replaceAll('\\', '/').replace(/^\.\//, '');
  if (
    !file ||
    !Object.hasOwn(modules, file) ||
    !task.taskId ||
    !task.mutationId?.toString() ||
    typeof task.originalCode !== 'string' ||
    typeof task.replacementCode !== 'string'
  )
    throw new Error(
      'Invalid mutation task. Expected taskId, mutationId, sourceFile and original/replacement code.',
    );
  return { file, fn: modules[file as keyof typeof modules] };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function exact(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}
function number(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function numericLiteral(value: unknown): string {
  if (number(value)) return String(value);
  if (value === 'NaN' || value === 'Infinity' || value === '-Infinity') return value;
  throw new Error('Expected a number or a supported non-finite token');
}

// No provider text is evaluated. Imports, symbols, arguments and assertions are
// selected by this renderer. A candidate may exercise runtime input validation.
// MW structured input normalization. Never evaluate model text.
function parseCases(text: string, fn: string): unknown {
  // Skip complete JSON strings, including escaped quotes.
  const fixed = text.replace(/"(?:[^"\\]|\\.)*"|([[:,]\s*)(-?Infinity|NaN)(?=\s*[,}\]])/g,
    (token, sep, value) => sep ? sep + JSON.stringify(value) : token);
  const obj: unknown = JSON.parse(fixed);
  if (!record(obj) || !Array.isArray(obj.cases)) return obj;
  for (const c of obj.cases) {
    if (!record(c)) continue;
    if (fn === 'calculateShipping' && record(c.args)) {
      const a = c.args;
      if (exact(a,['amount','type'])) c.args = [a.amount,a.type];
      else if (exact(a,['amount','shippingType'])) c.args = [a.amount,a.shippingType];
    }
    // MW validation-only repairs. Retain the model's explicit error assertion.
    if (Array.isArray(c.args) && c.args.length === 2) {
      const [input, method] = c.args;
      if (fn === 'calculateShipping' && number(input) && input >= 0 &&
          typeof method === 'string' && method !== 'standard' && method !== 'express' &&
          c.throws === 'Unsupported shipping type' && record(c.expected) &&
          exact(c.expected, ['subtotal','discount','shipping','total']) &&
          Object.values(c.expected).every(number)) {
        console.warn('Shipping: discarded unrelated order summary for unsupported method');
        delete c.expected;
      }
      if (fn === 'processOrder' && method === null && record(input) &&
          number(input.quantity) && Number.isInteger(input.quantity) && input.quantity > 0 &&
          c.throws === 'Invalid unit price' &&
          ((number(input.unitPrice) && input.unitPrice <= 0) ||
          ['NaN','Infinity','-Infinity'].some(v => input.unitPrice === v))) {
        console.warn('Invalid unit price case: using standard for unused shipping method');
        c.args[1] = 'standard';
      }
    }
    if (c.expected === null && typeof c.throws === 'string') delete c.expected;
    if (c.throws === null && Object.hasOwn(c,'expected')) delete c.throws;
    if (record(c.expected) && exact(c.expected,['throws']) && !Object.hasOwn(c,'throws')) {
      c.throws = c.expected.throws;
      delete c.expected;
    }
    if (typeof c.expected === 'string' && ['NaN','Infinity','-Infinity'].includes(c.expected))
      throw Error('Non-finite expectation');
  }
  return obj;
}

export function renderCandidate(task: Task, answer: string): string {
  const { fn, file } = sample(task);
  if (typeof answer !== 'string' || answer.length > 16000)
    throw new Error('Invalid candidate response size');
  let body = answer.trim();
  if (body.length >= 6 && body.startsWith('```') && body.endsWith('```')) {
    body = body.slice(3, -3);
    if (body.slice(0, 4).toLowerCase() === 'json') body = body.slice(4);
    body = body.trim();
  }
  const data: unknown = parseCases(body, fn);
  if (
    !record(data) ||
    !exact(data, ['cases']) ||
    !Array.isArray(data.cases) ||
    data.cases.length < 1 ||
    data.cases.length > 4
  )
    throw new Error('Expected JSON with one to four cases');
  const lines = [
    "import { test, expect } from 'vitest';",
    `import { ${fn} } from '../../${file.slice(0, -3)}';`,
  ];
  data.cases.forEach((c: unknown, index: number) => {
    if (
      !record(c) ||
      !(exact(c, ['args', 'expected']) || exact(c, ['args', 'throws'])) ||
      !Array.isArray(c.args) ||
      c.args.length !== (fn === 'calculateDiscount' ? 1 : 2)
    )
      throw new Error('Invalid case: provide args and exactly one of expected or throws');
    const [first, type] = c.args;
    let args = '';
    if (fn === 'processOrder') {
      if (!record(first) || !exact(first, ['quantity', 'unitPrice'])) throw new Error('Invalid order');
      args = `{ quantity: ${numericLiteral(first.quantity)}, unitPrice: ${numericLiteral(first.unitPrice)} }`;
    } else args = numericLiteral(first);
    if (fn !== 'calculateDiscount') {
      if (typeof type !== 'string' || !/^[a-zA-Z0-9 _-]{0,40}$/.test(type))
        throw new Error('Invalid shipping type');
      args += `, ${JSON.stringify(type)} as Parameters<typeof ${fn}>[1]`;
    }
    const call = `${fn}(${args})`;
    let assertion: string;
    if ('throws' in c) {
      if (typeof c.throws !== 'string' || !/^[a-zA-Z0-9 ._-]{1,100}$/.test(c.throws))
        throw new Error('Invalid expected error');
      assertion = `expect(() => ${call}).toThrow(${JSON.stringify(c.throws)})`;
    } else if (fn === 'processOrder') {
      if (
        !record(c.expected) ||
        !exact(c.expected, ['subtotal', 'discount', 'shipping', 'total']) ||
        !Object.values(c.expected).every(number)
      )
        throw new Error('Expected all four numeric order fields');
      assertion = `expect(${call}).toEqual(${JSON.stringify(c.expected)})`;
    } else {
      // Normalize a model's nonnumeric shipping expectation using the public error contract.
      if (!number(c.expected) && fn === 'calculateShipping') {
        const error = !number(first) || first < 0 ? 'Invalid amount'
          : type !== 'standard' && type !== 'express' ? 'Unsupported shipping type' : undefined;
        if (error) {
          console.warn('Case ' + (index+1) + ': using shipping error contract: ' + error);
          lines.push(`test('MutationWatch case ${index + 1}', () => { expect(() => ${call}).toThrow(${JSON.stringify(error)}); });`);
          return;
        }
      }
      if (typeof c.expected === 'string' && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(c.expected))
        c.expected = Number(c.expected);
      if (!number(c.expected)) throw new Error('Invalid numeric expectation in case ' + (index+1) + ': ' + JSON.stringify(c.expected)?.slice(0,120));
      assertion = `expect(${call}).toBe(${c.expected})`;
    }
    lines.push(`test('MutationWatch case ${index + 1}', () => { ${assertion}; });`);
  });
  return lines.join('\n') + '\n';
}
