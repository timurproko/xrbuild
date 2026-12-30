#!/usr/bin/env node
// Pre-push gate: the commits a push publishes name people only by GitHub no-reply addresses
// (docs/confidentiality.md, "Commit addresses"). Its messages name commits and fields, never an address, so a
// refusal copied into a log or a public thread publishes nothing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Commits authored before this instant predate the rule; they stay as they are and do not hold a push. */
export const RULE_SINCE = Date.parse('2026-12-30T12:00:00Z');

const NO_REPLY = /^[^\s@<>]+@users\.noreply\.github\.com$/i;
// GitHub's own committer on commits made in its web interface.
const GITHUB_WEB = 'noreply@github.com';
const ZERO = /^0+$/;
const TRAILER = /^[A-Za-z][A-Za-z0-9-]*:[^\n]*<([^<>\s]+@[^<>\s]+)>/gm;

export const isNoReply = (address) => NO_REPLY.test(address) || address.toLowerCase() === GITHUB_WEB;

/** The `<local ref> <local oid> <remote ref> <remote oid>` lines git gives a pre-push hook. */
export function parseUpdates(text) {
  return text.split(/\r?\n/).filter((line) => line.trim()).map((line) => {
    const [localRef, localOid, remoteRef, remoteOid] = line.trim().split(/\s+/);
    if (!localOid || !remoteOid) throw new Error('Unreadable push description');
    return { localRef, localOid, remoteRef, remoteOid };
  });
}

const git = (repo, args) => execFileSync('git', ['-C', repo, ...args], {
  encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
});

function known(repo, oid) {
  try { git(repo, ['cat-file', '-e', `${oid}^{commit}`]); return true; } catch { return false; }
}

/**
 * The commits the push would add to `remote` that break the rule, each with the fields that do: author,
 * committer, or a trailer such as Co-authored-by. Commits the remote already has are not read again.
 */
export function refusedCommits(repo, remote, updates, { since = RULE_SINCE } = {}) {
  const tips = updates.filter((u) => !ZERO.test(u.localOid)).map((u) => u.localOid);
  if (!tips.length) return [];
  const had = updates.filter((u) => !ZERO.test(u.remoteOid) && known(repo, u.remoteOid)).map((u) => `^${u.remoteOid}`);
  const log = git(repo, ['log', '-z', '--format=%H%x00%at%x00%ae%x00%ce%x00%B', ...tips, ...had, '--not', `--remotes=${remote}`, '--']);
  const fields = log.split('\0');
  const refused = [];
  for (let i = 0; i + 4 < fields.length; i += 5) {
    const [commit, authored, author, committer, message] = fields.slice(i, i + 5);
    if (Number(authored) * 1000 < since) continue;
    const broken = [];
    if (!isNoReply(author)) broken.push('author');
    if (!isNoReply(committer)) broken.push('committer');
    if ([...message.matchAll(TRAILER)].some(([, address]) => !isNoReply(address))) broken.push('trailer');
    if (broken.length) refused.push({ commit: commit.trim(), fields: broken });
  }
  return refused;
}

export function refusal(refused) {
  return [
    'Push refused: these commits name someone by an address that is not a GitHub no-reply address',
    '(docs/confidentiality.md, "Commit addresses"):',
    ...refused.map(({ commit, fields }) => `  ${commit.slice(0, 12)} ${fields.join(', ')}`),
    'Use your no-reply address, <id>+<login>@users.noreply.github.com, shown under Emails in your GitHub settings:',
    '  git config user.email <id>+<login>@users.noreply.github.com',
    'GIT_AUTHOR_EMAIL and GIT_COMMITTER_EMAIL, where set, win over that setting. Then rewrite those commits,',
    'for example with git rebase --exec "git commit --amend --no-edit --reset-author" <base>, and fix any trailer.',
  ].join('\n');
}

function main(argv) {
  const remote = argv[0] || 'origin';
  try {
    const refused = refusedCommits(process.cwd(), remote, parseUpdates(fs.readFileSync(0, 'utf8')));
    if (!refused.length) return 0;
    console.error(refusal(refused));
  } catch {
    // Git's own errors can quote private paths; the gate fails closed without repeating them.
    console.error('Push refused: the commit address check could not read the commits being pushed.');
  }
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
