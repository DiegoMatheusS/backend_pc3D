#!/usr/bin/env bash
# Baixa a versão mais nova do GitHub e reconstrói os serviços.
set -euo pipefail
BASE=/opt/criabyte
git -C "$BASE/backend_pc3D" pull --ff-only
git -C "$BASE/ProjetoIA" pull --ff-only
cd "$BASE/backend_pc3D/deploy/oracle"
docker compose up -d --build
docker image prune -f >/dev/null
docker compose ps
