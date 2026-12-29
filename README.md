<p align="center">
  <img src="./public/images/logo_small.svg" alt="OpenMonetis Logo" height="80" />
</p>

<p align="center">
  Projeto pessoal de gestão financeira. Self-hosted, manual e open source.
</p>

> **⚠️ Nota:** o OpenMonetis não está sendo encerrado, mas o desenvolvimento deve reduzir para quase zero daqui em diante. O app já cobre minhas demandas atuais de gerenciamento financeiro, então novas mudanças tendem a ser pontuais: correções, ajustes necessários e pequenas melhorias quando fizerem bastante sentido para meu uso.

> **Não há versão online hospedada.** Você precisa clonar o repositório e rodar localmente ou no seu próprio servidor.

[![Version](https://img.shields.io/badge/version-2.8.0-blue?style=flat-square)](CHANGELOG.md)
[![Next.js](https://img.shields.io/badge/Next.js-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-blue?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-blue?style=flat-square&logo=docker)](https://www.docker.com/)
[![App Android](https://img.shields.io/badge/App-Android-3DDC84?style=flat-square&logo=android)](android/README.md)
[![License](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-orange?style=flat-square&logo=creative-commons)](LICENSE)
[![Sponsor](https://img.shields.io/badge/Sponsor-❤️-ea4aaa?style=flat-square&logo=github-sponsors)](https://github.com/sponsors/felipegcoutinho)

---

<p align="center">
  <img src="./public/images/dashboard-preview-light.png" alt="Dashboard Preview" width="800" />
</p>

---

## 📖 Índice

- [Sobre o Projeto](#-sobre-o-projeto)
- [Como rodar o OpenMonetis](#-como-rodar-o-openmonetis)
  - [Perfil 1 — Usar](#perfil-1--usar-self-hosting)
  - [Perfil 2 — Desenvolver](#perfil-2--desenvolver)
- [Scripts Disponíveis](#-scripts-disponíveis)
- [Docker](#-docker)
- [Backup](#-backup)
- [Storage S3 Compatível](#-storage-s3-compatível)
- [App Android](#-app-android)
- [Claude via MCP](#-claude-via-mcp)
- [Variáveis de Ambiente](#-variáveis-de-ambiente)
- [Design System](#-design-system)
- [Arquitetura](#-arquitetura)
- [Contribuindo](#-contribuindo)
- [Apoie o Projeto](#-apoie-o-projeto)
- [Star History](#-star-history)
- [Licença](#-licença)

---

## 🎯 Sobre o Projeto

**OpenMonetis** é um projeto pessoal de gestão financeira que criei para organizar minhas próprias finanças. Cansei de usar planilhas desorganizadas e aplicativos que não fazem exatamente o que preciso, então decidi construir algo do jeito que funciona pra mim.

A ideia é simples: ter um lugar onde consigo ver todas as minhas contas, cartões, gastos e receitas de forma clara. Se isso for útil pra você também, fique à vontade para usar e contribuir.

> 💡 **Licença Não-Comercial:** Este projeto é gratuito para uso pessoal, mas não pode ser usado comercialmente. Veja mais detalhes na seção [Licença](#-licença).

### ⚠️ Avisos importantes

**1. Não há versão hospedada online** — Este projeto é self-hosted. Você precisa rodar no seu próprio computador ou servidor.

**2. Não há Open Finance** — Não há conexão automática com bancos. Você pode registrar transações manualmente, usar o app companion para capturar notificações bancárias ou importar extratos nos formatos OFX e XLS/XLSX.

**3. Requer disciplina** — O OpenMonetis funciona melhor para quem tem disciplina de registrar os gastos regularmente, quer controle total sobre seus dados e gosta de entender exatamente onde o dinheiro está indo.

### Funcionalidades

💰 **Contas e transações** — Contas bancárias, cartões, dinheiro. Receitas, despesas, rendimentos e transferências. Categorização, divisão de lançamentos entre várias pessoas, filtros combináveis com intervalo de datas, extratos detalhados com identificação visual clara da conta e importação de extratos OFX e XLS/XLSX com detecção automática de categoria. Na importação de faturas de cartão (OFX/PDF), o app compara o total do arquivo com o total cadastrado e bloqueia divergências até revisão ou confirmação explícita, e permite corrigir o valor de cada lançamento na revisão para bater o total do arquivo.

📊 **Dashboard e relatórios** — Widgets personalizáveis com listas consistentes, métricas com atalhos para lançamentos, gráficos de evolução, comparativos por categoria, tendências, uso de cartões, top estabelecimentos e navegação direta entre meses pelo seletor de período. Exportação em PDF e Excel.

💳 **Faturas de cartão** — Acompanhe faturas por período, controle limites e vencimentos com identificação visual mais clara do cartão.

🗂️ **Conciliação** — Aba de acompanhamento com a grade de cartões e contas por mês: o que já está conferido com o banco (faturas se conferem sozinhas pelo total do arquivo; contas são marcadas à mão), o que tem diferença, o que tem arquivo a conferir e o que falta enviar. A aba "Nova conciliação" compara um extrato linha a linha com o app.

🎯 **Orçamentos** — Defina limites por categoria e acompanhe o progresso.

🏷️ **Tags** — Marque lançamentos de categorias diferentes com um mesmo assunto (uma viagem, uma reforma, um evento) sem mexer na categoria, filtre a lista por tag e veja quanto custou, por categoria e por mês.

🤝 **Empréstimos** — Controle o dinheiro que pegou emprestado com pessoas: entradas vinculadas aos lançamentos, baixas conforme for pagando e saldo devedor por credor.

🔗 **Vínculos entre lançamentos** — Ligue por ID um recebimento ou pagamento às despesas que ele quita (ex.: um Pix de reembolso cobrindo várias compras), com o valor de cada uma.

🏷️ **Apelidos de extrato** — O lançamento mantém o nome que você usa e a importação aprende como o banco o escreve, trazendo a linha já com o nome e a categoria certos.

💸 **Parcelamentos avançados** — Séries de parcelas, antecipação com cálculo de desconto, análise consolidada.

🤖 **Insights com IA** — Análises geradas por Claude, GPT, Gemini, MiniMax, OpenRouter ou modelos locais via Ollama. Insights personalizados e histórico salvo.

👥 **Ambiente familiar** — Uma instância (banco) = uma família. Todos os membros com acesso veem e editam as mesmas contas, cartões e lançamentos. Cadastre pessoas em **Pessoas** com o e-mail de login de cada membro; o badge **Acesso ativo** confirma o vínculo. Pré-lançamentos (inbox/Companion) permanecem por usuário.

📝 **Anotações e tarefas** — Notas de texto com anexos, listas com checkboxes e sistema de arquivamento.

📅 **Calendário financeiro** — Visualize todos os lançamentos em um calendário mensal.

📲 **App Android** — Um app só: abre o OpenMonetis completo, já logado (e-mail ou Google), e captura as notificações dos apps de banco que você escolher, enviando como pré-lançamentos para revisão — sem digitar nada e sem colar token. Veja [App Android](#-app-android).

🧠 **Claude via MCP** — Servidor MCP embutido: conecte o Claude (claude.ai, Desktop ou Code) e consulte ou atualize suas finanças conversando — resumo do mês, lançamentos, faturas, orçamentos, contas, categorias, pessoas, anotações e pré-lançamentos. Veja [Claude via MCP](#-claude-via-mcp).

<p align="center">
  <img src="./public/images/companion-preview-light.webp" alt="OpenMonetis Companion" width="300" height="600" />
</p>

⚙️ **Personalização** — Tema dark/light, modo privacidade, ordem das colunas, agrupamento por data em lançamentos, exibição de anotações, tamanho máximo de anexos, resumo opcional no modal de lançamento e changelog visual para acompanhar as novidades do app.

### Stack técnica

- **Next.js** (App Router, Turbopack) + **React** + **TypeScript**
- **PostgreSQL** + **Drizzle ORM**
- **Better Auth** (email/senha, OAuth, Passkeys/WebAuthn)
- **shadcn/ui** (Radix UI) + **Tailwind CSS**
- **Inter** via `next/font`
- **Docker** (multi-stage build)
- **Biome** (linting + formatting)
- **Vercel AI SDK** (Claude, GPT, Gemini, MiniMax, OpenRouter, Ollama)

---

## 🚀 Como rodar o OpenMonetis

Escolha o perfil que corresponde ao seu objetivo:

| | Perfil 1 — Usar | Perfil 2 — Desenvolver |
|---|---|---|
| **Objetivo** | Rodar o app pronto | Modificar o código |
| **Clonar repositório** | Não | Sim |
| **Node.js / pnpm** | Não | Sim (Node 22+) |
| **Docker** | Sim | Sim |
| **Como iniciar** | `docker compose up -d` | `pnpm docker:db` + `pnpm dev` |
| **App roda em** | Container Docker | Host local (hot-reload) |
| **Banco roda em** | Container Docker | Container Docker |
| **`DATABASE_URL` (host)** | `db` (automático pelo compose) | `localhost` |
| **Banco remoto (Supabase, Neon...)** | Sim (`docker compose up -d app`) | Sim (ajustar `DATABASE_URL`) |
| **Como atualizar** | `pnpm docker:update` | `git pull` + `pnpm install` + `pnpm db:push` |
| **Indicado para** | Self-hosting, VPS, servidor | Contribuidores, customizações |

---

### Perfil 1 — Usar (self-hosting)

Só quer rodar o OpenMonetis. **Não precisa clonar o repositório nem instalar Node.js** — apenas Docker.

```bash
# 1. Baixe o compose
curl -fsSL https://raw.githubusercontent.com/felipegcoutinho/openmonetis/main/docker-compose.yml -o docker-compose.yml

# 2. Crie um .env na mesma pasta.
# .env mínimo recomendado para produção
BETTER_AUTH_SECRET=gere-um-valor-com-openssl-rand-base64-32
BETTER_AUTH_URL=http://seu-dominio.com
DISABLE_SIGNUP=false # opcional: true bloqueia novos cadastros

# 3. Suba tudo
docker compose up -d
```

Acesse em: `http://localhost:3000`

O banco sobe com credenciais padrão. Para personalizar (senha, Google OAuth, e-mail, IA...), crie um `.env` na mesma pasta **antes** de subir.

Mais sobre .env em [Variáveis de Ambiente](#-variáveis-de-ambiente).

**Banco remoto (Supabase, Neon, Railway...):** defina `DATABASE_URL` no `.env` e suba só o app:

```bash
docker compose up -d app
```

**Não tem Docker instalado?** Em servidores Ubuntu 24.04 limpos, use o script de instalação:

```bash
curl -fsSL https://raw.githubusercontent.com/felipegcoutinho/openmonetis/main/scripts/install-deps.sh -o install-deps.sh
sudo sh install-deps.sh
```

> Ao final, faça **logout e login** para as permissões do grupo `docker` terem efeito.

#### Atualizando (Perfil 1)

```bash
pnpm docker:update
# ou equivalente:
docker compose pull && docker compose up -d
```

O schema do banco é aplicado automaticamente no startup — nenhum passo extra necessário.

#### Ambiente familiar

Cada instância (banco) representa **uma família**. O primeiro usuário que faz signup vira o admin financeiro; demais membros recebem acesso automático ao entrar, desde que o e-mail já esteja cadastrado em **Pessoas** com badge **Acesso ativo**.

Para vincular manualmente um membro existente:

```bash
node --env-file=.env scripts/sync-family-access.mjs email@membro.com
```

Outra família = outro banco/instância (segurança entre famílias).

---

### Perfil 2 — Desenvolver

Quer modificar o código com hot-reload. O banco roda no Docker, o app roda direto no seu servidor.

**Requisitos:** Docker + Node.js 22+ + pnpm

```bash
# 1. Clone o repositório
git clone https://github.com/felipegcoutinho/openmonetis.git
cd openmonetis

# 2. Instale as dependências
pnpm install

# 3. Configure o ambiente
cp .env.example .env
# O DATABASE_URL já vem com host "localhost" (correto para dev local).
# Edite o .env com suas configurações (BETTER_AUTH_SECRET, etc.)

# 4. Suba o banco
pnpm docker:db

# 5. Aplique o schema no banco (apenas no primeiro setup)
pnpm db:push

# 6. Inicie o app com hot-reload
pnpm dev
```

Acesse em: `http://localhost:3050`

Toda vez que salvar um arquivo, o app atualiza automaticamente sem precisar reiniciar.

#### Atualizando (Perfil 2)

```bash
git pull
pnpm install        # instala dependências novas, se houver
pnpm db:push        # aplica mudanças de schema, se houver
```

O `pnpm dev` já em execução detecta as mudanças de código automaticamente — não precisa reiniciar.

---

## 📜 Scripts Disponíveis

### Importação de arquivos (PDF)

Faturas e extratos suportados em `.pdf`:

| Banco | Tipo |
|-------|------|
| Banco Inter | Extrato de conta e fatura de cartão |
| Mercado Pago | Extrato de conta (PDF) |
| Nubank | Fatura de cartão (PDF) e extrato de conta (OFX e PDF) |
| Itaú | Fatura de cartão (ex.: Itaucard Samsung) |

Para desenvolvimento local, use `samples/finance/` (ignorada pelo Git) com extratos e faturas de exemplo — veja `samples/finance/README.md`.

### Desenvolvimento

```bash
pnpm dev              # Dev server (Turbopack)
pnpm build            # Build de produção
pnpm start            # Servidor de produção
pnpm lint             # Biome check
pnpm lint:fix         # Biome auto-fix
```

### Banco de Dados

```bash
pnpm db:generate      # Gerar migrations
pnpm db:migrate       # Executar migrations
pnpm db:push          # Push schema direto (dev)
pnpm db:studio        # Drizzle Studio (UI visual)
```

### Utilitários

```bash
pnpm backup           # Backup completo do banco (ver seção Backup)
```

### Docker

```bash
pnpm docker:up      # Sobe app (Docker Hub) + banco em background
pnpm docker:db      # Sobe apenas o banco em background (usar com pnpm dev)
pnpm docker:down    # Para e remove os containers
pnpm docker:logs    # Logs em tempo real (todos os containers)
pnpm docker:update  # Atualiza para a imagem mais recente do Hub e reinicia
```

---

## 🐳 Docker

O `Dockerfile` usa multi-stage build (deps → builder → runner) com imagem final ~200MB rodando como usuário não-root. Health checks configurados para ambos os serviços (PostgreSQL via `pg_isready`, app via `GET /api/health`).

### Self-hosting (recomendado)

Baixe apenas o `docker-compose.yml` e suba tudo — sem clonar o repositório, sem instalar dependências:

```bash
curl -fsSL https://raw.githubusercontent.com/felipegcoutinho/openmonetis/main/docker-compose.yml -o docker-compose.yml
docker compose up -d
```

As credenciais padrão do banco já estão configuradas. Para personalizar (senhas, opcionais), crie um `.env` na mesma pasta antes de subir — veja [Variáveis de Ambiente](#-variáveis-de-ambiente).

### Banco remoto (Supabase, Neon, Railway...)

Suba apenas o app e aponte para o banco externo via `DATABASE_URL` no `.env`:

```bash
docker compose up -d app
```

### Deploy no Coolify (imagem pronta)

Quando o servidor não aguenta o build do Next.js, publique a imagem no Docker Hub e use **Docker Image** no Coolify (não Dockerfile).

#### 1. Secrets no GitHub (fork)

Em **Settings → Secrets and variables → Actions**, crie:

| Secret | Valor |
|---|---|
| `DOCKER_USERNAME` | seu usuário Docker Hub (ex: `franklinbravos`) |
| `DOCKER_PASSWORD` | token de acesso do Docker Hub |
| `COOLIFY_WEBHOOK` | URL de deploy do recurso no Coolify (opcional — ver passo 4) |
| `COOLIFY_TOKEN` | API token do Coolify (opcional — ver passo 4) |
| `SUPABASE_DB_URL` | URL do Postgres no Supabase, pelo pooler (recomendado — trava o deploy com migration pendente) |

#### 2. Publicar a imagem

**Automático (padrão):** cada `git push` na `main` que altere código, dependências ou Docker dispara o workflow e publica `latest`.

**Manual (opcional):** **Actions → Docker (Coolify) → Run workflow**

- **image_tag:** `latest` (ou `2.8.0` para fixar versão)
- **skip_quality:** marque só em hotfixes para rebuild mais rápido

A action publica `SEU_USUARIO/openmonetis:latest` no Docker Hub.

**Migrations primeiro:** o deploy não aplica migrations. Com o secret `SUPABASE_DB_URL`, o workflow compara `supabase/migrations/` com o banco e falha antes de publicar a `latest` se faltar alguma. Aplique com `pnpm supabase:push --db-url "<SUPABASE_DB_URL>"` e reexecute o workflow. Sem o secret, ele só avisa.

#### 3. Configurar no Coolify

| Campo | Valor |
|---|---|
| Tipo | Docker Image |
| Imagem | `franklinbravos/openmonetis:latest` |
| Porta | `3000` |

Env vars obrigatórias: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`.

#### 4. Deploy automático (opcional)

Com os dois secrets configurados, o workflow dispara o deploy no Coolify logo depois de publicar a `latest` — sem **Redeploy** manual.

**No Coolify**, no recurso da aplicação:

1. **Webhooks** → copie a URL de **Deploy** (ela já contém o `uuid` do recurso)
2. **Keys & Tokens → API tokens** → crie um token com permissão de deploy

**No GitHub**, em **Settings → Secrets and variables → Actions**:

| Secret | Valor |
|---|---|
| `COOLIFY_WEBHOOK` | a URL de deploy copiada (ex: `https://coolify.exemplo.com/api/v1/deploy?uuid=abc123&force=false`) |
| `COOLIFY_TOKEN` | o API token criado |

Detalhes do comportamento:

- Dispara **só** quando a tag publicada é `latest`. Um rebuild pontual via `workflow_dispatch` com outra tag publica a imagem mas não promove nada.
- Sem os secrets, o passo é ignorado com um aviso — fork sem Coolify não quebra.
- Se o Coolify recusar o disparo, o job **falha**: a imagem já está publicada, mas o deploy precisa ser refeito pela interface.
- Não há retentativa automática, de propósito: repetir o disparo enfileira um segundo deploy do mesmo commit em vez de corrigir a falha.

#### 5. Atualizar depois de mudanças

`git push` na `main`. O workflow publica a imagem e dispara o deploy. Sem os secrets do Coolify, faça o **Redeploy** do recurso manualmente.

#### Builds mais rápidos em alterações pequenas

O workflow usa cache em duas camadas:

1. **GitHub Actions cache** — layers do BuildKit entre execuções
2. **Registry cache** (`openmonetis:buildcache`) — cache persistente no Docker Hub

O `Dockerfile` separa estágios para reaproveitar o máximo possível:

| O que mudou | O que reconstrói |
|---|---|
| Só código em `src/` | estágio `builder` + `runner` |
| `package.json` / `pnpm-lock.yaml` | `deps` + `builder` + `runner` |
| `Dockerfile` | imagem inteira |

Para hotfix urgente: rode o workflow com **skip_quality** marcado (pula lint/typecheck).

Build local (alternativa): `pnpm docker:build:push` — usa cache de registry quando `USE_REGISTRY_CACHE=true` (padrão).

### Comandos úteis

```bash
docker compose exec app sh                                       # Shell da aplicação
docker compose exec db psql -U openmonetis -d openmonetis_db    # Shell do banco
docker compose ps                                                # Status
pnpm backup                                                      # Backup (ver seção Backup)
```

### Customizando portas

```env
APP_PORT=3001   # Padrão: 3000
DB_PORT=5433    # Padrão: 5432
```

---

## 💾 Backup

O backup é uma rotina de infraestrutura — não é uma tela no app. Ele opera diretamente sobre o banco PostgreSQL e é executado via linha de comando.

```bash
pnpm backup
```

### O que é salvo

Cada execução gera **3 arquivos** em `backup/`:

| Arquivo | Conteúdo | Uso |
|---|---|---|
| `openmonetis_YYYY-MM-DD_HH-MM.dump` | Dump custom dos schemas `public` + `drizzle` | Restore completo via `pg_restore` |
| `openmonetis_YYYY-MM-DD_HH-MM.sql.gz` | Dump SQL compactado dos schemas `public` + `drizzle` | Inspeção manual, portabilidade |
| `openmonetis_YYYY-MM-DD_HH-MM.data.sql.gz` | Apenas os dados do schema `public` (sem DDL) | Migração parcial, seed de outro ambiente |

### Modos de conexão

Configure `DB_MODE` no topo de `scripts/backup.sh`:

| Modo | Quando usar | Fonte de dados |
|---|---|---|
| `remote` (padrão) | Banco em Supabase, Neon, Railway, etc. | `DATABASE_URL` do `.env` |
| `docker` | Banco no container local | Container `openmonetis_postgres` |

### Upload para Google Drive (opcional)

Se o [rclone](https://rclone.org/) estiver instalado e configurado com um remote chamado `gdrive`, os arquivos são enviados automaticamente para `gdrive:BACKUP OPENMONETIS`. Sem o rclone, o backup funciona normalmente e fica apenas local.

**Retenção:**
- Local: 7 dias
- Google Drive: 30 dias

### Automatizar com cron

Para rodar o backup automaticamente todo dia às 3h:

```bash
crontab -e
```

```cron
0 3 * * * cd /caminho/para/openmonetis && pnpm backup >> /var/log/openmonetis-backup.log 2>&1
```

### Restore

```bash
# 1. Zerar o banco
docker exec <container-db> psql -U openmonetis -d openmonetis_db \
  -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 2. Restaurar schema + dados (um comando)
docker exec -i <container-db> pg_restore \
  -U openmonetis -d openmonetis_db \
  --clean --if-exists --disable-triggers --no-owner --no-privileges \
  < backup/openmonetis_YYYY-MM-DD_HH-MM.dump
```

> `--disable-triggers` é necessário para evitar erros de FK durante o restore (os dados são inseridos fora de ordem). O usuário `openmonetis` tem permissão para isso.

---

## ☁️ Supabase (100% API)

O OpenMonetis usa **somente a API do Supabase** em runtime — sem `DATABASE_URL`, sem `pg` e sem transaction pooler no app.

| Variável | Obrigatória? | Uso |
|---|---|---|
| `SUPABASE_URL` | Sim | API (Auth, PostgREST, Storage) |
| `SUPABASE_ANON_KEY` | Sim | Sessão do usuário (SSR) |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Server Actions, Companion API, Storage admin |
| `SUPABASE_STORAGE_BUCKET` | Sim (anexos/importação) | Bucket privado |
| `APP_SECRET` | Sim | Criptografia local (chaves de IA, tokens de upload) |
| `APP_URL` | Sim | Links de convite e callbacks |

**Produção:**

```env
SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=sua_anon_key
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key
SUPABASE_STORAGE_BUCKET=openmonetis-attachments
APP_URL=https://seu-dominio.com
APP_SECRET=gere-com-openssl-rand-base64-32
```

**Schema no Supabase:** aplique as migrations em `supabase/migrations/` com `pnpm supabase:push` (Supabase CLI linkado ao projeto). Para baseline a partir do histórico Drizzle: `pnpm db:baseline > supabase/migrations/00000000000000_drizzle_baseline.sql`.

**Auth:** login Google direto no app (popup `accounts.google.com`). Configure `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no `.env` e adicione o mesmo Client ID em Supabase → Authentication → Providers → Google → **Authorized Client IDs**.

---

## ☁️ Storage (anexos e importação)

Necessário para salvar PDFs de importação (Reprocessar) e anexos de lançamentos.

### Opção recomendada: Supabase Storage

Use o bucket do seu projeto Supabase com a **service role** (somente servidor):

```env
SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key
SUPABASE_STORAGE_BUCKET=openmonetis-attachments
```

1. **Storage → Buckets** → crie `openmonetis-attachments` (privado)
2. **Project Settings → API** → copie URL e `service_role` secret
3. Teste: `pnpm run test:storage`

> Não use `anon` key no servidor. A `service_role` ignora RLS e deve ficar apenas no `.env` / Coolify.

### Opção alternativa: S3 compatível (self-host)

Se `SUPABASE_*` não estiver definido, o app usa as variáveis `S3_*` (MinIO, R2, etc.):

```env
S3_ENDPOINT=
S3_REGION=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_BUCKET=
```

- API compatível com S3 (`PutObject`, `GetObject`, `HeadObject`, `DeleteObject`, URLs assinadas)
- Implementação em [`src/shared/lib/storage/`](./src/shared/lib/storage/)
- Se nenhum storage estiver configurado, anexos e retomada de importação ficam indisponíveis

---

## 🏷️ Logos de Estabelecimentos (Logo.dev)

O app exibe logos automáticos de marcas na coluna de estabelecimentos nos lançamentos. A integração usa a [Logo.dev](https://www.logo.dev) e é opcional — sem ela, o app exibe as iniciais coloridas normalmente.

### Variáveis

```env
LOGO_DEV_TOKEN=pk_...          # token público (obrigatório para exibir logos)
LOGO_DEV_SECRET_KEY=sk_...     # chave secreta (obrigatório para o picker de busca)
```

> **Atualizando da v2.4.1 ou anterior:** a variável foi renomeada de `NEXT_PUBLIC_LOGO_DEV_TOKEN` para `LOGO_DEV_TOKEN`. Renomeie no seu `.env` (ou nas variáveis do Coolify/host) e remova o secret homônimo do GitHub Actions — ele não é mais usado. Não há outra etapa de migração.

### Como configurar

Ambas as variáveis são lidas em **runtime** pelo servidor Next.js. Não há mais nenhuma etapa no CI nem `--build-arg` no Docker.

**Self-hosted via Docker Hub (Coolify, Railway, etc.):**

1. Adicione `LOGO_DEV_TOKEN` e `LOGO_DEV_SECRET_KEY` nas variáveis de ambiente do host
2. Reinicie o container — pronto

**Desenvolvimento local:**

Adicione as duas no `.env` e rode `pnpm dev`.

### Como usar

Após configurado, passe o mouse sobre o avatar de qualquer estabelecimento nos lançamentos — um ícone de lápis aparece. Clique para abrir o picker, busque pelo nome da marca e selecione o logo desejado. O mapeamento fica salvo por usuário no banco.

### Arquitetura

O token **nunca chega ao cliente**. O servidor constrói a URL `https://img.logo.dev/{domain}?token=...` nos endpoints `/api/logo/mapping` e `/api/logo/search`, e o cliente apenas consome a URL pronta. Um Context Provider (`LogoDevProvider`) propaga a flag `enabled` para os componentes que decidem se renderizam o picker.

---

## 📱 App Android

O app Android fica em [`android/`](android/README.md). Ele substitui o PWA no celular e o antigo [OpenMonetis Companion](https://github.com/felipegcoutinho/openmonetis-companion), de onde vem a captura de notificações.

- **Interface completa:** a tela principal é a sua instância carregada num WebView, com upload de anexos (câmera inclusa) e downloads.
- **Login único:** entre com e-mail/senha ou Google. O Google abre numa Custom Tab e devolve a sessão ao app por deep link, protegido por PKCE. Depois do login, o app cria sozinho o token da inbox (`POST /api/auth/device/provision`), que aparece em **Ajustes → Companion** como "App Android · aparelho".
- **Captura em segundo plano:** as notificações dos bancos marcados ficam numa fila local e são enviadas para `/api/inbox/batch` quando houver rede. Os itens chegam em **Pré-lançamentos**.

Compilar o APK de debug:

```bash
cd android && ./gradlew assembleDebug
```

Requisitos, instalação, APK assinado e limitações estão no [README do app](android/README.md). O login com Google no app usa o mesmo cliente Web do navegador (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) e o `APP_SECRET` para assinar o código de retorno.

---

## 🧠 Claude via MCP

O OpenMonetis expõe um servidor [MCP](https://modelcontextprotocol.io) em `/api/mcp` (Streamable HTTP, sem sessão). Com ele o Claude lê e altera seus dados usando **as mesmas Server Actions da interface** — mesmas validações, permissões do ambiente familiar e revalidação de telas.

### Conectar

1. Em **Ajustes → Claude (MCP)**, clique em **Novo Token**. O token começa com `opm_mcp_` e só aparece uma vez. Tokens do Companion (`opm_…`) **não** funcionam no MCP.
2. Escolha o cliente:
   - **claude.ai / Claude Desktop** — *Configurações → Conectores → Adicionar conector personalizado* com a **URL com token**: `https://seu-dominio/api/mcp/opm_mcp_...`. Exige o app publicado em HTTPS. Trate essa URL como senha.
   - **Claude Code** —
     ```bash
     claude mcp add --transport http openmonetis https://seu-dominio/api/mcp --header "Authorization: Bearer opm_mcp_..."
     ```
3. Converse: *"quanto gastei com mercado este mês?"*, *"lança R$ 45 de farmácia no Nubank, categoria Saúde"*, *"marca a fatura do Itaú de novembro como paga"*.

### Ferramentas

| Domínio | Ferramentas |
|---|---|
| Contexto | `get_profile`, `get_reference_data` (IDs e valores válidos de todos os campos) |
| Visão geral | `get_period_summary`, `get_monthly_history` |
| Lançamentos | `list_transactions`, `get_transaction`, `create_transaction`, `create_transactions_batch`, `update_transaction`, `delete_transaction`, `delete_transactions`, `set_transaction_settled`, `refund_transaction`, `convert_transaction`, `list_recurring_series`, `end_recurring_series`, `link_transactions`, `unlink_transactions`, `list_statement_aliases`, `save_statement_aliases`, `delete_statement_aliases` |
| Contas | `list_accounts`, `create_account`, `update_account`, `delete_account`, `transfer_between_accounts`, `add_account_yield`, `adjust_account_balance`, `search_logos` |
| Cartões e faturas | `create_card`, `update_card`, `delete_card`, `list_invoices`, `get_invoice`, `set_invoice_payment_status`, `update_invoice_payment_date`, `adjust_invoice_total`, `register_invoice_payments` |
| Categorias | `create_category`, `update_category`, `delete_category`, `set_transaction_category`, `move_category_transactions` |
| Orçamentos | `list_budgets`, `create_budget`, `update_budget`, `delete_budget`, `copy_budgets_from_previous_month` |
| Tags | `list_tags`, `get_tag_summary`, `create_tag`, `update_tag`, `delete_tag`, `tag_transactions`, `untag_transactions`, `set_transaction_tags` (e `list_transactions` filtra por `tagIds`/`tagNames`) |
| Empréstimos | `list_loans`, `create_loan`, `update_loan`, `delete_loan`, `add_loan_entry`, `register_loan_payment`, `remove_loan_movement` |
| Pessoas | `create_payer`, `update_payer`, `delete_payer` |
| Anotações | `list_notes`, `create_note`, `update_note`, `archive_note`, `delete_note` |
| Pré-lançamentos | `list_inbox`, `process_inbox_item`, `discard_inbox_item`, `delete_inbox_item` |
| Documentos e conciliação | `list_invoice_files`, `attach_invoice_file` (PDF/OFX em base64), `create_invoice_upload_link` (link assinado de 30 min para enviar o arquivo), `delete_invoice_file` (desfazer importação), `get_reconciliation_tracking`, `set_reconciliation_status` |
| Conferência de arquivo | `read_invoice_file`, `reconcile_invoice_file`, `import_invoice_file_lines`, `suggest_categories`, `link_transactions_to_invoice_file`, `set_card_pdf_password`, `update_transactions` |

### Conferir fatura ou extrato pelo Claude Chat

O fluxo que antes exigia ler o PDF à mão roda inteiro pelo MCP — inclusive PDF com senha, que o Claude Chat não abre:

1. O Claude gera `create_invoice_upload_link` e você envia o PDF pelo link (no Chat o anexo da conversa não chega às ferramentas).
2. `reconcile_invoice_file` lê o arquivo **no servidor** (com a regra de senha salva no cartão via `set_card_pdf_password`) e confere item a item com o app: casa por valor, parcela, data e nome; aponta o que falta (com categoria sugerida pela memória de importações), o que sobra, diferenças de centavos e os totais dos dois lados. Em extrato, compara também o saldo.
3. Depois da sua aprovação, `import_invoice_file_lines` lança o que falta — "Parcela k de n" vira série a partir da parcela k com o valor exato —, vincula ao arquivo no histórico e memoriza as categorias; `update_transactions` corrige divergências em lote.
4. `reconcile_invoice_file` de novo até fechar ao centavo.

Os prompts **conferir_fatura**, **conferir_extrato** e **resumo_do_mes** trazem esse roteiro pronto no Claude.

Faturas e extratos enviados pelo MCP vão para o **histórico de importações** (cartão/conta + mês), com o arquivo no storage e download pela tela; lançamentos informados em `transactionIds` ficam vinculados ao lote. No Claude Chat o arquivo anexado não chega às ferramentas, então o Claude gera um link de upload para você soltar o PDF. Compras no cartão sem período informado entram na fatura certa pela regra de fechamento do cartão, como no diálogo de lançamento.

Edições aceitam **só os campos que mudam** (o resto é mantido). Ferramentas `delete_*` são marcadas como destrutivas e o Claude é instruído a confirmar antes. Ficam de fora, de propósito: troca de senha/e-mail, exclusão da conta, tokens de API, chaves de IA e o fluxo de importação de arquivos.

### Segurança

- Token com hash SHA-256 no banco, validade de 1 ano, revogável em Ajustes; rate limit de 120 req/min por token.
- Lançamentos divididos entre pessoas são editados só pelo app.
- Código em `src/features/mcp/` (ferramentas em `tools/`), rotas em `src/app/api/mcp/`.

---

## 🔐 Variáveis de Ambiente

**Perfil 2 (dev):** copie `.env.example` para `.env` — o `DATABASE_URL` já vem com `localhost`, pronto para uso com `pnpm dev`.

**Perfil 1 (Docker):** não precisa definir `DATABASE_URL` — o compose já configura automaticamente com host `db`. Só defina se usar banco remoto (Supabase, Neon, etc.).

### Obrigatórias

```env
# Perfil 2 (dev): host "localhost" — o banco roda em container, o app no host
# Perfil 1 (Docker): não precisa definir — o compose usa "db" automaticamente
DATABASE_URL=postgresql://openmonetis:openmonetis_dev_password@localhost:5432/openmonetis_db
BETTER_AUTH_SECRET=seu-secret-aqui    # openssl rand -base64 32
BETTER_AUTH_URL=http://localhost:3050
```

### Opcionais

```env
# PostgreSQL (Docker local)
POSTGRES_USER=openmonetis
POSTGRES_PASSWORD=openmonetis_dev_password
POSTGRES_DB=openmonetis_db

# Autenticação
DISABLE_SIGNUP=false # true bloqueia novos cadastros
AUTH_SESSION_EXPIRES_IN_DAYS=30 # duração de sessões persistentes
AUTH_SESSION_UPDATE_AGE_HOURS=24 # frequência de renovação da sessão
BETTER_AUTH_TRUSTED_ORIGINS= # origins adicionais confiáveis, separadas por vírgula

# S3 Server (opcional, necessario para anexos)
S3_ENDPOINT=
S3_REGION=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_BUCKET=

# Multi-domínio (login-only no domínio público; demais rotas redirecionam para /)
# PUBLIC_DOMAIN=openmonetis.com

# OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Email (Resend)
RESEND_API_KEY=
RESEND_FROM_EMAIL=

# AI Providers
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GOOGLE_GENERATIVE_AI_API_KEY=
MINIMAX_API_KEY=
OPENROUTER_API_KEY=
OPENCODE_API_KEY=
OPENCODE_BASE_URL=https://opencode.ai/zen/v1
OLLAMA_BASE_URL=http://localhost:11434/v1
OLLAMA_API_KEY=

# Logo.dev (opcional, necessário para logos automáticos de estabelecimentos)
# Ambas as variáveis são runtime — basta definir no host; nenhum build arg necessário.
LOGO_DEV_TOKEN=
LOGO_DEV_SECRET_KEY=
```

### BETTER_AUTH_TRUSTED_ORIGINS

Use `BETTER_AUTH_TRUSTED_ORIGINS` quando o OpenMonetis for acessado por uma URL diferente de `BETTER_AUTH_URL`, como Cloudflare Tunnel, reverse proxy, domínio local ou subdomínios temporários. Isso evita falhas de login como `Invalid origin` sem precisar alterar a imagem Docker.

Informe apenas origins confiáveis, separadas por vírgula:

```env
BETTER_AUTH_URL=http://localhost:3050
BETTER_AUTH_TRUSTED_ORIGINS=https://*.trycloudflare.com,https://openmonetis.seudominio.com
```

Para Google OAuth e outros callbacks externos, mantenha `BETTER_AUTH_URL` apontando para a URL pública/canônica configurada no provedor.

**Dev local (`pnpm dev`):** o app sobe fixo na porta `3050`. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), adicione em **Origens JavaScript autorizadas**:

```
http://localhost:3050
```

Em **URIs de redirecionamento autorizados** (necessário quando o browser bloqueia popup — ex. preview do Cursor):

```
http://localhost:3050/auth/google/callback
```

E configure no `.env`:

```env
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

No Supabase → Authentication → Providers → Google, ative o provider e inclua o mesmo `GOOGLE_CLIENT_ID` em **Authorized Client IDs**.

### IA local com Ollama

O provider Ollama permite gerar insights usando modelos locais. Instale e suba o Ollama no host onde o modelo ficará disponível:

```bash
ollama pull llama3.2
ollama serve
```

Configure a URL OpenAI-compatible no `.env`:

```env
OLLAMA_BASE_URL=http://localhost:11434/v1
# Opcional; normalmente o Ollama local não exige chave.
OLLAMA_API_KEY=
```

Se o OpenMonetis estiver rodando dentro de um container Docker e o Ollama estiver no host, `localhost` aponta para o próprio container. Nesse caso, use uma URL acessível a partir do container, como `http://host.docker.internal:11434/v1` quando disponível, ou o endereço da rede Docker/host configurado no seu ambiente.

### OpenCode Zen

O provider OpenCode permite gerar insights usando o gateway [OpenCode Zen](https://opencode.ai/zen), com acesso a vários modelos via um único endpoint. Funciona de forma parecida com o OpenRouter: informe o ID do modelo na interface de Insights.

Obtenha sua chave em [opencode.ai/auth](https://opencode.ai/auth) e configure no `.env`:

```env
OPENCODE_API_KEY=
OPENCODE_BASE_URL=https://opencode.ai/zen/v1
```

Para o plano OpenCode Go, use `https://opencode.ai/zen/go/v1` em `OPENCODE_BASE_URL`. A lista de modelos disponíveis está em `https://opencode.ai/zen/v1/models`.

---

## 🎨 Design System

O OpenMonetis usa a direção visual **Índigo Cofre**: neutros frios, índigo profundo
como cor de marca (separada de receita/despesa/alerta), tipografia **Instrument Sans**
+ **IBM Plex Mono** para valores, e tokens semânticos em OKLCH via Tailwind CSS 4 e
shadcn/ui.

O guia completo está em [`DESIGN.md`](DESIGN.md). O plano de execução do redesign
está em [`docs/PLANO-REDESIGN.md`](docs/PLANO-REDESIGN.md). A CI valida tokens com
`bash scripts/check-design-tokens.sh`.

---

## 🏗️ Arquitetura

O projeto segue arquitetura **feature-first** dentro de `src/`:

```
openmonetis/
├── src/
│   ├── app/                       # Next.js App Router (rotas finas)
│   │   ├── api/                   # API Routes (auth, health, inbox)
│   │   ├── (auth)/                # Login (/) e cadastro
│   │   ├── (dashboard)/           # Rotas protegidas (transactions, cards, accounts, etc.)
│   │
│   ├── features/                  # Código de domínio por feature
│   │   ├── dashboard/             # Widgets, queries e métricas
│   │   ├── transactions/          # Lançamentos, ações em lote, exportação
│   │   ├── cards/                 # Cartões de crédito
│   │   ├── invoices/              # Faturas
│   │   ├── accounts/              # Contas bancárias
│   │   ├── categories/            # Categorias e histórico
│   │   ├── budgets/               # Orçamentos
│   │   ├── loans/                 # Empréstimos de pessoas e baixas
│   │   ├── tags/                  # Tags de lançamentos e resumo por tag
│   │   ├── payers/                # Pagadores e compartilhamento
│   │   ├── inbox/                 # Pré-lançamentos do Companion
│   │   ├── insights/              # Análises com IA
│   │   ├── reports/               # Relatórios e exportações
│   │   ├── notes/                 # Anotações
│   │   ├── calendar/              # Calendário financeiro
│   │   ├── settings/              # Ajustes do usuário
│   │   └── auth/                  # Formulários de autenticação
│   │
│   ├── shared/                    # Código reutilizado entre features
│   │   ├── components/            # UI compartilhada
│   │   │   ├── ui/                #   shadcn/ui primitives
│   │   │   ├── navigation/        #   navbar, sidebar, breadcrumbs
│   │   │   ├── brand/             #   logos do app
│   │   │   ├── widgets/           #   widget-card e variantes
│   │   │   ├── feedback/          #   empty-state, status-dot, payment-success
│   │   │   ├── entity-avatar/     #   avatares de categoria/estabelecimento
│   │   │   ├── month-picker/      #   seletor de período
│   │   │   ├── logo-picker/       #   seletor de logos
│   │   │   ├── calculator/        #   calculadora de cálculos rápidos
│   │   │   ├── skeletons/         #   loading skeletons
│   │   │   └── providers/         #   React context providers
│   │   ├── hooks/                 # React hooks globais
│   │   ├── lib/                   # Helpers de domínio (auth, db, payers, schemas, email...)
│   │   └── utils/                 # Utilitários (currency, date, period, math, string...)
│   │
│   └── db/
│       └── schema.ts              # Drizzle schema (fonte única de verdade)
│
├── public/                        # Assets estáticos (imagens, logos, fontes)
├── drizzle/                       # Migrations geradas
├── scripts/                       # Scripts utilitários (migrations, dev)
├── Dockerfile                     # Multi-stage build (~200MB, non-root)
├── docker-compose.yml             # Orquestração app + PostgreSQL
└── proxy.ts                       # Middleware (auth + multi-domínio)
```

### Estrutura interna de uma feature

Toda feature em `src/features/<nome>/` segue o mesmo padrão:

```
<feature>/
├── actions.ts        # Server Actions (entry point — barrel re-export quando há actions/)
├── queries.ts        # Funções de leitura do banco (entry point)
├── actions/          # (opcional) Server Actions divididas por domínio quando o volume cresce
├── components/       # Componentes de UI da feature
├── hooks/            # React hooks específicos da feature
└── lib/              # Helpers, types, sub-queries e constantes
```

A regra é: `actions.ts` e `queries.ts` são as portas de entrada da feature. Tudo que é helper interno fica em `lib/`. Componentes e hooks ficam nas pastas com nome óbvio.

---

## 🤝 Contribuindo

1. **Fork** o projeto
2. **Clone** seu fork: `git clone https://github.com/seu-usuario/openmonetis.git`
3. **Crie uma branch:** `git checkout -b feature/minha-feature`
4. **Commit:** `git commit -m 'feat: adiciona minha feature'`
5. **Push:** `git push origin feature/minha-feature`
6. Abra um **Pull Request**

Antes de começar, leia o [`CLAUDE.md`](CLAUDE.md) — ele documenta a arquitetura, convenções de nomenclatura, regras de queries e o checklist para novas features. Use TypeScript, commits semânticos e mantenha o `CHANGELOG.md` atualizado.

### Publicando uma versão

As validações rodam em pull requests e em cada push na `main`. A publicação só começa quando uma tag SemVer aponta para um commit validado e a versão da tag corresponde ao `package.json` e ao `CHANGELOG.md`.

```bash
git tag -a v2.7.12 -m "v2.7.12"
git push origin v2.7.12
```

O workflow da tag valida o código, publica as imagens Docker versionadas e `latest` e, somente depois, cria a GitHub Release com as notas do changelog.

---

## 💖 Apoie o Projeto

Se o **OpenMonetis** está sendo útil, considere se tornar um sponsor!

[![Sponsor no GitHub](https://img.shields.io/badge/Sponsor_no_GitHub-❤️-ea4aaa?style=for-the-badge&logo=github-sponsors)](https://github.com/sponsors/felipegcoutinho)

Outras formas de contribuir: ⭐ estrela no repo, reportar bugs, melhorar docs, submeter PRs.

---

## ⭐ Star History

<a href="https://www.star-history.com/?repos=felipegcoutinho%2Fopenmonetis&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=felipegcoutinho/openmonetis&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=felipegcoutinho/openmonetis&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=felipegcoutinho/openmonetis&type=date&legend=top-left" />
 </picture>
</a>

---

## 📄 Licença

**Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International** (CC BY-NC-SA 4.0).

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

- ✅ Uso pessoal, modificação, distribuição e fork
- ❌ Uso comercial, remoção de créditos, mudança de licença
- 📋 Crédito ao autor, indicar modificações, mesma licença

Para o texto legal completo, consulte o arquivo [LICENSE](LICENSE) ou visite [creativecommons.org](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt).

---

**Desenvolvido por:** Felipe Coutinho — [@felipegcoutinho](https://github.com/felipegcoutinho)

<div align="center">

**⭐ Se este projeto foi útil pra você:**

Dê uma estrela · [Apoie como sponsor](https://github.com/sponsors/felipegcoutinho) · Compartilhe

</div>
