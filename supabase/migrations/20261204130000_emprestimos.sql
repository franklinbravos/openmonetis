-- Controle de empréstimos de pessoas (dinheiro que a família pegou emprestado).
--
-- Um empréstimo é um credor com várias entradas (o dinheiro que chegou) e
-- várias baixas (os pagamentos de volta). Saldo devedor = entradas − baixas.
-- Cada movimento pode apontar para o lançamento que o representa nas contas
-- (a entrada em "Empréstimo", a baixa em "Pagamento de empréstimo"), para não
-- duplicar dinheiro: o empréstimo só organiza lançamentos que já existem.

CREATE TABLE IF NOT EXISTS public.emprestimos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  credor text NOT NULL,
  descricao text,
  status text NOT NULL DEFAULT 'aberto',
  anotacao text,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT emprestimos_status_check CHECK (status IN ('aberto', 'quitado'))
);

CREATE INDEX IF NOT EXISTS emprestimos_user_id_idx ON public.emprestimos (user_id);

CREATE TABLE IF NOT EXISTS public.emprestimo_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  valor numeric(12, 2) NOT NULL,
  data date NOT NULL,
  lancamento_id uuid REFERENCES public.lancamentos(id) ON DELETE SET NULL,
  anotacao text,
  created_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT emprestimo_movimentos_tipo_check CHECK (tipo IN ('entrada', 'pagamento')),
  CONSTRAINT emprestimo_movimentos_valor_check CHECK (valor > 0)
);

CREATE INDEX IF NOT EXISTS emprestimo_movimentos_emprestimo_id_idx
  ON public.emprestimo_movimentos (emprestimo_id);

-- Um lançamento representa no máximo um movimento de empréstimo.
CREATE UNIQUE INDEX IF NOT EXISTS emprestimo_movimentos_lancamento_id_key
  ON public.emprestimo_movimentos (lancamento_id)
  WHERE lancamento_id IS NOT NULL;

ALTER TABLE public.emprestimos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emprestimo_movimentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS emprestimos_owner ON public.emprestimos;
CREATE POLICY emprestimos_owner ON public.emprestimos
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS emprestimo_movimentos_owner ON public.emprestimo_movimentos;
CREATE POLICY emprestimo_movimentos_owner ON public.emprestimo_movimentos
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
