# Cantina Mercado Solidário

Aplicação web. O cardápio público abre em `/`. A equipe entra em `/equipe`.

## Configurar o Supabase

1. Crie o projeto no plano Free e rode `supabase/schema.sql` no SQL Editor.
2. Em **Authentication → Users**, crie e confirme o usuário titular. Use o e-mail em `CANTINA_OWNER_EMAIL`.
3. Crie os outros usuários em Authentication e conceda seus perfis em **Administração → Acessos da equipe**. Desabilite o cadastro público de usuários no Supabase, pois clientes pedem sem conta.
4. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `CANTINA_OWNER_EMAIL` como variáveis da hospedagem. Mantenha a chave de serviço restrita ao servidor.

## Publicar

1. Envie este código para um repositório privado do Mercado Solidário no GitHub.
2. Na Vercel, use **Add New → Project** e importe o repositório. A pasta `dist/` serve o app e a pasta `api/` contém a função de servidor.
3. Coloque as quatro variáveis de ambiente em **Settings → Environment Variables**, faça o deploy e abra `/equipe` para entrar como titular.
4. Use o endereço `vercel.app` do projeto no primeiro teste. Um domínio próprio é opcional.

## Conferir o primeiro caixa

- Cadastre os produtos e abra um caixa com o perfil de gestão.
- Em um celular sem login, abra o cardápio e envie um pedido de teste.
- Em outro aparelho, entre como voluntário, feche a comanda e conclua a entrega.
- Confirme que o voluntário não acessa backups ou dados financeiros e que o cliente não recebe os dados de outras comandas.
- Na gestão, feche o caixa, confira o relatório, baixe uma cópia de backup e teste a restauração em um projeto separado.
- Só então imprima o QR code do endereço público exibido em **Operação → Caixa**.

O banco mantém uma cópia anterior à primeira atualização de cada dia, com retenção de 30 dias para as cópias diárias. Baixe cópias regularmente em Administração e guarde-as fora da hospedagem. As contas da equipe são administradas separadamente em Supabase Auth. Se os dados da demo precisarem entrar em produção, exporte-os da origem da demo e importe o arquivo na Administração. Dados salvos no navegador ficam associados ao endereço que os criou.
