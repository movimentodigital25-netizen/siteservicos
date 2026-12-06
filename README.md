# Site Movimento Digital

- public/: site (index.html), formulário (diagnostico.html), painel (admin.html), imagens
- src/worker.js: recebe as respostas e guarda no banco D1 "diagnosticos" (criado sozinho no primeiro deploy; a tabela também é criada sozinha)
- wrangler.jsonc: configuração do Worker

## Publicar (Cloudflare > Workers & Pages > Create application > From Git repository > GitHub > siteservicos)
Deixe os comandos padrão (deploy: npx wrangler deploy). Depois do primeiro deploy:
Settings > Variables and Secrets > Add > Secret, nome ADMIN_KEY, valor = senha do painel.
Domínio: Settings > Domains & Routes > Add > Custom domain.

Painel: /admin.html
