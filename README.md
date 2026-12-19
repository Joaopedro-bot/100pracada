# Liga da Galera

Jogo de leilão de futebol para amigos.

## O que rolou
- Supabase removido. Agora: Next.js + Express + Socket.IO + JSON.
- Os 18 jogadores começam com overall 0.
- Salas, leilões, elencos, partidas e fotos ficam em `data/`.
- `data/db.json` é gerado automaticamente no primeiro início.

## Rodar
1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha ADMIN_EMAIL e ADMIN_PASSWORD (12+ caracteres).
3. Terminal 1: `npm run dev:api`
4. Terminal 2: `npm run dev`
5. Abra http://localhost:3000.

## Hospedar
Render: `npm run start:api`, disco persistente em /var/data, DATA_DIR=/var/data, FRONTEND_ORIGIN com URL do frontend e credenciais admin.
Vercel: NEXT_PUBLIC_API_URL com URL do Render.
Sem disco persistente, os dados podem ser perdidos.

## Pendências
Bots, mata-mata, formato misto e funcionalidades avançadas. Testes: `npm test`, `npm run typecheck`, `npm run build`.
