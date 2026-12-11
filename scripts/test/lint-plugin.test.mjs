import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { lintPlugin } from '../lint-plugin.mjs';

function make(files) {
  const root = mkdtempSync(join(tmpdir(), 'lint-'));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
}
const skill = (name = 'demo', extra = '') =>
  `---\nname: ${name}\ndescription: Does a thing\n---\n# Demo\n${extra}\n`;
const agent = (name, extra = 'tools: Read, Grep') =>
  `---\nname: ${name}\ndescription: An agent\n${extra}\n---\nBody\n`;
const four = () => ({
  'agents/bug-tracer.md': agent('bug-tracer'),
  'agents/bug-sibling-finder.md': agent('bug-sibling-finder'),
  'agents/fix-verifier.md': agent('fix-verifier'),
  'agents/knowledge-scanner.md': agent('knowledge-scanner', 'tools: Read\nmodel: haiku'),
});

test('clean plugin has no problems', () => {
  const root = make({
    'skills/demo/SKILL.md': skill('demo', '[r](references/a.md) [x](https://x.io) [t](#top)'),
    'skills/demo/references/a.md': '# a\n',
    'agents/a.md': agent('a', 'tools:\n  - Read\n  - Grep'),
  });
  assert.deepEqual(lintPlugin(root), []);
});

test('skill name must match folder', () => {
  const root = make({ 'skills/demo/SKILL.md': skill('other') });
  const p = lintPlugin(root);
  assert.equal(p.length, 1);
  assert.match(p[0], /^skills\/demo\/SKILL\.md: .*name/);
});

test('skill missing description', () => {
  const root = make({ 'skills/demo/SKILL.md': '---\nname: demo\n---\nx\n' });
  assert.match(lintPlugin(root)[0], /skills\/demo\/SKILL\.md: .*description/);
});

test('skill folder with references but no SKILL.md', () => {
  const root = make({ 'skills/demo/references/a.md': 'x' });
  assert.match(lintPlugin(root)[0], /^skills\/demo: .*SKILL\.md/);
});

test('skill folder with only scripts is tolerated', () => {
  const root = make({ 'skills/demo/scripts/a.mjs': 'x' });
  assert.deepEqual(lintPlugin(root), []);
});

test('broken relative link reported, fenced links ignored', () => {
  const root = make({
    'skills/demo/SKILL.md': skill('demo', '[bad](references/missing.md#x)\n```\n[ok](nope.md)\n```'),
  });
  const p = lintPlugin(root);
  assert.equal(p.length, 1);
  assert.match(p[0], /^skills\/demo\/SKILL\.md: .*references\/missing\.md/);
});

test('agent missing tools', () => {
  const root = make({ 'agents/a.md': agent('a', '') });
  assert.match(lintPlugin(root)[0], /^agents\/a\.md: .*tools/);
});

test('agent with write tools (string and list)', () => {
  const root = make({
    'agents/a.md': agent('a', 'tools: Read, Write'),
    'agents/b.md': agent('b', 'tools:\n  - Edit\n  - NotebookEdit'),
  });
  const p = lintPlugin(root);
  assert.match(p.join('\n'), /agents\/a\.md: .*Write/);
  assert.match(p.join('\n'), /agents\/b\.md: .*Edit/);
});

test('knowledge-scanner must use haiku', () => {
  const root = make({ 'agents/knowledge-scanner.md': agent('knowledge-scanner', 'tools: Read') });
  assert.match(lintPlugin(root)[0], /^agents\/knowledge-scanner\.md: .*haiku/);
});

test('investigate-bug requires four agents', () => {
  const root = make({ 'skills/investigate-bug/SKILL.md': skill('investigate-bug') });
  const p = lintPlugin(root).join('\n');
  for (const n of ['bug-tracer', 'bug-sibling-finder', 'fix-verifier', 'knowledge-scanner'])
    assert.match(p, new RegExp(`agents/${n}\\.md`));
  const ok = make({ 'skills/investigate-bug/SKILL.md': skill('investigate-bug'), ...four() });
  assert.deepEqual(lintPlugin(ok), []);
});

test('denylist hits are reported without the term', () => {
  const root = make({
    '.lint-denylist': '# c\n\nAcmeCorp\n',
    'skills/demo/SKILL.md': skill('demo', 'works at acmecorp'),
  });
  const p = lintPlugin(root);
  assert.equal(p.length, 1);
  assert.match(p[0], /^skills\/demo\/SKILL\.md: contains a denylisted term$/);
  assert.ok(!/acme/i.test(p[0]));
});

test('denylist also covers README.md, docs/ and examples/, not node_modules or .superpowers', () => {
  const root = make({
    '.lint-denylist': 'AcmeCorp\n',
    'README.md': 'acmecorp\n',
    'docs/a.md': 'acmecorp\n',
    'examples/shop/server.mjs': '// acmecorp\n',
    'node_modules/x/index.js': 'acmecorp\n',
    'examples/shop/node_modules/y.js': 'acmecorp\n',
    '.superpowers/notes.md': 'acmecorp\n',
  });
  assert.deepEqual(lintPlugin(root).sort(), [
    'README.md: contains a denylisted term',
    'docs/a.md: contains a denylisted term',
    'examples/shop/server.mjs: contains a denylisted term',
  ]);
});
