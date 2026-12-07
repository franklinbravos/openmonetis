-- Tags de lançamentos.
--
-- A categoria diz O QUE foi o gasto (Restaurante, Mercado); a tag diz em que
-- CONTEXTO ele aconteceu (a viagem para Fortaleza, a reforma da cozinha, o
-- casamento). Um lançamento tem uma categoria e quantas tags quiser, então dá
-- para somar a viagem inteira sem perder a categoria de cada gasto.

CREATE TABLE IF NOT EXISTS public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  nome text NOT NULL,
  cor text,
  anotacao text,
  arquivada boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT tags_nome_check CHECK (char_length(btrim(nome)) BETWEEN 1 AND 40)
);

CREATE INDEX IF NOT EXISTS tags_user_id_idx ON public.tags (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS tags_user_nome_key
  ON public.tags (user_id, lower(btrim(nome)));

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tags_owner ON public.tags;
CREATE POLICY tags_owner ON public.tags
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

CREATE TABLE IF NOT EXISTS public.lancamento_tags (
  lancamento_id uuid NOT NULL REFERENCES public.lancamentos(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY (lancamento_id, tag_id)
);

CREATE INDEX IF NOT EXISTS lancamento_tags_tag_id_idx ON public.lancamento_tags (tag_id);
CREATE INDEX IF NOT EXISTS lancamento_tags_user_id_idx ON public.lancamento_tags (user_id);

ALTER TABLE public.lancamento_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lancamento_tags_owner ON public.lancamento_tags;
CREATE POLICY lancamento_tags_owner ON public.lancamento_tags
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
