// deploy/valiha-receive: the forced SSH command that makes a release live on the VPS.
// Each test runs the script on a temporary ROOT with tar.gz files made by the tar command.
// The last tests read the workflow and the NPM texts: the landing page site/ goes in the app release.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = new URL('../deploy/valiha-receive', import.meta.url).pathname;
const skip = spawnSync('flock', ['-V']).error && 'no flock command';
const SHA1 = '1'.repeat(40), SHA2 = 'ab'.repeat(20);

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'valiha-deploy-')); }

function makeRoot() {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'releases'));
  return root;
}

// A tar.gz of a folder with the four required files. files: extra or changed files (null removes one).
function archive(version, files = {}) {
  const dir = tmp();
  const all = { 'index.html': '<!doctype html>', 'studio.html': '<!doctype html>', 'sw.js': '', 'version.txt': `${version}\n`, ...files };
  for (const [name, text] of Object.entries(all)) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  const res = spawnSync('tar', ['-C', dir, '-czf', '-', '.']);
  assert.equal(res.status, 0, String(res.stderr));
  return res.stdout;
}

function run(root, command, input = Buffer.alloc(0)) {
  return spawnSync('bash', [SCRIPT], { input, env: { ...process.env, VALIHA_ROOT: root, SSH_ORIGINAL_COMMAND: command } });
}

const link = (root, name) => {
  try { return fs.readlinkSync(path.join(root, name)); } catch { return null; }
};

function deploy(root, s, input = archive(s)) {
  const res = run(root, `deploy ${s}`, input);
  assert.equal(res.status, 0, String(res.stderr));
  assert.equal(String(res.stdout), `live ${s}\n`);
}

// A refused command exits with an error and does not change current.
function refused(root, command, input) {
  const before = link(root, 'current'), res = run(root, command, input);
  assert.notEqual(res.status, 0);
  assert.ok(String(res.stderr).length > 0);
  assert.equal(link(root, 'current'), before);
  return res;
}

test('deploy: a valid archive becomes live through a relative link', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1);
  assert.equal(link(root, 'current'), `releases/${SHA1}`);
  assert.equal(fs.readFileSync(path.join(root, 'current', 'version.txt'), 'utf8'), `${SHA1}\n`);
  assert.equal(link(root, 'previous'), null);
});

test('deploy: a bad command or sha is refused with exit 2', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1);
  for (const cmd of ['', 'deploy', `push ${SHA2}`, `deploy ${SHA2} x`, 'deploy abc', `deploy ${SHA2.toUpperCase()}`, `deploy ${SHA2};ls`]) {
    assert.equal(refused(root, cmd, archive(SHA2)).status, 2, cmd);
  }
});

test('deploy: a path with ".." is refused', { skip }, () => {
  const root = makeRoot(), dir = tmp();
  fs.writeFileSync(path.join(dir, 'x'), 'x');
  const sub = path.join(dir, 'a');
  fs.mkdirSync(sub);
  // -P: tar keeps "../x" in the name (it removes it by default).
  const res = spawnSync('tar', ['-C', sub, '-czPf', '-', '../x']);
  assert.equal(res.status, 0, String(res.stderr));
  assert.match(String(refused(root, `deploy ${SHA1}`, res.stdout).stderr), /unsafe path/);
  assert.deepEqual(fs.readdirSync(path.join(root, 'releases')), []);
});

test('deploy: the landing page site/ is a folder of the release', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1, archive(SHA1, { 'site/index.html': '<!doctype html>', 'site/brand/logo.svg': '<svg/>' }));
  assert.ok(fs.existsSync(path.join(root, 'current', 'site', 'index.html')));
  assert.ok(fs.existsSync(path.join(root, 'current', 'site', 'brand', 'logo.svg')));
});

test('deploy: a symbolic link in the archive is refused', { skip }, () => {
  const root = makeRoot(), dir = tmp();
  for (const f of ['index.html', 'studio.html', 'sw.js']) fs.writeFileSync(path.join(dir, f), '');
  fs.writeFileSync(path.join(dir, 'version.txt'), SHA1);
  fs.symlinkSync('/etc/passwd', path.join(dir, 'leak'));
  const res = spawnSync('tar', ['-C', dir, '-czf', '-', '.']);
  assert.match(String(refused(root, `deploy ${SHA1}`, res.stdout).stderr), /not a file or a folder/);
});

test('deploy: version.txt must be the sha', { skip }, () => {
  refused(makeRoot(), `deploy ${SHA1}`, archive(SHA2));
});

test('deploy: each required file must be in the archive', { skip }, () => {
  const root = makeRoot();
  for (const f of ['index.html', 'studio.html', 'sw.js', 'version.txt']) {
    assert.match(String(refused(root, `deploy ${SHA1}`, archive(SHA1, { [f]: null })).stderr), new RegExp(f.replace('.', '\\.')));
  }
});

test('rollback: the previous release becomes live again', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1);
  deploy(root, SHA2);
  assert.equal(link(root, 'previous'), `releases/${SHA1}`);
  const res = run(root, `rollback ${SHA2}`);
  assert.equal(res.status, 0, String(res.stderr));
  assert.equal(String(res.stdout), `live ${SHA1}\n`);
  assert.equal(link(root, 'current'), `releases/${SHA1}`);
  assert.equal(link(root, 'previous'), null);
  // No second rollback: previous is gone.
  assert.equal(refused(root, `rollback ${SHA1}`).status, 3);
});

test('rollback: a sha that is not live is refused with exit 3', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1);
  deploy(root, SHA2);
  assert.equal(refused(root, `rollback ${SHA1}`).status, 3);
  assert.equal(link(root, 'current'), `releases/${SHA2}`);
});

test('deploy: the same sha again keeps the release and previous', { skip }, () => {
  const root = makeRoot();
  deploy(root, SHA1);
  deploy(root, SHA2);
  deploy(root, SHA2);
  assert.equal(link(root, 'current'), `releases/${SHA2}`);
  assert.equal(link(root, 'previous'), `releases/${SHA1}`);
});

test('deploy: only the 5 newest releases stay, current and previous are kept', { skip }, () => {
  const root = makeRoot();
  for (let i = 1; i <= 7; i++) deploy(root, i.toString(16).padStart(40, '0'));
  const releases = fs.readdirSync(path.join(root, 'releases')).filter((f) => !f.startsWith('.'));
  assert.ok(releases.length <= 5, releases.join());
  assert.ok(fs.existsSync(path.join(root, 'current', 'index.html')));
  assert.ok(fs.existsSync(path.join(root, 'previous', 'index.html')));
});

const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('workflow: site/ is copied into app/site before the tar', () => {
  const yml = read('.github/workflows/deploy.yml');
  const copy = yml.indexOf('cp -r site app/site');
  assert.ok(copy > 0);
  assert.ok(copy < yml.indexOf('tar -C app'));
});

test('npm-app.conf: app.valiha.mg does not serve /site/', () => {
  assert.match(read('deploy/npm-app.conf'), /location \^~ \/site\/ \{ return 404; \}/);
});

test('npm-landing.conf: serves site/ with a strict CSP and the feedback endpoint', () => {
  const conf = read('deploy/npm-landing.conf');
  assert.match(conf, /^root \/data\/valiha\/current\/site;$/m);
  assert.doesNotMatch(conf, /return 30[12]/);
  const csp = conf.match(/Content-Security-Policy "([^"]+)" always;/)[1];
  const script = csp.split(';').find((d) => d.trim().startsWith('script-src')).trim();
  assert.equal(script, "script-src 'self'");
  assert.match(csp, /connect-src 'self';/);
  assert.match(csp, /frame-ancestors 'none'/);
  const feedback = conf.slice(conf.indexOf('location = /api/feedback'));
  assert.match(feedback, /if \(\$http_origin != "https:\/\/valiha\.mg"\) \{ return 403; \}/);
  assert.match(feedback, /X-Valiha-Key "__FEEDBACK_KEY__"/);
  assert.match(feedback, /limit_req zone=valiha_feedback/);
});
