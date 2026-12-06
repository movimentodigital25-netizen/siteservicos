// Recebe as respostas do formulário e guarda no banco D1 (binding: DB)
const CAMPOS = ['nome','whatsapp','instagram','especialidade','metodo','origem','trava','prioridade','investimento','periodo'];

export async function onRequestPost({ request, env }) {
  let d;
  try { d = await request.json(); } catch { return new Response('JSON inválido', { status: 400 }); }
  const v = CAMPOS.map(c => String(d[c] ?? '').trim().slice(0, 300));
  if (!v[0] || v[1].replace(/\D/g, '').length < 10) return new Response('Nome e WhatsApp são obrigatórios', { status: 400 });
  await env.DB.prepare(`INSERT INTO diagnosticos (${CAMPOS.join(',')}) VALUES (${CAMPOS.map(() => '?').join(',')})`).bind(...v).run();
  return Response.json({ ok: true });
}
