/**
 * Cron → GitHub workflow_dispatch (SEO plan 1.11). Each cron expression
 * starts one data job; the schedules mirror the jobs' own GitHub schedules.
 */

/** Cron expression (as in wrangler.jsonc) → workflow file. */
export const SCHEDULE = {
  '7 * * * *': 'catalogs.yml',
  '41 * * * *': 'mirror.yml',
};

export function workflowFor(cron) {
  return SCHEDULE[cron] ?? null;
}

/** Starts a workflow run; throws unless GitHub accepts it (204). */
export async function dispatch(workflow, env, fetchImpl = fetch) {
  if (!env.GITHUB_DISPATCH_TOKEN) throw new Error('GITHUB_DISPATCH_TOKEN is not set');
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${workflow}/dispatches`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'responder-brief-cron',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: env.GITHUB_REF || 'main' }),
  });
  if (res.status !== 204) {
    const body = (await res.text()).slice(0, 300);
    throw new Error(`dispatch ${workflow} → ${res.status}: ${body}`);
  }
}

export default {
  async scheduled(event, env) {
    const workflow = workflowFor(event.cron);
    if (!workflow) {
      console.warn(`no workflow for cron "${event.cron}"`);
      return;
    }
    await dispatch(workflow, env);
    console.log(`dispatched ${workflow} (${event.cron})`);
  },
};
