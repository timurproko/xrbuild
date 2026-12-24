// Decides whether a push to main may skip the heavy CI jobs: its tree must equal the tree of a pull request run whose
// CI required passed with every heavy job run. Any lookup failure runs everything.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SHARDS = 6;
// The job names exactly as ci.yml reports them; a rename here must come with the workflow change.
export const HEAVY_JOBS = ['Node tests', ...Array.from({ length: SHARDS }, (_, index) => `Node tests (control-panel ${index + 1}/${SHARDS})`), 'Embedded public boundaries'];

export function passedEveryHeavyJob(jobs) {
  const conclusions = new Map(jobs.map(job => [job.name, job.conclusion]));
  if (conclusions.get('CI required') !== 'success') return false;
  return HEAVY_JOBS.every(name => conclusions.get(name) === 'success');
}

// Candidates are the pull request runs on the merged head, newest first. A run without its tested tree is not
// evidence and is passed over; the first run that qualifies decides, and only an equal tree skips.
export function selectSkipRun(headTree, candidates) {
  for (const run of candidates) {
    if (!passedEveryHeavyJob(run.jobs())) continue;
    const tree = run.tree();
    if (tree === null) continue;
    return tree === headTree ? run.id : null;
  }
  return null;
}

export function outputsFor(runId) {
  if (runId === null) return { node: 'true', embedded: 'true' };
  return { node: 'false', embedded: 'false', tree_run: String(runId) };
}

function gh(args) {
  return JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function downloadTree(repo, runId, runTemp) {
  const dir = join(runTemp, `tested-tree-${runId}`);
  mkdirSync(dir, { recursive: true });
  try {
    execFileSync('gh', ['run', 'download', String(runId), '-R', repo, '-n', 'tested-tree', '-D', dir], { stdio: 'pipe' });
  } catch {
    return null;
  }
  const file = join(dir, 'tested-tree.txt');
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
}

function lookup({ repo, sha, headTree, runTemp }) {
  const pull = gh([`repos/${repo}/commits/${sha}/pulls`]).find(candidate => candidate.merged_at && candidate.base?.ref === 'main');
  if (!pull) throw new Error(`no merged pull request for ${sha}`);
  const runs = gh([`repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&status=completed&head_sha=${pull.head.sha}&per_page=30`]).workflow_runs;
  const candidates = runs.map(run => ({
    id: run.id,
    jobs: () => gh([`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`]).jobs,
    tree: () => downloadTree(repo, run.id, runTemp),
  }));
  return selectSkipRun(headTree, candidates);
}

export function decide(env = process.env) {
  let outputs;
  try {
    const headTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
    const runId = lookup({ repo: env.GITHUB_REPOSITORY, sha: env.GITHUB_SHA, headTree, runTemp: env.RUNNER_TEMP });
    outputs = outputsFor(runId);
    console.log(runId === null ? 'no tested tree matches: running every job' : `tree passed in run ${runId}`);
  } catch (error) {
    console.log(`::warning::tested-tree lookup failed, running every job: ${error.message}`);
    outputs = outputsFor(null);
  }
  if (env.GITHUB_OUTPUT) for (const [name, value] of Object.entries(outputs)) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
  return outputs;
}

if (process.argv[2] === 'decide') decide();
