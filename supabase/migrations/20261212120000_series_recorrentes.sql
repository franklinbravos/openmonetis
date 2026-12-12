-- Estado de séries recorrentes.
--
-- A série continua sendo o conjunto de lançamentos com o mesmo series_id. Esta
-- tabela guarda o que o gerador de recorrências sem fim precisa além deles:
--   periodo_final    último mês da série (encerrada); null = sem fim
--   periodos_pulados meses excluídos de propósito, que o gerador não recria
--                    ("YYYY-MM" ou "YYYY-MM:<pessoa>")
--   modelo           valores vigentes por pessoa a partir de um mês, gravados
--                    quando a série é editada "daqui para frente"

CREATE TABLE IF NOT EXISTS public.series_recorrentes (
  series_id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  periodo_final text,
  periodos_pulados jsonb NOT NULL DEFAULT '[]'::jsonb,
  modelo jsonb,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT series_recorrentes_periodo_final_check
    CHECK (periodo_final IS NULL OR periodo_final ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

CREATE INDEX IF NOT EXISTS series_recorrentes_user_id_idx
  ON public.series_recorrentes (user_id);

ALTER TABLE public.series_recorrentes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS series_recorrentes_owner ON public.series_recorrentes;
CREATE POLICY series_recorrentes_owner ON public.series_recorrentes
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
