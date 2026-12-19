# Liga da Galera

Futebol entre amigos. Agora **tudo roda no mesmo servidor**: interface, API, Socket.IO e db.json. Sem Vercel ou Supabase.

## Rodar
1. `npm install`
2. Copie `.env.example` para `.env.local` e defina ADMIN_EMAIL e ADMIN_PASSWORD (12+ caracteres).
3. `npm run dev`
4. Abra http://localhost:3000.

## Render
- Web Service, branch main.
- Build: `npm install && npm run build`
- Start: `npm start`
- Variáveis: ADMIN_EMAIL e ADMIN_PASSWORD.
- Grava automaticamente em `data/db.json`. Para preservar dados, use disco persistente em /var/data e DATA_DIR=/var/data.

## Pendências
Bots, mata-mata e detalhes avançados.
