// Robô do direct do Instagram da agência (sem ManyChat).
// Recebe os avisos da Meta em /webhooks/instagram, responde comentários e DMs,
// manda o lembrete de 20 h pelo cron e renova o token sozinho.

const BASE = 'https://graph.instagram.com';
const API = env => (env.IG_API_BASE || BASE) + '/v23.0'; // IG_API_BASE só para testes locais
const SITE = 'https://ia.movimentodigitalmaterno.com.br';
const WHATSAPP = 'https://wa.me/5516999751735';
const HORA = 3600 * 1000;
const PDF_RAIOX = SITE + '/materiais/raio-x.pdf'; // trocar o arquivo em public/materiais/ quando a Tati mandar o PDF

const TABELAS = [
  `CREATE TABLE IF NOT EXISTS ig_contatos (igsid TEXT PRIMARY KEY, username TEXT, nome TEXT, area TEXT, origem TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')), ultima_msg_em INTEGER, bot_em INTEGER, link_enviado_em INTEGER,
    clicou_em INTEGER, lembrete_em INTEGER, pausado_ate INTEGER, precisa_humano INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS ig_config (chave TEXT PRIMARY KEY, valor TEXT, atualizado_em INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ig_eventos (id TEXT PRIMARY KEY, em INTEGER)`
];
export const prepararTabelas = env => env.DB.batch(TABELAS.map(t => env.DB.prepare(t)));

// ---------- textos (os mesmos do documento de automações) ----------
const sortear = a => a[Math.floor(Math.random() * a.length)];
const RESPOSTAS_PUBLICAS = ['Te mandei no direct 💬', 'Acabei de te enviar, confere lá na DM.', 'Mandei pra você! Olha o direct.'];
const ola = c => `Oi${c?.nome ? ', ' + c.nome : ''}!`;

const T = {
  abertura: c => `${ola(c)} Aqui é a Tati, da Movimento Digital.\nQue bom que você chegou até aqui. A metodologia IA Materna organiza o seu atendimento em 5 etapas: desejo, conversa, venda, cuidado e indicação. Tudo com o seu método no centro.\nQuer ver em qual etapa o seu negócio está hoje? Me responde QUERO aqui que eu te mando.`,
  diagnostico: 'Perfeito. Separei um diagnóstico rápido, com 10 perguntas, que leva uns 3 minutos.\nCom as suas respostas, eu te mostro o que já está funcionando e o próximo passo que mais faz sentido para o seu momento: secretária de IA, app com o seu método ou site.',
  area: 'E só pra eu te conhecer melhor: qual é a sua área?',
  areaOk: 'Anotado! Obrigada 🤍',
  app: c => `${ola(c)} O app coloca o seu método no celular da mãe: conteúdo, rotina e acompanhamento com a sua marca, publicado na App Store e no Google Play. Fica pronto em cerca de 20 dias.\nPra eu te dizer se o app é o melhor próximo passo pra você, começa pelo diagnóstico.`,
  secretaria: c => `${ola(c)} A secretária de IA responde as mães no WhatsApp com o seu jeito de falar, tira dúvidas, explica seus serviços e entrega pra você só quem está pronta pra agendar.\nO diagnóstico mostra como ela encaixaria no seu atendimento hoje.`,
  site: c => `${ola(c)} O site com Google faz a mãe que pesquisa pela sua especialidade na sua cidade te encontrar e já chegar sabendo como você trabalha.\nComeça pelo diagnóstico que eu te mostro o caminho.`,
  gestao: 'A gestão de redes hoje faz parte de um sistema maior: conteúdo que gera desejo, conversa que vira agenda e cliente que indica. A gente já entregou conteúdo com mais de 1 milhão de alcance para clientes do nicho.\nO diagnóstico mostra onde o seu Instagram entra nesse sistema.',
  boasVindas: c => `${ola(c)} Aqui é a Movimento Digital. Há 5 anos a gente estrutura o marketing de profissionais do materno-infantil, e hoje coloca o método delas no celular da mãe.\nMe conta o que você veio buscar:`,
  humano: 'Combinado! Vou te passar pra Tati. Ela responde por aqui em até 1 dia útil, ou, se preferir, no WhatsApp:',
  padrao: 'Recebi! A Tati te responde por aqui em até 1 dia útil.',
  preco: 'O investimento depende do que faz sentido pro seu momento. Pra ter uma referência: diagnóstico a partir de R$ 497, secretária de IA a partir de R$ 2.500 de implantação + R$ 397/mês, app a partir de R$ 5.000 e site com Google a partir de R$ 2.500. O diagnóstico mostra qual combinação resolve o seu caso.',
  prazo: 'O app fica pronto em cerca de 20 dias depois que o seu conteúdo chega pra gente. A secretária de IA e o site têm prazos menores, que eu te passo depois do diagnóstico.',
  comoFunciona: 'A metodologia IA Materna organiza o seu atendimento em 5 etapas: desejo, conversa, venda, cuidado e indicação. Cada serviço cuida de uma delas, e você escolhe por onde começar.',
  pagamento: 'Dá pra pagar no Pix, no cartão, parcelado ou com entrada + parcelas. A Tati monta a proposta com você.',
  outraArea: 'O nosso foco é o materno-infantil, mas também atendemos empresas de outras áreas. Me conta o seu negócio que eu te direciono.',
  cases: 'Já entregamos apps como o "Mãe, e agora?" e o "Meu Prematuro", publicados nas lojas, e temos mais de 20 clientes ativas no nicho. Os resultados estão no destaque Feedback do perfil.',
  raioX: c => `${ola(c)} Aqui está o seu Raio-X 👇\n${PDF_RAIOX}\nQuando terminar de ler, me conta aqui qual ponto você quer colocar em prática primeiro.`,
  lembrete: c => `${c.nome || 'Oi'}, uma coisa que vejo muito em profissionais ${c.area && c.area !== 'Outra' ? 'de ' + c.area.toLowerCase() : 'do materno-infantil'}: o método já é bom, o que falta é ele chegar na mãe do jeito certo, na hora certa. O diagnóstico mostra exatamente onde ajustar.\nLeva 3 minutos.`
};

const AREAS = ['Sono', 'Amamentação', 'Pediatria', 'Fono', 'Outra'];
const MENU = [['App', 'APP'], ['Secretária de IA', 'SECRETARIA'], ['Site e Google', 'SITE'], ['Gestão de Instagram', 'GESTAO'], ['Falar com a Tati', 'HUMANO']];

// ---------- palavras-chave ----------
const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const tem = (t, ...palavras) => palavras.some(p => new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(t));
const comentarioIA = t => tem(t, 'ia materna', 'iamaterna', 'ia');
const pediuRaioX = t => tem(t, 'raio-x', 'raio x', 'raiox', 'raio');

function intencao(texto) {
  const t = normalizar(texto);
  if (!t) return null;
  if (pediuRaioX(t)) return 'RAIOX';
  if (tem(t, 'ia materna', 'iamaterna', 'quero', 'quero ver', 'diagnostico')) return 'DIAGNOSTICO';
  if (tem(t, 'app', 'aplicativo')) return 'APP';
  if (tem(t, 'secretaria', 'secretaria de ia')) return 'SECRETARIA';
  if (tem(t, 'site', 'google')) return 'SITE';
  if (tem(t, 'preco', 'precos', 'valor', 'valores', 'quanto custa', 'investimento')) return 'PRECO';
  if (tem(t, 'prazo', 'quanto tempo', 'demora')) return 'PRAZO';
  if (tem(t, 'parcela', 'parcelado', 'parcelar', 'pix', 'cartao', 'pagamento')) return 'PAGAMENTO';
  if (tem(t, 'como funciona', 'o que e', 'ia')) return 'COMO';
  if (tem(t, 'so materno', 'outra area', 'outro nicho')) return 'OUTRA_AREA';
  if (tem(t, 'exemplo', 'exemplos', 'case', 'cases', 'cliente', 'clientes')) return 'CASES';
  if (tem(t, 'falar com a tati', 'tati', 'humano', 'atendente', 'ja sou cliente')) return 'HUMANO';
  return null;
}

// ---------- Meta ----------
async function config(env, chave) {
  const r = await env.DB.prepare('SELECT valor FROM ig_config WHERE chave = ?').bind(chave).first();
  return r?.valor ?? null;
}
const salvarConfig = (env, chave, valor) =>
  env.DB.prepare('INSERT INTO ig_config (chave, valor, atualizado_em) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em')
    .bind(chave, valor, Date.now()).run();
const token = async env => (await config(env, 'token')) || env.IG_TOKEN;

async function meta(env, caminho, { method = 'GET', body } = {}) {
  const r = await fetch(API(env) + caminho, {
    method,
    headers: { Authorization: 'Bearer ' + await token(env), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) console.log('Erro Meta', caminho, r.status, JSON.stringify(dados));
  return { ok: r.ok, dados };
}

async function enviar(env, igsid, message) {
  await env.DB.prepare('UPDATE ig_contatos SET bot_em = ? WHERE igsid = ?').bind(Date.now(), igsid).run();
  return meta(env, '/me/messages', { method: 'POST', body: { recipient: { id: igsid }, message } });
}
const texto = (env, igsid, text) => enviar(env, igsid, { text });
const comOpcoes = (env, igsid, text, opcoes) =>
  enviar(env, igsid, { text, quick_replies: opcoes.map(([titulo, payload]) => ({ content_type: 'text', title: titulo, payload })) });
const comBotao = (env, igsid, title, subtitle, botao, url) =>
  enviar(env, igsid, { attachment: { type: 'template', payload: { template_type: 'generic', elements: [{ title, subtitle, buttons: [{ type: 'web_url', url, title: botao }] }] } } });

async function assinaturaValida(req, corpo, env) {
  if (!env.IG_APP_SECRET) return false;
  const recebida = (req.headers.get('X-Hub-Signature-256') || '').replace('sha256=', '');
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.IG_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo));
  const hex = [...new Uint8Array(assinatura)].map(b => b.toString(16).padStart(2, '0')).join('');
  return hex.length === recebida.length && hex === recebida;
}

// ---------- contatos ----------
async function contato(env, igsid, extra = {}) {
  let c = await env.DB.prepare('SELECT * FROM ig_contatos WHERE igsid = ?').bind(igsid).first();
  const novo = !c;
  if (novo) {
    await env.DB.prepare('INSERT INTO ig_contatos (igsid, username, origem) VALUES (?, ?, ?)').bind(igsid, extra.username || null, extra.origem || null).run();
    c = { igsid, username: extra.username || null };
  }
  if (!c.nome) {
    const { ok, dados } = await meta(env, `/${igsid}?fields=name,username`);
    if (ok) {
      c.nome = (dados.name || '').split(' ')[0] || null;
      c.username = dados.username || c.username;
      await env.DB.prepare('UPDATE ig_contatos SET nome = ?, username = ? WHERE igsid = ?').bind(c.nome, c.username, igsid).run();
    }
  }
  return { c, novo };
}
const marcar = (env, igsid, campos) => {
  const k = Object.keys(campos);
  return env.DB.prepare(`UPDATE ig_contatos SET ${k.map(x => x + ' = ?').join(', ')} WHERE igsid = ?`).bind(...k.map(x => campos[x]), igsid).run();
};

// link rastreado: conta o clique e leva ao formulário
const linkDiagnostico = igsid => `${SITE}/r/${encodeURIComponent(igsid)}`;

async function mandarDiagnostico(env, c, introducao = T.diagnostico) {
  await texto(env, c.igsid, introducao);
  await comBotao(env, c.igsid, 'Diagnóstico IA Materna', '10 perguntas, uns 3 minutos', 'Fazer o diagnóstico', linkDiagnostico(c.igsid));
  await marcar(env, c.igsid, { link_enviado_em: Date.now() });
  if (!c.area) await comOpcoes(env, c.igsid, T.area, AREAS.map(a => [a, 'AREA_' + a]));
}

async function passarParaTati(env, c) {
  await texto(env, c.igsid, T.humano);
  await comBotao(env, c.igsid, 'WhatsApp da Tati', 'Movimento Digital', 'Chamar no WhatsApp', WHATSAPP);
  await marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 24 * HORA });
}

async function responder(env, c, acao, novo) {
  switch (acao) {
    case 'DIAGNOSTICO': return mandarDiagnostico(env, c);
    case 'RAIOX': return comBotao(env, c.igsid, 'Raio-X', 'Seu material em PDF', 'Abrir o PDF', PDF_RAIOX);
    case 'APP': return mandarDiagnostico(env, c, T.app(c));
    case 'SECRETARIA': return mandarDiagnostico(env, c, T.secretaria(c));
    case 'SITE': return mandarDiagnostico(env, c, T.site(c));
    case 'GESTAO': return mandarDiagnostico(env, c, T.gestao);
    case 'PRECO': return mandarDiagnostico(env, c, T.preco);
    case 'PRAZO': return mandarDiagnostico(env, c, T.prazo);
    case 'COMO': return comOpcoes(env, c.igsid, T.comoFunciona, [['Quero ver minha etapa', 'DIAGNOSTICO']]);
    case 'CASES': return mandarDiagnostico(env, c, T.cases);
    case 'PAGAMENTO': await texto(env, c.igsid, T.pagamento); return passarParaTati(env, c);
    case 'OUTRA_AREA': await texto(env, c.igsid, T.outraArea); return passarParaTati(env, c);
    case 'HUMANO': return passarParaTati(env, c);
  }
  if (acao?.startsWith('AREA_')) {
    const area = acao.slice(5);
    if (AREAS.includes(area)) { await marcar(env, c.igsid, { area }); return texto(env, c.igsid, T.areaOk); }
  }
  if (novo) return comOpcoes(env, c.igsid, T.boasVindas(c), MENU);
  await texto(env, c.igsid, T.padrao);
  return marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 24 * HORA });
}

// ---------- eventos ----------
async function primeiraVez(env, id) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO ig_eventos (id, em) VALUES (?, ?)').bind(id, Date.now()).run();
  return r.meta.changes > 0;
}

async function aoComentar(env, v, meuId) {
  if (!v?.id || !v.from?.id || v.from.id === meuId || v.parent_id) return; // ignora o próprio perfil e respostas
  const t = normalizar(v.text);
  const raioX = pediuRaioX(t);
  if ((!raioX && !comentarioIA(t)) || !await primeiraVez(env, 'c' + v.id)) return;
  await meta(env, `/${v.id}/replies`, { method: 'POST', body: { message: sortear(RESPOSTAS_PUBLICAS) } });
  const { c } = await contato(env, v.from.id, { username: v.from.username, origem: raioX ? 'comentário Raio-X' : 'comentário IA MATERNA' });
  await marcar(env, c.igsid, { bot_em: Date.now() });
  await meta(env, '/me/messages', { method: 'POST', body: { recipient: { comment_id: v.id }, message: { text: raioX ? T.raioX(c) : T.abertura(c) } } });
}

async function aoReceberMensagem(env, m, meuId) {
  const agora = Date.now();
  // mensagem enviada pelo perfil: se não foi o robô, a Tati assumiu a conversa
  if (m.message?.is_echo) {
    const destino = m.recipient?.id;
    const c = destino && await env.DB.prepare('SELECT bot_em FROM ig_contatos WHERE igsid = ?').bind(destino).first();
    if (c && (!c.bot_em || agora - c.bot_em > 15000)) await marcar(env, destino, { pausado_ate: agora + 24 * HORA });
    return;
  }
  const igsid = m.sender?.id;
  if (!igsid || igsid === meuId) return;
  const id = m.message?.mid || m.postback?.mid || `${igsid}-${m.timestamp}`;
  if (!await primeiraVez(env, 'm' + id)) return;
  if (m.read || m.reaction || m.message?.is_deleted) return;

  const { c, novo } = await contato(env, igsid, { origem: m.message?.reply_to?.story ? 'story' : 'direct' });
  await marcar(env, igsid, { ultima_msg_em: agora });
  const escolha = m.message?.quick_reply?.payload || m.postback?.payload || null;
  if (escolha === 'HUMANO') return passarParaTati(env, c);
  if (c.pausado_ate && c.pausado_ate > agora) return; // conversa com a Tati: o robô fica quieto
  const acao = escolha || intencao(m.message?.text);
  if (!acao && !novo && !m.message?.text) return; // figurinha, áudio, foto: deixa para a Tati
  await responder(env, c, acao, novo);
}

export async function webhook(req, env) {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.IG_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.IG_VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get('hub.challenge')) : new Response('Não autorizado', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Método não aceito', { status: 405 });
  const corpo = await req.text();
  if (!await assinaturaValida(req, corpo, env)) return new Response('Assinatura inválida', { status: 401 });
  let dados; try { dados = JSON.parse(corpo); } catch { return new Response('ok'); }
  await prepararTabelas(env);
  for (const e of dados.entry || []) {
    const meuId = e.id;
    for (const ch of e.changes || []) if (ch.field === 'comments') await aoComentar(env, ch.value, meuId).catch(err => console.log('comentário', err));
    for (const m of e.messaging || []) await aoReceberMensagem(env, m, meuId).catch(err => console.log('mensagem', err));
  }
  return new Response('ok');
}

// /r/<igsid>: registra o clique e abre o formulário
export async function redirecionar(req, env) {
  const igsid = decodeURIComponent(new URL(req.url).pathname.slice(3));
  if (igsid) {
    await prepararTabelas(env);
    await env.DB.prepare('UPDATE ig_contatos SET clicou_em = COALESCE(clicou_em, ?) WHERE igsid = ?').bind(Date.now(), igsid).run();
  }
  return Response.redirect(`${SITE}/diagnostico?origem=instagram`, 302);
}

// cron de hora em hora: lembrete de 20 h e renovação do token
export async function rotina(env) {
  await prepararTabelas(env);
  const agora = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT * FROM ig_contatos WHERE link_enviado_em < ? AND clicou_em IS NULL AND lembrete_em IS NULL
     AND ultima_msg_em > ? AND (pausado_ate IS NULL OR pausado_ate < ?)`
  ).bind(agora - 20 * HORA, agora - 23 * HORA, agora).all();
  for (const c of results) {
    await marcar(env, c.igsid, { lembrete_em: agora });
    await texto(env, c.igsid, T.lembrete(c));
    await comBotao(env, c.igsid, 'Diagnóstico IA Materna', '10 perguntas, uns 3 minutos', 'Fazer o diagnóstico', linkDiagnostico(c.igsid));
  }
  // o token dura 60 dias; renova a cada 7
  const renovado = Number(await env.DB.prepare("SELECT atualizado_em FROM ig_config WHERE chave = 'token'").first('atualizado_em')) || 0;
  if (await token(env) && agora - renovado > 7 * 24 * HORA) {
    const r = await fetch(`${env.IG_API_BASE || BASE}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(await token(env))}`);
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.access_token) await salvarConfig(env, 'token', d.access_token);
    else console.log('Falha ao renovar token', JSON.stringify(d));
  }
  await env.DB.prepare('DELETE FROM ig_eventos WHERE em < ?').bind(agora - 7 * 24 * HORA).run();
}

// /api/instagram/ativar (painel): liga os avisos da Meta e os botões fixos do direct
export async function ativar(env) {
  await prepararTabelas(env);
  const perfil = await meta(env, '/me?fields=user_id,username');
  const avisos = await meta(env, '/me/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks', { method: 'POST' });
  const botoes = await meta(env, '/me/messenger_profile', {
    method: 'POST',
    body: { platform: 'instagram', ice_breakers: [{ locale: 'default', call_to_actions: [
      { question: 'Quero um app com o meu método', payload: 'APP' },
      { question: 'Quero uma secretária de IA', payload: 'SECRETARIA' },
      { question: 'Quero fazer o diagnóstico', payload: 'DIAGNOSTICO' },
      { question: 'Já sou cliente', payload: 'HUMANO' }
    ] }] }
  });
  return { perfil: perfil.dados, avisos: avisos.ok, botoes: botoes.ok, detalhes: { avisos: avisos.dados, botoes: botoes.dados } };
}

export async function contatos(env) {
  await prepararTabelas(env);
  const { results } = await env.DB.prepare('SELECT * FROM ig_contatos ORDER BY COALESCE(ultima_msg_em, 0) DESC, criado_em DESC LIMIT 500').all();
  return results;
}
export const liberarRobo = (env, igsid) => marcar(env, igsid, { pausado_ate: null, precisa_humano: 0 });
