-- Remove a integração com o Pluggy (Open Finance).
--
-- Desfaz 20261125120000_pluggy_integracao: a integração foi retirada do app.
-- Conferido antes de aplicar: nenhuma conexão, conta, credencial ou
-- pré-lançamento com dados de origem existia — nada é perdido.

DROP TABLE IF EXISTS public.pluggy_contas;
DROP TABLE IF EXISTS public.pluggy_conexoes;

ALTER TABLE public.preferencias_usuario
  DROP COLUMN IF EXISTS pluggy_settings;

DROP INDEX IF EXISTS public.pre_lancamentos_user_id_external_id_key;

ALTER TABLE public.pre_lancamentos
  DROP COLUMN IF EXISTS external_id,
  DROP COLUMN IF EXISTS conta_id,
  DROP COLUMN IF EXISTS cartao_id,
  DROP COLUMN IF EXISTS tipo_transacao,
  DROP COLUMN IF EXISTS forma_pagamento;
