import { execFileSync } from 'node:child_process';
import ts from 'typescript';

const ALLOWED =
  /^(\/\/|\/\*+)\s*(why:|@type|oxlint-|eslint-|prettier-ignore|@ts-)/;

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const addedLines = (file) => {
  const lines = new Set();
  const diff = git('diff', '--cached', '-U0', '--', file);
  for (const [, start, count = '1'] of diff.matchAll(
    /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm,
  )) {
    for (let i = 0; i < Number(count); i++) lines.add(Number(start) + i);
  }
  return lines;
};

const commentsOf = (source) => {
  const ranges = new Map();
  const visit = (node) => {
    for (const range of [
      ...(ts.getLeadingCommentRanges(source.text, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
    ]) {
      ranges.set(range.pos, range);
    }
    node.getChildren(source).forEach(visit);
  };
  visit(source);
  return [...ranges.values()].sort((a, b) => a.pos - b.pos);
};

const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
  .split('\0')
  .filter((file) => /\.(ts|js|mjs|cjs)$/.test(file));

const violations = [];
for (const file of files) {
  const added = addedLines(file);
  const source = ts.createSourceFile(
    file,
    git('show', `:${file}`),
    ts.ScriptTarget.Latest,
    true,
  );
  const lineOf = (pos) => source.getLineAndCharacterOfPosition(pos).line + 1;

  let allowedUntil = 0;
  for (const { pos, end } of commentsOf(source)) {
    const text = source.text.slice(pos, end);
    const first = lineOf(pos);
    const last = lineOf(end);
    if (ALLOWED.test(text) || first === allowedUntil + 1) {
      allowedUntil = last;
      continue;
    }
    for (let line = first; line <= last; line++) {
      if (added.has(line)) {
        violations.push(
          `${file}:${line}  ${text.split('\n')[line - first].trim()}`,
        );
        break;
      }
    }
  }
}

if (violations.length > 0) {
  console.error(
    'New comments are not allowed. Remove them, or start the block with "// why:" when the code cannot say it:\n',
  );
  console.error(violations.join('\n'));
  process.exit(1);
}
