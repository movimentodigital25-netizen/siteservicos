// Servidor do site: responde /api/diagnostico e /api/respostas, o robô do Instagram
// (/webhooks/instagram, /r/..., /api/instagram/...); o resto vem da pasta public/
import * as ig from './instagram.js';
const CAMPOS = ['nome','whatsapp','instagram','especialidade','metodo','origem','trava','prioridade','ideia','atendimento','resultado','investimento','periodo'];
let colunasOk = false;
const LONGOS = ['ideia','atendimento','resultado'];
const STATUS = ['novo','contatada','agendada','fechou','não fechou'];
const TABELA = `CREATE TABLE IF NOT EXISTS diagnosticos (id INTEGER PRIMARY KEY AUTOINCREMENT, criado_em TEXT NOT NULL DEFAULT (datetime('now')), nome TEXT, whatsapp TEXT, instagram TEXT, especialidade TEXT, metodo TEXT, origem TEXT, trava TEXT, prioridade TEXT, investimento TEXT, periodo TEXT, status TEXT NOT NULL DEFAULT 'novo')`;

const autorizado = (req, env) => env.ADMIN_KEY && req.headers.get('Authorization') === 'Bearer ' + env.ADMIN_KEY;

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/webhooks/instagram') return ig.webhook(req, env);
    if (pathname.startsWith('/r/')) return ig.redirecionar(req, env);
    if (pathname.startsWith('/api/instagram/')) {
      if (!autorizado(req, env)) return new Response('Não autorizado', { status: 401 });
      if (pathname === '/api/instagram/ativar' && req.method === 'POST') return Response.json(await ig.ativar(env));
      if (pathname === '/api/instagram/contatos' && req.method === 'GET') return Response.json(await ig.contatos(env));
      if (pathname === '/api/instagram/liberar' && req.method === 'POST') { const { igsid } = await req.json(); await ig.liberarRobo(env, String(igsid)); return Response.json({ ok: true }); }
      return new Response('Não encontrado', { status: 404 });
    }
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    await env.DB.prepare(TABELA).run();
    if (!colunasOk) { for (const c of LONGOS) { try { await env.DB.prepare(`ALTER TABLE diagnosticos ADD COLUMN ${c} TEXT`).run(); } catch {} } colunasOk = true; }

    if (pathname === '/api/diagnostico' && req.method === 'POST') {
      let d; try { d = await req.json(); } catch { return new Response('JSON inválido', { status: 400 }); }
      const v = CAMPOS.map(c => String(d[c] ?? '').trim().slice(0, LONGOS.includes(c) ? 4000 : 300));
      if (!v[0] || v[1].replace(/\D/g, '').length < 10) return new Response('Nome e WhatsApp são obrigatórios', { status: 400 });
      await env.DB.prepare(`INSERT INTO diagnosticos (${CAMPOS.join(',')}) VALUES (${CAMPOS.map(() => '?').join(',')})`).bind(...v).run();
      return Response.json({ ok: true });
    }

    if (pathname === '/api/respostas') {
      if (!autorizado(req, env)) return new Response('Não autorizado', { status: 401 });
      if (req.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM diagnosticos ORDER BY id DESC').all();
        return Response.json(results);
      }
      if (req.method === 'PATCH') {
        const { id, status } = await req.json();
        if (!STATUS.includes(status)) return new Response('Status inválido', { status: 400 });
        await env.DB.prepare('UPDATE diagnosticos SET status = ? WHERE id = ?').bind(status, Number(id)).run();
        return Response.json({ ok: true });
      }
    }
    return new Response('Não encontrado', { status: 404 });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(ig.rotina(env));
  }
};
