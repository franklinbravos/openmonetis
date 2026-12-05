-- Integração com o Pluggy (Open Finance): lê contas e transações direto dos
-- bancos e as entrega como pré-lançamentos para revisão.
--
-- Credenciais: `preferencias_usuario.pluggy_settings` guarda o Client ID e o
-- Client Secret cifrado (AES-GCM com APP_SECRET), no mesmo padrão das chaves
-- de IA. O segredo nunca volta ao cliente.
--
-- Conexões: cada "item" do Pluggy é um login num banco. As contas e cartões
-- que ele expõe ficam em `pluggy_contas`, opcionalmente vinculadas a uma conta
-- ou cartão do app — o vínculo pré-preenche a revisão do pré-lançamento.
--
-- Deduplicação: `pre_lancamentos.external_id` guarda o id da transação no
-- Pluggy; o índice único impede que sincronizações repetidas (botão, webhook)
-- criem o mesmo pré-lançamento duas vezes.

ALTER TABLE public.preferencias_usuario
  ADD COLUMN IF NOT EXISTS pluggy_settings jsonb;

COMMENT ON COLUMN public.preferencias_usuario.pluggy_settings IS
  'Credenciais do Pluggy: { clientId, encryptedClientSecret, updatedAt }. Segredo cifrado com APP_SECRET.';

CREATE TABLE IF NOT EXISTS public.pluggy_conexoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  banco_nome text NOT NULL,
  banco_logo text,
  status text NOT NULL,
  ultimo_erro text,
  sincronizado_em timestamptz,
  sincronizar_desde date,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT pluggy_conexoes_item_id_key UNIQUE (item_id)
);

CREATE INDEX IF NOT EXISTS pluggy_conexoes_user_id_idx
  ON public.pluggy_conexoes (user_id);

CREATE TABLE IF NOT EXISTS public.pluggy_contas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  conexao_id uuid NOT NULL REFERENCES public.pluggy_conexoes(id) ON DELETE CASCADE,
  pluggy_account_id text NOT NULL,
  nome text NOT NULL,
  tipo text NOT NULL,
  subtipo text,
  numero text,
  saldo numeric(12, 2),
  conta_id uuid REFERENCES public.contas(id) ON DELETE SET NULL,
  cartao_id uuid REFERENCES public.cartoes(id) ON DELETE SET NULL,
  sincronizar boolean DEFAULT true NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT pluggy_contas_pluggy_account_id_key UNIQUE (pluggy_account_id),
  CONSTRAINT pluggy_contas_um_vinculo CHECK (conta_id IS NULL OR cartao_id IS NULL)
);

CREATE INDEX IF NOT EXISTS pluggy_contas_conexao_id_idx
  ON public.pluggy_contas (conexao_id);

-- Pré-lançamentos: origem externa e sugestões para a revisão.
ALTER TABLE public.pre_lancamentos
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS conta_id uuid REFERENCES public.contas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cartao_id uuid REFERENCES public.cartoes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tipo_transacao text,
  ADD COLUMN IF NOT EXISTS forma_pagamento text;

CREATE UNIQUE INDEX IF NOT EXISTS pre_lancamentos_user_id_external_id_key
  ON public.pre_lancamentos (user_id, external_id)
  WHERE external_id IS NOT NULL;

COMMENT ON COLUMN public.pre_lancamentos.external_id IS
  'Id da transação na origem (ex.: pluggy:<id>). Evita duplicar em sincronizações repetidas.';

-- RLS: mesmo padrão das demais tabelas (dono = auth.uid()); o servidor usa service_role.
ALTER TABLE public.pluggy_conexoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pluggy_contas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pluggy_conexoes_owner ON public.pluggy_conexoes;
CREATE POLICY pluggy_conexoes_owner ON public.pluggy_conexoes
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS pluggy_contas_owner ON public.pluggy_contas;
CREATE POLICY pluggy_contas_owner ON public.pluggy_contas
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
