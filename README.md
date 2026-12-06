# Site Movimento Digital

- public/: site (index.html), formulário (diagnostico.html), painel (admin.html), imagens
- src/worker.js: recebe as respostas e guarda no banco D1 "diagnosticos" (criado sozinho no primeiro deploy; a tabela também é criada sozinha)
- wrangler.jsonc: configuração do Worker

## Publicar (Cloudflare > Workers & Pages > Create application > From Git repository > GitHub > siteservicos)
Deixe os comandos padrão (deploy: npx wrangler deploy). Depois do primeiro deploy:
Settings > Variables and Secrets > Add > Secret, nome ADMIN_KEY, valor = senha do painel.
Domínio: Settings > Domains & Routes > Add > Custom domain.

Painel: /admin.html

## Robô do Instagram (src/instagram.js)
Responde sozinho no direct do @movimentodigitalmaterno, sem ManyChat:
- comentário com "Raio-X" → resposta no post + PDF no direct (arquivo em public/materiais/raio-x.pdf)
- comentário com "IA MATERNA" → resposta no post + direct com o diagnóstico
- palavras no direct ou story (QUERO, APP, SECRETÁRIA, SITE, RAIO-X, preço, prazo...) → resposta pronta
- primeira mensagem → menu; "Falar com a Tati" → WhatsApp e o robô pausa 24 h
- quando a Tati responde à mão, o robô pausa 24 h naquela conversa
- lembrete único 20 h depois para quem não abriu o diagnóstico (cron de hora em hora)
- o token da Meta é renovado sozinho a cada 7 dias
Painel: /instagram.html (mesma senha do /admin.html).

Secrets no Cloudflare (Settings > Variables and Secrets > Add > Secret):
- IG_TOKEN: token do Instagram gerado no app da Meta
- IG_APP_SECRET: "Instagram app secret" do app da Meta
- IG_VERIFY_TOKEN: uma palavra qualquer, a mesma digitada no campo Verify token da Meta
Webhook na Meta: https://ia.movimentodigitalmaterno.com.br/webhooks/instagram (campos comments, messages, messaging_postbacks).
Depois, no painel /instagram.html, clique em "Ativar o robô no Instagram".
