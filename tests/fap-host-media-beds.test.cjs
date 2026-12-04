const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function loadTS(relative) {
  const source = fs.readFileSync(path.join(root, relative), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true });
  const errors = (compiled.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', compiled.outputText)(mod, mod.exports, require);
  return mod.exports;
}
const media = loadTS('lib/storage/property-video-upload.ts');
const { getVideoType, videoFileError, VIDEO_CHUNK_BYTES: chunk, MAX_VIDEO_BYTES, uploadVideoResumable } = media;
const file = (name, type, size = 100) => ({name, type, size});
test('mobile MIME fallback is constrained to supported file extensions', () => {
  assert.equal(getVideoType(file('photo.MP4', '')), 'video/mp4');
  assert.equal(getVideoType(file('recording.webm', 'application/octet-stream')), 'video/webm');
  assert.equal(getVideoType(file('video.m4v', 'video/x-m4v')), 'video/mp4');
  assert.equal(getVideoType(file('clip.mov', 'video/quicktime')), null);
  assert.equal(getVideoType(file('clip.mp4', 'image/jpeg')), null);
  assert.match(videoFileError(file('clip.mov', 'video/quicktime')), /Renaming/);
});
test('file size constraints match the storage bucket', () => {
  assert.equal(videoFileError(file('clip.mp4', 'video/mp4', MAX_VIDEO_BYTES)), null);
  assert.match(videoFileError(file('clip.mp4', 'video/mp4', MAX_VIDEO_BYTES + 1)), /75 MB/);
  assert.match(videoFileError(file('clip.mp4', 'video/mp4', 0)), /empty/);
});
const origin = 'https://testproject.storage.supabase.co';
const url = `${origin}/storage/v1/upload/resumable/test-id`;
function response(status, headers = {}) { return new Response(null, { status, headers }); }
function opts(request, progress = []) { return { projectUrl: 'https://testproject.supabase.co', publicKey: 'test-key', getToken: async () => 'test-token', path: 'org/property/video.mp4', file: new Blob([new Uint8Array(chunk + 13)]), contentType: 'video/mp4', onProgress: (a,b) => progress.push([a,b]), request, pause: async () => {} }; }
test('resumable upload uses the storage origin, private bucket, token and 6 MiB chunks', async () => {
  const progress = []; let calls = 0; const offsets = [];
  const args = opts(async (target, init) => {
    calls++;
    assert.equal(new URL(target).origin, origin);
    assert.equal(init.headers.authorization, 'Bearer test-token');
    assert.equal(init.headers['Tus-Resumable'], '1.0.0');
    if (init.method === 'POST') {
      assert.match(init.headers['Upload-Metadata'], new RegExp(btoa('property-videos')));
      assert.equal(init.headers['Upload-Length'], String(chunk + 13));
      return response(201, { Location: url });
    }
    assert.equal(init.method, 'PATCH');
    const offset = Number(init.headers['Upload-Offset']); offsets.push(offset);
    assert.equal(init.body.size, offset === 0 ? chunk : 13);
    return response(204, { 'Upload-Offset': String(offset + init.body.size) });
  }, progress);
  await uploadVideoResumable(args);
  assert.equal(calls, 3); assert.deepEqual(offsets, [0,chunk]);
  assert.deepEqual(progress, [[0,chunk+13],[chunk,chunk+13],[chunk+13,chunk+13]]);
});
test('lost response after a successful chunk resumes at acknowledged server offset', async () => {
  let first = true; const offsets = [];
  await uploadVideoResumable(opts(async (_target, init) => {
    if (init.method === 'POST') return response(201, { Location: url });
    if (init.method === 'HEAD') return response(200, { 'Upload-Offset': String(chunk) });
    offsets.push(Number(init.headers['Upload-Offset']));
    if (first) { first = false; throw new Error('network disconnected'); }
    return response(204, { 'Upload-Offset': String(chunk+13) });
  }));
  assert.deepEqual(offsets, [0,chunk]);
});
test('failed chunk with unchanged offset retries safely', async () => {
  let first = true; const offsets = [];
  await uploadVideoResumable(opts(async (_target, init) => {
    if (init.method === 'POST') return response(201, { Location: url });
    if (init.method === 'HEAD') return response(200, { 'Upload-Offset': '0' });
    const offset = Number(init.headers['Upload-Offset']); offsets.push(offset);
    if (first) { first = false; return response(503); }
    return response(204, { 'Upload-Offset': String(offset + init.body.size) });
  }));
  assert.deepEqual(offsets, [0,0,chunk]);
});
test('never forwards auth to unexpected upload origins', async () => {
  let calls = 0;
  await assert.rejects(uploadVideoResumable(opts(async () => { calls++; return response(201, { Location: 'https://not-supabase.example/storage/v1/upload/resumable/a' }); })), /unexpected upload location/);
  assert.equal(calls, 1);
});
test('authentication and size errors are explicit', async () => {
  await assert.rejects(uploadVideoResumable(opts(async () => response(403))), /permissions/);
  await assert.rejects(uploadVideoResumable(opts(async () => response(413))), /storage upload limit/);
});
test('wrong acknowledgement does not report success', async () => {
  await assert.rejects(uploadVideoResumable(opts(async (_target, init) => init.method === 'POST' ? response(201,{Location:url}) : response(204,{'Upload-Offset':'1'}))), /unexpected chunk offset/);
});
test('every changed TS or TSX file transpiles without syntax diagnostics', () => {
  for (const name of ['components/PropertyEditor.tsx','components/PropertyVideoManagerClient.tsx','lib/host/properties.ts','lib/storage/property-video-upload.ts','next.config.ts']) {
    const code = fs.readFileSync(path.join(root,name),'utf8');
    const result = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true, fileName: name });
    assert.deepEqual((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error), [], name);
  }
});
test('bed setup is loaded, bound to the selected unit, saved with the existing form, and migration has atomic guards', () => {
  const editor = fs.readFileSync(path.join(root,'components/PropertyEditor.tsx'),'utf8');
  const loader = fs.readFileSync(path.join(root,'lib/host/properties.ts'),'utf8');
  const migration = fs.readFileSync(path.join(root,'supabase/migrations/20261204203800_host_editor_bed_configuration.sql'),'utf8');
  assert.match(editor, /<BedTypeCounts/); assert.match(editor, /bedConfiguration: next\.json, beds: String\(next\.total\)/);
  assert.match(editor, /readOnly=\{hasDetailedBeds\}/); assert.match(editor, /savePropertyListing\(\{\s*propertyId: initial\.propertyId,\s*form,/);
  assert.match(loader, /bedConfiguration: JSON\.stringify\(unit\.bed_configuration\)/); assert.match(loader, /__bedUnitId: unitId/);
  assert.match(migration, /__editorRevision/); assert.match(migration, /unit_row\.id::text/); assert.match(migration, /normalize_bed_configuration/); assert.match(migration, /ELSE units\.bed_configuration/);
});
test('only the four legal routes override frame denial', async () => {
  const config = loadTS('next.config.ts').default;
  const headers = await config.headers();
  assert.equal(headers[0].source,'/(.*)');
  assert.equal(headers[0].headers.find(h => h.key === 'X-Frame-Options').value,'DENY');
  assert.deepEqual(headers.slice(1).map(x=>x.source), ['/host-agreement','/terms','/cancellation-policy','/privacy']);
  for (const route of headers.slice(1)) assert.deepEqual(route.headers,[{key:'X-Frame-Options',value:'SAMEORIGIN'}]);
});
