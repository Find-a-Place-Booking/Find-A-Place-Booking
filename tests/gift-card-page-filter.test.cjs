const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const dir = 'app/host/rates/[slug]/gift-card';
const page = fs.readFileSync(path.join(root, dir, 'page.tsx'), 'utf8');
const rules = fs.readFileSync(path.join(root, dir, 'rules.ts'), 'utf8');
const source = ts.createSourceFile('page.tsx', page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks = [];
function visit(node) {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'filter' &&
      node.expression.expression.getText(source) === 'pricing.promotion_codes') {
    callbacks.push(node.arguments[0].getText(source));
  }
  ts.forEachChild(node, visit);
}
visit(source);
assert.equal(callbacks.length, 1, 'Find the actual gift card page promotion filter');
const callback = callbacks[0];

// Type-check the actual page callback and eligibility function, not just TSX syntax.
// This fixture uses the same relevant PromotionCode fields and types as host pricing.
function checkCallback(expression) {
  const entry = path.join(root, '__gift_filter_fixture.ts');
  const pricing = path.join(root, '__gift_pricing_fixture.ts');
  const ruleFile = path.join(root, '__gift_rules_fixture.ts');
  const files = new Map([
    [entry, `import type {PromotionCode} from './__gift_pricing_fixture';\nimport {isCertificateEligible} from './__gift_rules_fixture';\ndeclare const pricing: {promotion_codes: PromotionCode[]};\npricing.promotion_codes.filter(${expression});`],
    [pricing, `export type PromotionCode = {code:string;is_active:boolean;max_redemptions:number|null;redemption_count:number;eligible_check_in_end:string|null;discount_type:'PERCENT'|'FIXED';percent_bps:number|null;amount_cents:number|null;minimum_lodging_cents:number|null;};`],
    [ruleFile, rules.replace('@/lib/host/pricing', './__gift_pricing_fixture')],
  ]);
  const options = {strict:true, noEmit:true, skipLibCheck:true, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, types:[]};
  const host = ts.createCompilerHost(options);
  const realExists = host.fileExists.bind(host);
  const realRead = host.readFile.bind(host);
  host.fileExists = p => files.has(p) || realExists(p);
  host.readFile = p => files.get(p) ?? realRead(p);
  host.getSourceFile = (p, lang) => {
    const text = host.readFile(p);
    return text === undefined ? undefined : ts.createSourceFile(p, text, lang, true);
  };
  return ts.getPreEmitDiagnostics(ts.createProgram([entry], options, host));
}

test('gift page promotion filter passes strict TypeScript semantic checking', () => {
  const diagnostics = checkCallback(callback);
  assert.deepEqual(diagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')), []);
  assert.ok(checkCallback('isCertificateEligible').some(d=>d.code===2769), 'Fixture must detect the original Vercel error');
});

test('gift card page excludes expired promotions instead of using array indexes as dates', () => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(rules,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Intl,Number});
  const eligible = vm.runInNewContext(`(${callback})`,{isCertificateEligible:exports.isCertificateEligible});
  const base = {code:'GIFT25',is_active:true,max_redemptions:1,redemption_count:0,eligible_check_in_end:null,discount_type:'PERCENT',percent_bps:2500,amount_cents:null,minimum_lodging_cents:null};
  const promotions = [
    {...base,code:'EXPIRED',eligible_check_in_end:'1900-01-01'},
    {...base,code:'FUTURE',eligible_check_in_end:'2999-12-31'},
    {...base,code:'USED',redemption_count:1},
    {...base,code:'OPEN'},
    {...base,code:'FAP25-PROTECTED'},
    {...base,code:'INACTIVE',is_active:false},
  ];
  assert.deepEqual(promotions.filter(eligible).map(p=>p.code),['FUTURE','OPEN']);
});
