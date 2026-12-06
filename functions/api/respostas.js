// Lista e atualiza respostas. Protegido pela senha ADMIN_KEY (variável de ambiente no Cloudflare)
const ok = (request, env) => env.ADMIN_KEY && request.headers.get('Authorization') === 'Bearer ' + env.ADMIN_KEY;

export async function onRequestGet({ request, env }) {
  if (!ok(request, env)) return new Response('Não autorizado', { status: 401 });
  const { results } = await env.DB.prepare('SELECT * FROM diagnosticos ORDER BY id DESC').all();
  return Response.json(results);
}

export async function onRequestPatch({ request, env }) {
  if (!ok(request, env)) return new Response('Não autorizado', { status: 401 });
  const { id, status } = await request.json();
  if (!['novo','contatada','agendada','fechou','não fechou'].includes(status)) return new Response('Status inválido', { status: 400 });
  await env.DB.prepare('UPDATE diagnosticos SET status = ? WHERE id = ?').bind(status, Number(id)).run();
  return Response.json({ ok: true });
}
