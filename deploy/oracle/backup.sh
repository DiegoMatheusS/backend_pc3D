#!/usr/bin/env bash
# Gera um dump do Postgres em ./backups e apaga os com mais de 7 dias.
# Copie os arquivos para fora da VM de vez em quando (a Oracle pode recolher VMs grátis ociosas).
set -euo pipefail
cd "$(dirname "$0")"
arquivo="backups/criabyte-$(date +%Y%m%d-%H%M).dump"
docker compose exec -T postgres pg_dump -U criabyte -d criabyte -Fc > "$arquivo"
find backups -name 'criabyte-*.dump' -mtime +7 -delete
echo "Backup salvo em $arquivo"
