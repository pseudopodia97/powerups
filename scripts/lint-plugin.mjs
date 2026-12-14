import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORBIDDEN_TOOLS = ['Edit', 'Write', 'NotebookEdit'];
const REQUIRED_AGENTS = ['bug-tracer', 'bug-sibling-finder', 'fix-verifier', 'knowledge-scanner'];

const rel = (root, p) => relative(root, p).split(sep).join('/');
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

const SKIP_DIRS = new Set(['node_modules', '.superpowers', '.git']);

function walk(dir) {
  if (!isDir(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (SKIP_DIRS.has(e.name) ? [] : walk(join(dir, e.name))) : [join(dir, e.name)],
  );
}

// Parses the leading `---` block as `key: value` lines; `key:` followed by
// `- item` lines becomes an array. Returns null when there is no front matter.
function parseFrontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const fm = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) {
      fm[listKey].push(unquote(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    if (kv[2].trim() === '') {
      fm[kv[1]] = [];
      listKey = kv[1];
    } else {
      fm[kv[1]] = unquote(kv[2].trim());
      listKey = null;
    }
  }
  return fm;
}

const unquote = (s) => s.replace(/^(['"])(.*)\1$/, '$2');

function toolList(v) {
  if (Array.isArray(v)) return v;
  return String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

const present = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));

function lintLinks(root, file, problems) {
  const text = readFileSync(file, 'utf8').replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '').replace(/`[^`\n]*`/g, '');
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#)/i.test(target)) continue;
    const path = target.split('#')[0];
    if (!path) continue;
    if (!existsSync(resolve(dirname(file), decodeURIComponent(path)))) {
      problems.push(`${rel(root, file)}: broken link to ${path}`);
    }
  }
}

function lintSkills(root, problems) {
  const skillsDir = join(root, 'skills');
  if (!isDir(skillsDir)) return;
  for (const e of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const dir = join(skillsDir, e.name);
    const skillFile = join(dir, 'SKILL.md');
    if (!existsSync(skillFile)) {
      // A folder without SKILL.md is only a problem once it holds a references/
      // or assets/ folder or any .md file; a scripts-only folder is work in progress.
      const entries = readdirSync(dir, { withFileTypes: true });
      const looksLikeSkill = entries.some(
        (x) => (x.isDirectory() && ['references', 'assets'].includes(x.name)) || x.name.endsWith('.md'),
      );
      if (looksLikeSkill) problems.push(`${rel(root, dir)}: missing SKILL.md`);
      continue;
    }
    const f = rel(root, skillFile);
    const fm = parseFrontMatter(readFileSync(skillFile, 'utf8'));
    if (!fm) problems.push(`${f}: missing front matter`);
    else {
      if (!present(fm.name)) problems.push(`${f}: front matter missing name`);
      else if (fm.name !== e.name) problems.push(`${f}: front matter name "${fm.name}" does not match folder "${e.name}"`);
      if (!present(fm.description)) problems.push(`${f}: front matter missing description`);
    }
  }
  for (const file of walk(skillsDir)) if (file.endsWith('.md')) lintLinks(root, file, problems);
}

function lintAgents(root, problems) {
  const agentsDir = join(root, 'agents');
  const names = new Set();
  if (isDir(agentsDir)) {
    for (const e of readdirSync(agentsDir, { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.md')) continue;
      names.add(e.name.slice(0, -3));
      const file = join(agentsDir, e.name);
      const f = rel(root, file);
      const fm = parseFrontMatter(readFileSync(file, 'utf8'));
      if (!fm) {
        problems.push(`${f}: missing front matter`);
        continue;
      }
      for (const k of ['name', 'description', 'tools']) {
        if (!present(fm[k])) problems.push(`${f}: front matter missing ${k}`);
      }
      for (const t of toolList(fm.tools)) {
        if (FORBIDDEN_TOOLS.includes(t)) problems.push(`${f}: tools must not include ${t}`);
      }
      if (e.name === 'knowledge-scanner.md' && fm.model !== 'haiku') {
        problems.push(`${f}: knowledge-scanner must set model: haiku`);
      }
    }
  }
  // The four-agent rule only applies once the investigate-bug skill exists.
  if (existsSync(join(root, 'skills', 'investigate-bug', 'SKILL.md'))) {
    for (const n of REQUIRED_AGENTS) {
      if (!names.has(n)) problems.push(`agents/${n}.md: missing (required by skills/investigate-bug)`);
    }
  }
}

function lintDenylist(root, problems) {
  const list = join(root, '.lint-denylist');
  if (!existsSync(list)) return;
  const terms = readFileSync(list, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.toLowerCase());
  if (!terms.length) return;
  const files = [
    ...['skills', 'agents', 'docs', 'examples'].flatMap((d) => walk(join(root, d))),
    ...[join(root, 'README.md')].filter((f) => existsSync(f)),
  ];
  for (const file of files) {
    const text = readFileSync(file, 'utf8').toLowerCase();
    if (terms.some((t) => text.includes(t))) problems.push(`${rel(root, file)}: contains a denylisted term`);
  }
}

export function lintPlugin(rootDir) {
  const root = resolve(rootDir);
  const problems = [];
  lintSkills(root, problems);
  lintAgents(root, problems);
  lintDenylist(root, problems);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = lintPlugin(process.argv[2] ?? '.');
  for (const p of problems) console.log(p);
  process.exit(problems.length ? 1 : 0);
}
