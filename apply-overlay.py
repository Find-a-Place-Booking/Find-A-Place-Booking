from pathlib import Path
import argparse,json,shutil,tempfile
parser=argparse.ArgumentParser();parser.add_argument('repo');parser.add_argument('--check',action='store_true');args=parser.parse_args()
root=Path(args.repo).resolve();source=Path(__file__).resolve().parent
if not (root/'package.json').is_file() or not (root/'app/admin/notification-health/page.tsx').is_file(): raise SystemExit('Not the Find A Place Booking repository')
changes={}
for prefix in ['app','lib','supabase']:
 for file in (source/prefix).rglob('*'):
  if file.is_file():
   rel=file.relative_to(source);target=root/rel
   if target.exists() and target.read_bytes()!=file.read_bytes() and str(rel) not in ['app/admin/manual/page.tsx','app/admin/technical-manual/page.tsx']: raise SystemExit(f'Existing file differs: {rel}. Review manually.')
   if str(rel)=='app/admin/manual/page.tsx' and target.exists():
    existing=target.read_text(); marker='<OperationsManual/>'
    if '/admin/technical-manual' not in existing:
     if existing.count(marker)!=1: raise SystemExit('Operations manual anchor changed; review manually.')
     # Preserve original file, use context already obtained by the original server page.
     existing=existing.replace(marker,'<p><Link href="/admin/technical-manual">Platform technical manual →</Link></p>'+marker)
    changes[target]=existing.encode();continue
   if str(rel)=='app/admin/technical-manual/page.tsx' and target.exists() and 'The onboarding-reminders module' not in target.read_text() and 'Automated unfinished-host onboarding reminders' not in target.read_text(): raise SystemExit('Technical manual differs from previous overlay; review manually.')
   changes[target]=file.read_bytes()
vercel=root/'vercel.json';cfg=json.loads(vercel.read_text());jobs=cfg.get('crons')
if not isinstance(jobs,list):raise SystemExit('Unexpected Vercel cron config')
job={'path':'/api/cron/onboarding-reminders','schedule':'30 15 * * *'}
prior=[j for j in jobs if j.get('path')==job['path']]
if prior and prior!=[job]:raise SystemExit('Reminder cron already exists with different settings')
if not prior:jobs.append(job)
changes[vercel]=(json.dumps(cfg,indent=2)+'\n').encode()
for path,active in [('app/admin/notification-health/page.tsx','notification-health'),('app/admin/operations/page.tsx','operations')]:
 target=root/path;s=target.read_text();url='/admin/onboarding-reminders'
 if url not in s:
  # Insert after the final authorized shell opening, not any permission or error returns.
  import re
  matches=list(re.finditer(r'<AdminShell\b[^>]*active="'+active+r'"[^>]*context=\{context\}[^>]*>',s))
  if not matches:raise SystemExit(f'Admin shell anchor missing: {path}')
  pos=matches[-1].end();s=s[:pos]+'\n      <section className="panel"><Link href="/admin/onboarding-reminders">Host onboarding reminders &amp; delivery history →</Link></section>\n'+s[pos:]
 changes[target]=s.encode()
print(f'Preflight: {len(changes)} files; existing booking and payment modules are untouched.')
if args.check:raise SystemExit(0)
backup=Path(tempfile.mkdtemp(prefix='fap-reminders-backup-'))
original={p:p.read_bytes() if p.exists() else None for p in changes}
try:
 for p,b in changes.items():
  if original[p] is not None:
   dst=backup/p.relative_to(root);dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(original[p])
  p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
except Exception:
 for p,b in original.items():
  if b is None:p.unlink(missing_ok=True)
  else:p.write_bytes(b)
 raise
print('Applied. Existing file backups:',backup)
