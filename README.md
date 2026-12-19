# Liga da Galera — JSON

Jogo original de futebol entre amigos. O Supabase foi removido. O backend usa **Express**, **Socket.IO** e um arquivo JSON persistente, sem banco externo ou migrations.

## Rodar no computador

Instale Node.js 22 LTS e npm. Clone o repositório privado e, na pasta principal:

```bash
npm install
```

Copie `.env.example` para `.env.local` e preencha o administrador. Exemplo (escolha sua própria senha forte de pelo menos 12 caracteres, não publique o arquivo):

```env
NEXT_PUBLIC_API_URL=http://localhost:4000
PORT=4000
FRONTEND_ORIGIN=http://localhost:3000
DATA_DIR=./data
ADMIN_EMAIL=seu@email.com
ADMIN_PASSWORD=
```

Abra **dois terminais**:

```bash
npm run dev:api
```

```bash
npm run dev
```

Acesse http://localhost:3000. O endpoint de saúde é http://localhost:4000/health. No primeiro início, o backend cria `data/db.json` usando os 18 jogadores de `server/seed.json`, todos com overall zero e posição ND. Reiniciar não recria nem sobrescreve a base. Fotografias são gravadas em `data/images/`.

O painel administrativo fica no ícone de engrenagem. Use o e-mail e a senha de `.env.local`. Não há necessidade de criar conta, configurar Supabase ou passar uma chave de serviço.

## Jogar pela rede local

Configure NEXT_PUBLIC_API_URL e FRONTEND_ORIGIN para o IP/endereço da máquina servidora, não localhost, para clientes externos ao computador. Sirva o Next com `npm run dev -- --hostname 0.0.0.0` e acesse http://IP-DO-PC:3000. Configure o firewall somente para a rede privada, para as portas 3000 e 4000.

## Deploy Render + Vercel

**Backend: Render Web Service**

- Conecte o repositório privado, runtime Node, branch main.
- Build Command: `npm install`.
- Start Command: `npm run start:api`.
- Health Check Path: `/health`.
- Variáveis: `FRONTEND_ORIGIN=https://seu-frontend.vercel.app`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DATA_DIR=/var/data`. O Render fornece PORT.
- Adicione um **Persistent Disk** montado em `/var/data`. A hospedagem gratuita do Render tem filesystem efêmero e pode adormecer; sem disco persistente não é possível garantir a preservação do JSON. Um servidor local permanece a opção gratuita sem esse problema.

**Frontend: Vercel**

- Importe o mesmo repositório, framework Next.js.
- Configure `NEXT_PUBLIC_API_URL=https://seu-backend.onrender.com` antes do build. Não envie ADMIN_PASSWORD ao frontend.
- Não use a Vercel para escrever em db.json. O backend deve manter uma única instância ativa para impedir concorrência entre processos.

Após conectar ambos, compartilhe o endereço da Vercel. Para adicionar novos amigos e dados, use o painel administrativo.

## Como funciona

- O arquivo `db.json` armazena jogadores, sessões com tokens **hasheados**, salas, lances, elencos, partidas e eventos. Não é commitado. O servidor grava uma cópia temporária e substitui o arquivo por rename depois de sincronizar os dados; transações falhas não alteram o estado oficial.
- Uma instância Node recebe todas as alterações de modo síncrono e serializado; o cronômetro roda no backend a cada 500 ms e independe do anfitrião conectado. Não execute duas instâncias usando o mesmo JSON.
- Clientes recebem sinais de atualização em Socket.IO e consultam snapshots da sala pelo HTTP; polling recupera atualizações perdidas. A API valida a sessão e a participação em cada sala. O token de sessão fica no navegador (não os dados oficiais).
- O leilão preserva o preço mínimo de vagas restantes e impede compra duplicada. O simulador utiliza overall, táticas, posição de goleiro e aleatoriedade determinística com seed, incluindo todos os overalls zero.
- As imagens têm limite de 5 MB, tipos JPEG/PNG/WebP e validação inicial de assinatura; não ficam acessíveis por caminho público sem sessão. Não exponha o backend sem HTTPS na internet.
- Para recuperar senha administrativa, altere a variável ADMIN_PASSWORD e reinicie o backend. Não há e-mail de recuperação.

## Backup e restauração

Pare o servidor para copiar a pasta `data/` inteira (JSON e imagens). Guarde a cópia em local privado, pois contém nomes, resultados e tokens hasheados. Para restaurar, substitua pelo backup intacto enquanto o servidor está parado. Nunca sobrescreva um arquivo inválido sem backup. A migração do código não migra informações de um Supabase já usado; caso exista uma base externa com dados editados, será necessário exportá-la e importar no novo formato. Nesta versão não havia projeto Supabase conectado.

## Testes

```bash
npm test
npm run typecheck
npm run build
```

Testes cobrem classificação, orçamento, seed, três participantes, autorização, concorrência de lances, preenchimento sem duplicações, overall zero, persistência e notificação via Socket.IO. O teste HTTP sobe uma instância temporária sem usar seu db.json real. O workflow do GitHub Actions também executa esses comandos.

A aplicação ainda precisa ser testada visualmente em dispositivos e implantada. A migração preserva o núcleo anterior: catálogo, administração básica, sala, chat, leilão, escalação, táticas e liga de turno único. Bots, mata-mata, formato misto, histórico/ranking avançado, CSV, ferramentas avançadas de imagens e todos os eventos pedidos originalmente continuam pendentes. Não cole credenciais no código.

Referência de hospedagem: https://render.com/docs/disks
