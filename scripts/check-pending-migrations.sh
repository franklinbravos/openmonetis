#!/usr/bin/env bash
# Falha se alguma migration de supabase/migrations ainda não foi aplicada no
# banco apontado por SUPABASE_DB_URL. Só leitura: não aplica nada.
#
# O deploy não roda migrations, então publicar código que depende de uma tabela
# que ainda não existe derruba as telas que a consultam.
set -euo pipefail

cd "$(dirname "$0")/.."
MIGRATIONS_DIR="${MIGRATIONS_DIR:-supabase/migrations}"

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
	echo "::warning::SUPABASE_DB_URL ausente — migrations pendentes não foram verificadas."
	exit 0
fi

# O stderr do psql traz host e usuário do banco, e o log da CI é público.
if ! applied="$(PGSSLMODE=require PGCONNECT_TIMEOUT=20 psql "$SUPABASE_DB_URL" \
	--no-psqlrc --no-password --tuples-only --no-align \
	--command 'select version from supabase_migrations.schema_migrations' \
	2>/dev/null)"; then
	echo "::error::Não foi possível ler as migrations aplicadas no Supabase. Confira o secret SUPABASE_DB_URL."
	exit 1
fi

total=0
pending=()
for file in "$MIGRATIONS_DIR"/*.sql; do
	[[ -e "$file" ]] || continue
	total=$((total + 1))
	name="$(basename "$file")"
	grep -qxF "${name%%_*}" <<<"$applied" || pending+=("$name")
done

if ((total == 0)); then
	echo "::error::Nenhuma migration encontrada em ${MIGRATIONS_DIR}."
	exit 1
fi

if ((${#pending[@]} > 0)); then
	echo "::error::${#pending[@]} migration(s) pendente(s) no Supabase: ${pending[*]}. Aplique com 'pnpm supabase:push --db-url <SUPABASE_DB_URL>' e reexecute este workflow."
	exit 1
fi

echo "Nenhuma migration pendente (${total} conferidas)."
