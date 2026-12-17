/**
 * Cloudflare Worker — Bot-hosting 续期定时触发器
 *
 * 作用：按 cron 定时向 GitHub Actions API 发起 workflow_dispatch，逐个分支(acc1~acc5)触发 renew.yml。
 * 与仓库内的 dispatch-all.yml 互为兜底，两者留一个即可。
 *
 * 需要配置的环境变量（wrangler secret put / 面板变量）：
 *   GITHUB_TOKEN  GitHub classic token，勾选 repo + workflow（或 fine-grained: Actions 读写 + Contents 读）
 *   REPO          仓库全名，例如 nslooks/Renew-Bothosting（也可以写在 wrangler.toml 的 [vars]）
 *   BRANCHES      空格分隔的分支列表，默认 "acc1 acc2 acc3 acc4 acc5"
 *   WORKFLOW      工作流文件名，默认 renew.yml
 *   TG_BOT_TOKEN  可选，派发失败时告警
 *   TG_CHAT_ID    可选，派发失败时告警
 *
 * 手动触发：GET /run?token=MANUAL_TOKEN（MANUAL_TOKEN 为可选变量，不配则 /run 关闭）
 */

const DEFAULT_BRANCHES = ['acc1', 'acc2', 'acc3', 'acc4', 'acc5'];

function branches(env) {
  const raw = (env.BRANCHES || '').trim();
  if (!raw) return DEFAULT_BRANCHES;
  return raw.split(/[\s,]+/).filter(Boolean);
}

async function tg(env, text) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TG_CHAT_ID, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    console.log('tg error:', e.message);
  }
}

async function dispatch(env, ref) {
  const repo = env.REPO;
  const workflow = env.WORKFLOW || 'renew.yml';
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'renew-bothosting-cf-worker',
        },
        body: JSON.stringify({ ref, inputs: { trigger: 'Cloudflare' } }),
      });
      if (res.status === 204) return { ref, ok: true, status: 204, attempt };
      const body = (await res.text()).slice(0, 200);
      console.log(`dispatch ${ref} attempt ${attempt} -> ${res.status} ${body}`);
      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 422) {
        return { ref, ok: false, status: res.status, body };
      }
    } catch (e) {
      console.log(`dispatch ${ref} attempt ${attempt} threw: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  return { ref, ok: false, status: 0, body: 'retries exhausted' };
}

async function runAll(env) {
  const list = branches(env);
  const results = [];
  for (const ref of list) {
    const r = await dispatch(env, ref);
    console.log('result', JSON.stringify(r));
    results.push(r);
    await new Promise((r2) => setTimeout(r2, 1000));
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    await tg(
      env,
      `⚠️ Bot-hosting 派发异常\n仓库: ${env.REPO}\n失败分支: ${failed
        .map((f) => `${f.ref}(${f.status})`)
        .join(', ')}\n成功: ${results.filter((r) => r.ok).map((r) => r.ref).join(', ') || '无'}`
    );
  }
  return { ok: failed.length === 0, results };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAll(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.MANUAL_TOKEN || url.searchParams.get('token') !== env.MANUAL_TOKEN) {
      return new Response('Forbidden', { status: 403 });
    }
    if (url.pathname !== '/run') return new Response('Not Found', { status: 404 });
    const out = await runAll(env);
    return new Response(JSON.stringify(out, null, 2), {
      status: out.ok ? 200 : 207,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  },
};
