# Site Movimento Digital: como publicar com o formulário

Arquivos: index.html (site), diagnostico.html (formulário), admin.html (painel de respostas),
functions/api/ (servidor do formulário), schema.sql (tabela do banco), img/.

## Passo a passo no Cloudflare (uma vez só)
1. Suba esta pasta num repositório no GitHub.
2. Cloudflare > Workers & Pages > Create > Pages > conecte o repositório. Build: nenhum. Pasta de saída: / (raiz).
3. Cloudflare > Storage & Databases > D1 > Create database, nome: diagnosticos.
   Abra o banco > Console > cole o conteúdo de schema.sql > Execute.
4. No projeto Pages > Settings > Bindings > Add > D1 database: nome da variável DB, banco diagnosticos.
5. Settings > Variables and Secrets > Add: ADMIN_KEY (tipo Secret) = a senha do painel.
6. Faça um novo deploy (Deployments > Retry deployment).
7. Custom domains: ligue o domínio da agência.

## Como usar
- Formulário: seudominio.com.br/diagnostico.html
- Painel: seudominio.com.br/admin.html (pede a senha ADMIN_KEY). Lá dá para buscar, filtrar,
  marcar status (novo, contatada, agendada, fechou, não fechou), clicar no WhatsApp e baixar planilha.
