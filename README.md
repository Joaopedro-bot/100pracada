# Liga da Galera

Projeto **original**, em português, para criar salas privadas, leiloar jogadores com moeda virtual, organizar equipes e disputar um campeonato. Nenhum código, imagem ou banco de dados de terceiros foi copiado. O nome é provisório e pode ser alterado no layout.

## Versão 0.1 — núcleo inicial

- Catálogo de 18 jogadores, overall 0, posição ND, UUID e seed idempotente.
- Autenticação anônima e reconexão com a sessão Supabase; administração por e-mail e senha e função protegida.
- Gerenciamento básico de jogadores, alteração de nota e posição, desativação lógica e imagem privada.
- Salas privadas com convite, chat, prontidão e limites ajustáveis.
- Banco controla lances, orçamento e prazos com RPCs e bloqueio por sala. O Cron encerra lotes independentemente de clientes conectados; há preenchimento final pelo mínimo.
- Escalação e táticas; liga de turno único, eventos e placar progressivos, classificação determinística.
- Realtime mais atualização periódica para recuperar eventos perdidos.

## Instalação

1. Node.js 22 LTS e npm. Clone este repositório privado e execute `npm install`.
2. Crie um projeto Supabase. Em Authentication → Providers, habilite Anonymous Sign-Ins e Email. Configure captcha/rate limits antes de expor publicamente.
3. Abra o SQL Editor e execute **na ordem** `supabase/migrations/202612190001_core.sql`, `supabase/migrations/202612190002_cron.sql` e `supabase/seed.sql`. Não repita migrations já aplicadas. O seed pode ser executado novamente sem alterar jogadores editados.
4. Em Integrations → Cron, confirme o job `liga-da-galera-tick`, que deve executar a cada segundo. A extensão pg_cron precisa suportar intervalos em segundos. Confira os logs de execução:
   ```sql
   select * from cron.job_run_details order by start_time desc limit 10;
   ```
5. Copie `.env.example` para `.env.local` e preencha a URL e a **publishable key** (não use service_role). Em Auth → URL Configuration, configure seu endereço autorizado para recuperação de senha.

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
6. Rode `npm run dev` e abra http://localhost:3000.
7. Em Authentication → Users, adicione o usuário administrativo com e-mail e senha próprios, copie o UUID e execute pelo SQL Editor (substitua o UUID):
   ```sql
   insert into public.user_roles (user_id, role)
   values ('UUID-DA-CONTA-ADMINISTRADORA', 'admin')
   on conflict (user_id) do nothing;
   ```
   Não compartilhe a chave privilegiada ou a senha. Acesse Administração no menu do jogo. Use apenas fotos e nomes autorizados.

## Testes e implantação

- `npm test` testa funções puras de reserva de orçamento e classificação.
- `npm run typecheck` e `npm run build` verificam a compilação.
- Para validar o sistema real: abra três perfis de navegador independentes, entre na mesma sala, teste lances simultâneos, deixe o host desconectar, verifique o cron e o preenchimento sem duplicações, monte equipes com overall zero e finalize a liga. Faça chamadas diretas inválidas ao banco com um usuário comum e confirme que RLS bloqueia escrita e leitura de outras salas.
- Na Vercel, importe o repositório privado, selecione Next.js e configure as duas variáveis de ambiente públicas. O Cron fica no Supabase. Verifique o domínio autorizado no Supabase. Para backup, use backups do projeto e exportação periódica do banco.
- Se o cron não avançar, verifique os logs; se o catálogo ficar vazio, confirme seed, Auth anônimo e RLS; se sincronização falhar, confira publicação Supabase Realtime e a sessão anônima.

## Estado e limitações

O ambiente de terminal não permitiu executar npm nem um banco PostgreSQL local durante esta entrega. Assim, esta versão é **código inicial não validado de ponta a ponta**; não deve ser tratada como implantação pronta. O processamento de leilão e a simulação estão implementados em SQL, mas exigem Supabase real e testes de concorrência/RLS.

Ainda não estão implementados todos os requisitos da visão completa: bots, torneios mata-mata/mistos, estatísticas históricas completas e ranking, gerenciamento avançado de salas, transferir liderança, importação/exportação CSV, edição em massa, configurações globais, recorte/compressão e validação de conteúdo de imagem, alteração de senha via fluxo completo de recuperação, formação tática avançada, substituições, pênaltis e outros eventos, teste E2E com três sessões. O motor inicial tem eventos discretos de finalização, defesa e gol e usa overall e tática; o calendário é pontos corridos e cada jogo dura 60 s. A ordem do elenco é editável, mas a adequação posicional ainda não afeta o motor. O schema utiliza um conjunto relacional menor em vez de todas as tabelas propostas; os lotes preservam snapshots e os resultados são persistidos.

## Segurança

Não há dinheiro real. RLS limita leitura de salas a membros e escrita por RPCs. Storage privado limita alteração a admins. A publicação de fotos, apelidos e nomes deve ser autorizada. Mantenha o código de convite em sigilo e o repositório privado. Sessões anônimas persistem no navegador, mas limpar o armazenamento do navegador pode perder a identidade.

Documentação oficial: https://supabase.com/docs/guides/auth/auth-anonymous · https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/cron
