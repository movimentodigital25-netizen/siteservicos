// Robô do direct do Instagram da agência (sem ManyChat).
// Recebe os avisos da Meta em /webhooks/instagram, responde comentários e DMs,
// manda o lembrete de 20 h pelo cron e renova o token sozinho.

const BASE = 'https://graph.instagram.com';
const BASE_FB = 'https://graph.facebook.com';
const IG_ID = '17841400095420627'; // @movimentodigitalmaterno
// token do login do Instagram começa com "IG"; token do login unificado/Facebook vai pelo graph.facebook.com
const base = (env, tk) => env.IG_API_BASE || (String(tk || '').startsWith('IG') ? BASE : BASE_FB);
const SITE = 'https://ia.movimentodigitalmaterno.com.br';
const WHATSAPP = 'https://wa.me/5516999751735';
const HORA = 3600 * 1000;
const PDF_RAIOX = SITE + '/materiais/raio-x.pdf'; 

const TABELAS = [
  `CREATE TABLE IF NOT EXISTS ig_contatos (igsid TEXT PRIMARY KEY, username TEXT, nome TEXT, area TEXT, origem TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')), ultima_msg_em INTEGER, bot_em INTEGER, link_enviado_em INTEGER,
    clicou_em INTEGER, lembrete_em INTEGER, pausado_ate INTEGER, precisa_humano INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS ig_config (chave TEXT PRIMARY KEY, valor TEXT, atualizado_em INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ig_eventos (id TEXT PRIMARY KEY, em INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ig_log (id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER, assinatura_ok INTEGER, corpo TEXT)`
];
const COLUNAS_NOVAS = ['raiox_convite_em INTEGER', 'raiox_em INTEGER', 'raiox_check_em INTEGER', 'servico TEXT', 'etapa TEXT'];
let colunasOk = false;
export const prepararTabelas = async env => {
  await env.DB.batch(TABELAS.map(t => env.DB.prepare(t)));
  if (colunasOk) return;
  for (const col of COLUNAS_NOVAS) await env.DB.prepare(`ALTER TABLE ig_contatos ADD COLUMN ${col}`).run().catch(() => {});
  colunasOk = true;
};

// ---------- textos (os mesmos do documento de automações) ----------
const sortear = a => a[Math.floor(Math.random() * a.length)];
const RESPOSTAS_PUBLICAS = ['Te mandei no direct 💬', 'Corre no direct que te mandei!', 'Mandei lá, olha seu direct 😉'];
const ola = c => `Oii${c?.nome ? ', ' + c.nome : ''}!`;

// Textos no jeito da Tati: conversa de WhatsApp, curto, com "tá?", "sabe?", "pra"
const T = {
  // comentou IA MATERNA: vai direto o diagnóstico
  iaMaterna: (c, link) => `${ola(c)} Vi seu comentário 😊\nPra eu entender como a IA Materna pode ajudar no seu negócio materno-infantil, preciso conhecer um pouquinho mais de você. Responde esse diagnóstico rapidinho, leva uns 2 minutos:\n${link}\nDepois que responder, me manda aqui a palavra RESPONDI, pra eu saber, tá?`,
  diagnostico: 'Aqui tá, ó 👇\nPra eu conhecer um pouquinho mais de você e ser certeira no que te indicar, responde esse diagnóstico. Leva uns 2 minutinhos.\nDepois que responder, me manda aqui a palavra RESPONDI, tá?',
  respondi: 'Perfeito, anotei aqui que você já respondeu! Já já eu entro em contato com você 🤍',
  area: 'Ótimo! Antes, me conta uma coisa: qual a sua área?\nÉ só responder com o número 👇\n\n1️⃣ Sono\n2️⃣ Amamentação\n3️⃣ Pediatria\n4️⃣ Fono\n5️⃣ Educação parental\n6️⃣ Outra',
  areaOk: 'Anotei aqui! Obrigada 🤍',
  app: 'Perfeito! Vou te explicar um pouquinho sobre ele. O app é o seu método no celular da mãe, sabe? Seu conteúdo, sua rotina e o acompanhamento, tudo com a sua marca, lá na App Store e no Google Play. Fica pronto em uns 20 dias.',
  secretaria: 'Perfeito! Vou te explicar um pouquinho sobre ela. A secretária de IA atende as mães no seu WhatsApp, do jeitinho que você fala. Ela tira dúvida, explica os seus serviços e já agenda a consulta sozinha.',
  site: 'Perfeito! Vou te explicar um pouquinho. Com o site e o Google, a mãe que procura a sua especialidade na sua cidade te acha, e já chega sabendo como você trabalha.',
  gestao: 'Perfeito! Vou te explicar um pouquinho. A gestão do Instagram aqui faz parte de um sistema maior, sabe? Conteúdo que faz a mãe te querer, conversa que vira agenda e cliente que te indica. A gente já entregou conteúdo com mais de 1 milhão de alcance pra clientes do nicho.',
  pedeDiagnostico: 'Se faz sentido pra você, clica aqui embaixo e responde o diagnóstico (uns 2 minutinhos). Assim que terminar, volta aqui e me manda RESPONDI, tá?',
  boasVindas: c => `${ola(c)} Aqui é a Tati, da Movimento Digital 😊\nMe conta, o que você veio buscar? É só responder com o número 👇\n\n1️⃣ App com o seu método\n2️⃣ Secretária de IA\n3️⃣ Site e Google\n4️⃣ Gestão de Instagram\n5️⃣ Falar com a Tati`,
  humano: 'Combinado! Eu mesma te respondo aqui, tá? Se for mais fácil pra você, me chama no WhatsApp:',
  padrao: 'Recebi! Te respondo aqui assim que eu pegar o celular, tá? 😊',
  preco: 'Depende do que faz sentido pro seu momento, mas pra você ter uma ideia: diagnóstico a partir de R$ 497, secretária de IA a partir de R$ 2.500 de implantação + R$ 397/mês, app a partir de R$ 5.000 e site com Google a partir de R$ 2.500.\nO diagnóstico me mostra qual combinação resolve o seu caso, aí eu te passo certinho.',
  prazo: 'O app fica pronto em uns 20 dias depois que o seu conteúdo chega pra gente. Secretária e site são mais rápidos, e eu te passo o prazo certinho depois do diagnóstico.',
  comoFunciona: 'Funciona assim: a gente organiza o seu atendimento em 5 etapas, desde a mãe te descobrir até ela te indicar pra outra mãe. Cada serviço cuida de uma parte, e você escolhe por onde começar.',
  pagamento: 'Dá pra pagar no Pix, no cartão, parcelado ou com entrada + parcelas. Eu monto a proposta junto com você, tá?',
  outraArea: 'Nosso foco é o materno-infantil, mas a gente atende outras áreas também, sim! Me conta do seu negócio que eu te falo.',
  cases: 'Já entregamos apps como o "Mãe, e agora?" e o "Meu Prematuro", que tão lá nas lojas, e hoje são mais de 20 clientes ativas no nicho. Os feedbacks delas tão no destaque do perfil, dá uma olhada!',
  // Raio-X é isca do post: convite -> PDF -> no dia seguinte pergunta se abriu
  raioXConvite: c => `Oiê${c?.nome ? ', ' + c.nome : ''}! Vi que você comentou Raio-X aqui no meu perfil 😊\nClica no botão abaixo pra receber o PDF e fazer a MUSE trabalhar pra você 👇`,
  raioXConviteTexto: c => `Oiê${c?.nome ? ', ' + c.nome : ''}! Vi que você comentou Raio-X aqui no meu perfil 😊\nMe responde PDF aqui que eu te mando o material, pra fazer a MUSE trabalhar pra você 👇`,
  raioXPdf: 'Aqui tá o seu Raio-X 👇\nLá dentro tem tudo que você precisa fazer, tá?',
  raioXCheck: c => `${ola(c)} E aí, conseguiu abrir o PDF do Raio-X?`,
  raioXSim: 'Que ótimo! 🤍 E aí, como foi o resultado? Me conta aqui',
  raioXNao: 'Sem problema! Tá aqui de novo, é só clicar em Abrir o PDF 👇\nSe não abrir, me fala aqui que eu te ajudo, tá?',
  lembrete: c => `${c.nome || 'Oii'}, passando aqui rapidinho! O link do diagnóstico continua aqui pra você. São uns 2 minutinhos, e depois é só me mandar RESPONDI aqui, tá?`
};

const AREAS = ['Sono', 'Amamentação', 'Pediatria', 'Fono', 'Educação parental', 'Outra'];
const MENU = [['1. App', 'APP'], ['2. Secretária de IA', 'SECRETARIA'], ['3. Site e Google', 'SITE'], ['4. Gestão Instagram', 'GESTAO'], ['5. Falar com a Tati', 'HUMANO']];
const MENU_AREAS = AREAS.map((a, i) => [`${i + 1}. ${a}`.slice(0, 20), 'AREA_' + a]);
const SERVICOS = ['APP', 'SECRETARIA', 'SITE', 'GESTAO'];
const EXPLICA = { APP: T.app, SECRETARIA: T.secretaria, SITE: T.site, GESTAO: T.gestao };

// a pessoa respondeu só com o número do menu que está aberto
function numeroDoMenu(c, texto) {
  const t = normalizar(texto);
  if (c.etapa === 'AREA') { const a = AREAS.find(x => normalizar(x) === t); if (a) return 'AREA_' + a; }
  const m = t.match(/^([1-9])(?:[\s.)!-].*)?$/);
  if (!m) return null;
  const n = Number(m[1]) - 1;
  if (c.etapa === 'AREA') return AREAS[n] ? 'AREA_' + AREAS[n] : null;
  if (c.etapa === 'MENU') return MENU[n]?.[1] || null;
  return null;
}

// ---------- palavras-chave ----------
const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const tem = (t, ...palavras) => palavras.some(p => new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(t));
const comentarioIA = t => tem(t, 'ia materna', 'iamaterna', 'ia');
const pediuRaioX = t => tem(t, 'raio-x', 'raio x', 'raiox', 'raio');

function intencao(texto) {
  const t = normalizar(texto);
  if (!t) return null;
  if (pediuRaioX(t) || tem(t, 'pdf', 'quero o pdf')) return 'RAIOX';
  if (tem(t, 'respondi', 'ja respondi', 'respondido', 'preenchi', 'terminei', 'fiz o diagnostico')) return 'RESPONDI';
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
  if (tem(t, 'falar com a tati', 'falar com voce', 'humano', 'atendente', 'ja sou cliente')) return 'HUMANO';
  // só um cumprimento ("oi", "oii", "olá", "bom dia", "menu"): mostra o menu de novo
  const SAUDACAO = '(o+i+e*|ola+|oie+|opa|hey|hello|menu|inicio|bom dia|boa tarde|boa noite|tudo bem|td bem|tati|tatiana|tudo bom|como vai)';
  if (new RegExp(`^${SAUDACAO}([\\s!?.,:)]+${SAUDACAO})*[\\s!?.,:)]*$`).test(t)) return 'MENU';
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
  const tk = await token(env);
  const r = await fetch(base(env, tk) + '/v23.0' + caminho, {
    method,
    headers: { Authorization: 'Bearer ' + tk, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) console.log('Erro Meta', caminho, r.status, JSON.stringify(dados));
  return { ok: r.ok, dados };
}

async function enviar(env, igsid, message) {
  await env.DB.prepare('UPDATE ig_contatos SET bot_em = ? WHERE igsid = ?').bind(Date.now(), igsid).run();
  return meta(env, `/${IG_ID}/messages`, { method: 'POST', body: { recipient: { id: igsid }, message } });
}
const texto = (env, igsid, text) => enviar(env, igsid, { text });
const comOpcoes = (env, igsid, text, opcoes) =>
  enviar(env, igsid, { text, quick_replies: opcoes.map(([titulo, payload]) => ({ content_type: 'text', title: titulo, payload })) });
const comBotao = (env, igsid, title, subtitle, botao, url) =>
  enviar(env, igsid, { attachment: { type: 'template', payload: { template_type: 'generic', elements: [{ title, subtitle, buttons: [{ type: 'web_url', url, title: botao }] }] } } });

async function assinaturaValida(req, corpo, env) {
  if (!env.IG_APP_SECRET) return false;
  const recebida = (req.headers.get('X-Hub-Signature-256') || '').replace('sha256=', '');
  for (const segredo of String(env.IG_APP_SECRET).split(',').map(x => x.trim()).filter(Boolean)) {
    const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo));
    const hex = [...new Uint8Array(assinatura)].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hex === recebida) return true;
  }
  console.log('Assinatura do webhook não confere');
  return false;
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
  await comBotao(env, c.igsid, 'Diagnóstico IA Materna', 'Uns 2 minutinhos', 'Fazer o diagnóstico', linkDiagnostico(c.igsid));
  await marcar(env, c.igsid, { link_enviado_em: Date.now() });
}

async function mostrarMenu(env, c) {
  await marcar(env, c.igsid, { etapa: 'MENU' });
  return comOpcoes(env, c.igsid, T.boasVindas(c), MENU);
}

async function mandarRaioX(env, c) {
  await texto(env, c.igsid, T.raioXPdf);
  await comBotao(env, c.igsid, 'Raio-X', 'Seu material em PDF', 'Abrir o PDF', PDF_RAIOX);
  await marcar(env, c.igsid, { raiox_em: Date.now(), raiox_check_em: null });
}

async function passarParaTati(env, c) {
  await texto(env, c.igsid, T.humano);
  await comBotao(env, c.igsid, 'WhatsApp da Tati', 'Movimento Digital', 'Chamar no WhatsApp', WHATSAPP);
  await marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 24 * HORA });
}

async function responder(env, c, acao, novo) {
  switch (acao) {
    case 'DIAGNOSTICO': return mandarDiagnostico(env, c);
    case 'RAIOX': case 'RAIOX_PDF': return mandarRaioX(env, c);
    case 'RAIOX_SIM': await texto(env, c.igsid, T.raioXSim); return marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 72 * HORA });
    case 'RAIOX_NAO':
      await texto(env, c.igsid, T.raioXNao);
      await comBotao(env, c.igsid, 'Raio-X', 'Seu material em PDF', 'Abrir o PDF', PDF_RAIOX);
      return marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 72 * HORA });
    case 'RESPONDI': await texto(env, c.igsid, T.respondi); return marcar(env, c.igsid, { precisa_humano: 1, pausado_ate: Date.now() + 72 * HORA });
    case 'APP': case 'SECRETARIA': case 'SITE': case 'GESTAO':
      await marcar(env, c.igsid, { servico: acao, etapa: 'AREA' });
      return comOpcoes(env, c.igsid, T.area, MENU_AREAS);
    case 'PRECO': return mandarDiagnostico(env, c, T.preco);
    case 'PRAZO': return mandarDiagnostico(env, c, T.prazo);
    case 'COMO': return comOpcoes(env, c.igsid, T.comoFunciona, [['Quero ver a minha', 'DIAGNOSTICO']]);
    case 'CASES': return mandarDiagnostico(env, c, T.cases);
    case 'PAGAMENTO': await texto(env, c.igsid, T.pagamento); return passarParaTati(env, c);
    case 'OUTRA_AREA': await texto(env, c.igsid, T.outraArea); return passarParaTati(env, c);
    case 'HUMANO': return passarParaTati(env, c);
    case 'MENU': return mostrarMenu(env, c);
  }
  if (acao?.startsWith('AREA_')) {
    const area = acao.slice(5);
    if (AREAS.includes(area)) {
      await marcar(env, c.igsid, { area, etapa: null });
      const servico = SERVICOS.includes(c.servico) ? c.servico : null;
      return servico ? mandarDiagnostico(env, c, EXPLICA[servico] + '\n\n' + T.pedeDiagnostico) : mandarDiagnostico(env, c);
    }
  }
  if (novo) return mostrarMenu(env, c);
}

// a pessoa já tinha conversa no direct antes desta mensagem? (contato de antes do robô)
async function jaConversava(env, igsid) {
  for (const dono of [IG_ID, 'me']) {
    const { ok, dados } = await meta(env, `/${dono}/conversations?platform=instagram&user_id=${igsid}&fields=messages.limit(3){id}`);
    if (ok) return (dados.data?.[0]?.messages?.data?.length || 0) > 1;
  }
  return false; // não deu pra saber: trata como primeira conversa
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
  const privado = message => meta(env, `/${IG_ID}/messages`, { method: 'POST', body: { recipient: { comment_id: v.id }, message } });
  if (raioX) {
    // tenta com o botão; se a Meta não aceitar botão na resposta privada, vai só o texto
    const r = await privado({ text: T.raioXConvite(c), quick_replies: [{ content_type: 'text', title: 'Quero o PDF', payload: 'RAIOX_PDF' }] });
    if (!r.ok) await privado({ text: T.raioXConviteTexto(c) });
    await marcar(env, c.igsid, { raiox_convite_em: Date.now() });
  } else {
    await privado({ text: T.iaMaterna(c, linkDiagnostico(c.igsid)) });
    await marcar(env, c.igsid, { link_enviado_em: Date.now() });
  }
}

async function aoReceberMensagem(env, m, meuId) {
  const agora = Date.now();
  // mensagem enviada pelo perfil: se não foi o robô, a Tati assumiu a conversa
  if (m.message?.is_echo) {
    const destino = m.recipient?.id;
    const c = destino && await env.DB.prepare('SELECT bot_em FROM ig_contatos WHERE igsid = ?').bind(destino).first();
    if (c && (!c.bot_em || agora - c.bot_em > 15000)) await marcar(env, destino, { pausado_ate: agora + 7 * 24 * HORA });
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
  // conversa com a Tati: o robô fica quieto, mas os botões que o próprio robô mandou continuam funcionando
  if (c.pausado_ate && c.pausado_ate > agora && !escolha) return;
  // quem já conversava com a Tati antes do robô não é "novo", mesmo sem estar na tabela
  const primeiraConversa = novo && !(await jaConversava(env, igsid));
  if (novo && !primeiraConversa) await marcar(env, igsid, { etapa: 'VETERANO' });
  const texto_ = m.message?.text;
  // conversa de quem já é conhecida: o robô só entra se a pessoa usar um botão/número do menu que ele acabou de mandar,
  // ou mandar RESPONDI / pedir o PDF. Fora isso, fica quieto e deixa a conversa com a Tati.
  const emFluxo = ['MENU', 'AREA'].includes(c.etapa) && c.bot_em && agora - c.bot_em < 24 * HORA;
  let acao = escolha || numeroDoMenu(c, texto_);
  if (!acao) {
    const i = intencao(texto_);
    if (primeiraConversa) acao = i;
    else if (['RESPONDI', 'RAIOX'].includes(i)) acao = i;
    else if (emFluxo && i && i !== 'MENU') acao = i;
  }
  if (!acao && !primeiraConversa) return;
  await responder(env, c, acao, primeiraConversa);
}

export async function webhook(req, env) {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.IG_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.IG_VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get('hub.challenge')) : new Response('Não autorizado', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Método não aceito', { status: 405 });
  const corpo = await req.text();
  await prepararTabelas(env);
  const assinaturaOk = await assinaturaValida(req, corpo, env);
  // diário dos avisos da Meta (guarda 7 dias), pra enxergar o que chega
  // diagnóstico sem expor a chave: só se veio o cabeçalho e o tamanho de cada chave configurada
  const diag = JSON.stringify({ cabecalho: !!req.headers.get('X-Hub-Signature-256'), tamanhos: String(env.IG_APP_SECRET || '').split(',').map(x => x.trim().length) });
  await env.DB.prepare('INSERT INTO ig_log (em, assinatura_ok, corpo) VALUES (?, ?, ?)').bind(Date.now(), assinaturaOk ? 1 : 0, (assinaturaOk ? '' : diag + ' ') + corpo.slice(0, 2000)).run().catch(() => {});
  if (!assinaturaOk) return new Response('Assinatura inválida', { status: 401 });
  let dados; try { dados = JSON.parse(corpo); } catch { return new Response('ok'); }
  for (const e of dados.entry || []) {
    const meuId = e.id;
    for (const ch of e.changes || []) {
      if (ch.field === 'comments') await aoComentar(env, ch.value, meuId).catch(err => console.log('comentário', err));
      // alguns avisos de mensagem chegam no formato "changes"
      if ((ch.field === 'messages' || ch.field === 'messaging_postbacks') && ch.value?.sender) await aoReceberMensagem(env, ch.value, meuId).catch(err => console.log('mensagem', err));
    }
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
    await comBotao(env, c.igsid, 'Diagnóstico IA Materna', 'Uns 2 minutinhos', 'Fazer o diagnóstico', linkDiagnostico(c.igsid));
  }
  // Raio-X: umas 22 h depois do PDF, pergunta se conseguiu abrir (a Meta só deixa mandar até 24 h depois da última mensagem da pessoa)
  const raiox = await env.DB.prepare(
    `SELECT * FROM ig_contatos WHERE raiox_em < ? AND raiox_em > ? AND raiox_check_em IS NULL AND (pausado_ate IS NULL OR pausado_ate < ?)`
  ).bind(agora - 22 * HORA, agora - 23.5 * HORA, agora).all();
  for (const c of raiox.results) {
    await marcar(env, c.igsid, { raiox_check_em: agora });
    await comOpcoes(env, c.igsid, T.raioXCheck(c), [['Sim', 'RAIOX_SIM'], ['Não', 'RAIOX_NAO']]);
  }
  // o token dura 60 dias; renova a cada 7
  const renovado = Number(await env.DB.prepare("SELECT atualizado_em FROM ig_config WHERE chave = 'token'").first('atualizado_em')) || 0;
  const tk = await token(env);
  if (tk && tk.startsWith('IG') && agora - renovado > 7 * 24 * HORA) {
    const r = await fetch(`${env.IG_API_BASE || BASE}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(await token(env))}`);
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.access_token) await salvarConfig(env, 'token', d.access_token);
    else console.log('Falha ao renovar token', JSON.stringify(d));
  }
  await env.DB.prepare('DELETE FROM ig_eventos WHERE em < ?').bind(agora - 7 * 24 * HORA).run();
  await env.DB.prepare('DELETE FROM ig_log WHERE em < ?').bind(agora - 7 * 24 * HORA).run().catch(() => {});
}

// /api/instagram/ativar (painel): liga os avisos da Meta e os botões fixos do direct
export async function ativar(env) {
  await prepararTabelas(env);
  const perfil = await meta(env, `/${IG_ID}?fields=username`);
  const avisos = await meta(env, `/${IG_ID}/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks`, { method: 'POST' });
  const botoes = await meta(env, `/${IG_ID}/messenger_profile`, {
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
