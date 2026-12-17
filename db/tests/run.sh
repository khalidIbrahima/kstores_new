#!/usr/bin/env bash
# Rejoue les Lots 0, 1 et 2 et les promotions sur un Postgres jetable (créé dans un dossier temporaire, effacé à la fin).
# Usage : db/tests/run.sh   (Postgres 16 installé ; lancé en root, le serveur tourne sous l'utilisateur postgres)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DB="$(cd "$HERE/.." && pwd)"
BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
WORK="$(mktemp -d)"; chmod 777 "$WORK"
PORT=55432
AS=""; [ "$(id -u)" = 0 ] && AS="runuser -u postgres --"
cleanup() { $AS "$BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

$AS "$BIN/initdb" -D "$WORK/data" -U postgres --auth=trust >/dev/null
$AS "$BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" start -w >/dev/null
PSQL=("$BIN/psql" -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1)

echo "1. Supabase minimal + état avant"
"${PSQL[@]}" -f "$HERE/supabase-mini.sql" -f "$HERE/schema-avant.sql" -f "$HERE/promotions-avant.sql"

for run in 1 2; do
  echo "2.$run. Étape 1 (create_order), passage $run"
  "${PSQL[@]}" -f "$DB/securite-commandes-1-create-order.sql"
done
"${PSQL[@]}" -v phase=creation -f "$HERE/securite-commandes.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'

for run in 1 2; do
  echo "3.$run. Lots 1-2 (visites, campagnes, paniers, historique), passage $run"
  "${PSQL[@]}" -f "$DB/visites-campagnes-paniers.sql"
done
"${PSQL[@]}" -v phase=creation -f "$HERE/visites-campagnes-paniers.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'

for run in 1 2; do
  echo "3b.$run. Promotions (dates, arrondi, prix payé), passage $run"
  "${PSQL[@]}" -f "$DB/promotions.sql"
done
"${PSQL[@]}" -f "$HERE/promotions.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'

for run in 1 2; do
  echo "3c.$run. Adresses des fiches produit, passage $run"
  "${PSQL[@]}" -f "$DB/adresses-produits.sql"
done
"${PSQL[@]}" -f "$HERE/adresses-produits.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'

for run in 1 2; do
  echo "4.$run. Fermetures (Lot 0 étape 2, puis anciennes tables de suivi), passage $run"
  "${PSQL[@]}" -f "$DB/securite-commandes-2-fermeture.sql" | sed 's/^/   /'
  "${PSQL[@]}" -f "$DB/visites-campagnes-paniers-2-fermeture.sql" | sed 's/^/   /'
done
"${PSQL[@]}" -v phase=fermeture -f "$HERE/securite-commandes.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
"${PSQL[@]}" -v phase=fermeture -f "$HERE/visites-campagnes-paniers.test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "Tous les tests SQL sont passés."
