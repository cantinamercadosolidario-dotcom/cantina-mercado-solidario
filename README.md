# Cantina Mercado Solidário

Aplicação web. O cardápio público abre em `/`. A equipe entra em `/equipe`.

## Configurar o Supabase

1. Crie o projeto no plano Free e rode `supabase/schema.sql` no SQL Editor.
2. Em **Authentication → Users**, crie e confirme o usuário titular. Use o e-mail em `CANTINA_OWNER_EMAIL`.
3. Crie os outros usuários em Authentication e conceda seus perfis em **Administração → Acessos da equipe**. Desabilite o cadastro público de usuários no Supabase, pois clientes pedem sem conta.
4. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `CANTINA_OWNER_EMAIL` como variáveis da hospedagem. Mantenha a chave de serviço restrita ao servidor.

## Publicar

Envie este código para um repositório privado do Mercado Solidário. A configuração do Cloudflare Workers está em `wrangler.jsonc`. Ele serve a pasta `dist/` e encaminha as rotas da API para o Supabase. É possível publicar integrando o repositório no Cloudflare ou usando `npx wrangler deploy` depois de autenticar e configurar os segredos. Para um ambiente local, copie `.env.example` para `.dev.vars`, preencha com as credenciais de um projeto de teste e execute `npx wrangler dev`. A configuração Vercel está em `vercel.json` para projetos elegíveis ao plano escolhido.

## Conferir o primeiro caixa

- Cadastre os produtos e abra um caixa com o perfil de gestão.
- Em um celular sem login, abra o cardápio e envie um pedido de teste.
- Em outro aparelho, entre como voluntário, feche a comanda e conclua a entrega.
- Confirme que o voluntário não acessa backups ou dados financeiros e que o cliente não recebe os dados de outras comandas.
- Na gestão, feche o caixa, confira o relatório, baixe uma cópia de backup e teste a restauração em um projeto separado.
- Só então imprima o QR code do endereço público exibido em **Operação → Caixa**.

O banco mantém uma cópia anterior à primeira atualização de cada dia, com retenção de 30 dias para as cópias diárias. Baixe cópias regularmente em Administração e guarde-as fora da hospedagem. As contas da equipe são administradas separadamente em Supabase Auth. Os dados da demo podem ser importados a partir do navegador em que foram utilizados.
