-- Vínculo por ID entre lançamentos.
--
-- Um recebimento ou pagamento (origem) quita, total ou parcialmente, outro
-- lançamento (destino): o Pix de um reembolso cobre as despesas que ele paga,
-- o estorno aponta para a compra estornada. N:N com valor alocado. Substitui o
-- rastreio por texto na anotação ("AUTO_REEMBOLSO:<id>", "Pix da Rebeca: …").

CREATE TABLE IF NOT EXISTS public.lancamento_vinculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  origem_id uuid NOT NULL REFERENCES public.lancamentos(id) ON DELETE CASCADE,
  destino_id uuid NOT NULL REFERENCES public.lancamentos(id) ON DELETE CASCADE,
  valor numeric(12, 2) NOT NULL,
  tipo text NOT NULL,
  anotacao text,
  created_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT lancamento_vinculos_valor_check CHECK (valor > 0),
  CONSTRAINT lancamento_vinculos_tipo_check
    CHECK (tipo IN ('reembolso', 'pagamento', 'adiantamento')),
  CONSTRAINT lancamento_vinculos_distintos_check CHECK (origem_id <> destino_id)
);

CREATE INDEX IF NOT EXISTS lancamento_vinculos_user_id_idx
  ON public.lancamento_vinculos (user_id);
CREATE INDEX IF NOT EXISTS lancamento_vinculos_origem_id_idx
  ON public.lancamento_vinculos (origem_id);
CREATE INDEX IF NOT EXISTS lancamento_vinculos_destino_id_idx
  ON public.lancamento_vinculos (destino_id);
CREATE UNIQUE INDEX IF NOT EXISTS lancamento_vinculos_origem_destino_key
  ON public.lancamento_vinculos (origem_id, destino_id);

ALTER TABLE public.lancamento_vinculos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lancamento_vinculos_owner ON public.lancamento_vinculos;
CREATE POLICY lancamento_vinculos_owner ON public.lancamento_vinculos
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

-- Estornos antigos: a ligação estava só na anotação "AUTO_REEMBOLSO:<id>".
INSERT INTO public.lancamento_vinculos (user_id, origem_id, destino_id, valor, tipo, anotacao)
SELECT r.user_id, r.id, o.id, abs(r.valor), 'reembolso', 'Migrado do estorno automático'
FROM public.lancamentos r
JOIN public.lancamentos o
  ON o.id::text = substring(r.anotacao FROM length('AUTO_REEMBOLSO:') + 1)
 AND o.user_id = r.user_id
WHERE r.anotacao LIKE 'AUTO\_REEMBOLSO:%'
  AND substring(r.anotacao FROM length('AUTO_REEMBOLSO:') + 1)
      ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
ON CONFLICT (origem_id, destino_id) DO NOTHING;
