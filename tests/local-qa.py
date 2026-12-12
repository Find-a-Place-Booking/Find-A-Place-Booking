"""Local source and packaging tests. Does not connect to production or a database."""
import ast, importlib.util, pathlib, re, tempfile, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('overlay',ROOT/'apply-overlay.py'); m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
SQL=(ROOT/'supabase/pending/rental-configurations.sql').read_text()
# Extract the original patch anchors from the actual installer. These are deliberately
# synthetic inputs; original file hashes/anchor matches are checked separately on GitHub.
TREE=ast.parse((ROOT/'apply-overlay.py').read_text())
DEFS={n.name:n for n in TREE.body if isinstance(n,ast.FunctionDef)}
DICT=next(n.value for n in TREE.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='PATCHES' for t in n.targets))
LAMBDAS={k.value:v.elts[1] for k,v in zip(DICT.keys,DICT.values)}
EXTRA={'app/api/booking/payment-intent/route.ts':'adjust_payment_intent','resnexus-worker/src/index.mjs':'adjust_worker','app/api/stripe/webhook/route.ts':'adjust_webhook'}
class QA(unittest.TestCase):
 def fixtures(self,repo):
  (repo/'package.json').write_text('{}')
  original=m.PATCHES.copy()
  for rel,(expected,patch) in original.items():
   n=DEFS[EXTRA[rel]] if rel in EXTRA else LAMBDAS[rel]
   calls=[x for x in ast.walk(n) if isinstance(x,ast.Call) and isinstance(x.func,ast.Name) and x.func.id in ('one','range_edit')]
   # nested calls apply inner anchors first; original snippets may contain one another
   anchors=[]
   for call in sorted(calls,key=lambda x:-sum(isinstance(y,ast.Call) for y in ast.walk(x))):
    for x in call.args[1:3 if call.func.id=='range_edit' else 2]:
     if isinstance(x,ast.Constant) and isinstance(x.value,str): anchors.append(x.value)
   if rel=='lib/host/calendar.ts':
    # Actual query has all three anchors in a single block.
    anchors=[a for a in anchors if a not in ('.from("availability_blocks")','id,unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at')]
    anchors.append('''    supabase
      .from("availability_blocks")
      .select("id,unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at")
      .eq("unit_id", selected.unitId)
      .eq("state", "ACTIVE")
      .lt("start_date", window.gridEndExclusive)
      .gt("end_date", window.gridStart)
      .order("start_date", { ascending: true }),''')
   src='\n'.join(dict.fromkeys(anchors))+'\n';f=repo/rel;f.parent.mkdir(parents=True,exist_ok=True);f.write_text(src)
   m.PATCHES[rel]=(m.sha(src.encode()),patch)
  return original
 def test_apply_preflight_and_commit(self):
  with tempfile.TemporaryDirectory() as d:
   repo=pathlib.Path(d);original=self.fixtures(repo)
   try:
    before={f: f.read_bytes() for f in repo.rglob('*') if f.is_file()};m.apply(repo,True)
    self.assertEqual(before,{f: f.read_bytes() for f in repo.rglob('*') if f.is_file()})
    m.apply(repo,False)
    for f in m.NEW:self.assertEqual((repo/f).read_bytes(),(ROOT/f).read_bytes())
    self.assertIn('configurationMembers', (repo/'app/api/booking/payment-intent/route.ts').read_text())
    self.assertIn('55P03',(repo/'resnexus-worker/src/index.mjs').read_text())
   finally:m.PATCHES=original
 def test_changed_source_aborts_without_write(self):
  with tempfile.TemporaryDirectory() as d:
   repo=pathlib.Path(d);original=self.fixtures(repo)
   try:
    target=repo/next(iter(m.PATCHES));target.write_text(target.read_text()+'changed')
    before={f: f.read_bytes() for f in repo.rglob('*') if f.is_file()}
    with self.assertRaises(ValueError):m.apply(repo,False)
    self.assertEqual(before,{f: f.read_bytes() for f in repo.rglob('*') if f.is_file()})
   finally:m.PATCHES=original
 def test_conflicting_new_file_aborts_without_write(self):
  with tempfile.TemporaryDirectory() as d:
   repo=pathlib.Path(d);original=self.fixtures(repo)
   try:
    target=repo/m.NEW[0];target.parent.mkdir(parents=True,exist_ok=True);target.write_text('unrelated existing work')
    before={f: f.read_bytes() for f in repo.rglob('*') if f.is_file()}
    with self.assertRaises(ValueError):m.apply(repo,False)
    self.assertEqual(before,{f: f.read_bytes() for f in repo.rglob('*') if f.is_file()})
   finally:m.PATCHES=original
 def test_sql_lexical_balance(self):
  # Not a PostgreSQL parser: catches unclosed literals/comments/dollar bodies
  # and mismatched parentheses in the outer SQL and each function body.
  def check(t):
   stack=0;i=0
   while i<len(t):
    if t.startswith('--',i):
     j=t.find('\n',i);i=len(t) if j<0 else j+1;continue
    if t.startswith('/*',i):
     j=t.find('*/',i+2);self.assertGreaterEqual(j,0);i=j+2;continue
    if t[i] in ('"',"'"):
     q=t[i];i+=1
     while i<len(t):
      if t[i]==q:
       if i+1<len(t) and t[i+1]==q:i+=2;continue
       i+=1;break
      i+=1
     else:self.fail('unclosed SQL quoted string')
     continue
    if t[i]=='$':
     d=re.match(r'\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$',t[i:])
     if d:
      tag=d.group();start=i+len(tag);j=t.find(tag,start);self.assertGreaterEqual(j,0)
      if tag in ('$$','$migration$'):check(t[start:j])
      i=j+len(tag);continue
    if t[i]=='(':stack+=1
    if t[i]==')':stack-=1;self.assertGreaterEqual(stack,0,f'extra ) near {t[max(0,i-60):i+10]}')
    i+=1
   self.assertEqual(stack,0,'unbalanced parentheses')
  check(SQL)
 def test_safety_guards_present(self):
  self.assertNotIn('fap-inventory-org:',SQL)
  self.assertIn('if group_id is null then return;',SQL)
  self.assertIn('pg_try_advisory_xact_lock',SQL)
  self.assertIn("using errcode='55P03'",SQL)
  self.assertIn('security_invoker=true',SQL)
  self.assertIn('enable row level security',SQL)
  self.assertIn('revoke all on function public.link_rental_configurations(uuid,uuid) from authenticated,service_role',SQL)
  self.assertIn('revoke all on function public.unlink_rental_configuration(uuid) from public,anon,authenticated,service_role',SQL)
  self.assertIn("'configuration_schema', 2",SQL)
  self.assertIn('supported_group(ids)',SQL)
  self.assertEqual(len(re.findall(r"\('[a-z_]+','[a-f0-9]{32}',\d\)",SQL)),20)
if __name__=='__main__':unittest.main(verbosity=2)
