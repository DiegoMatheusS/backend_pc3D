#!/usr/bin/env bash
# Prepara uma VM Ubuntu (Oracle Always Free, ARM) para rodar o Criabyte.
# Rode uma vez: bash instalar.sh
set -euo pipefail

BASE=/opt/criabyte
sudo mkdir -p "$BASE"
sudo chown "$USER":"$USER" "$BASE"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

# As imagens Ubuntu da Oracle bloqueiam tudo no iptables além do SSH.
for porta in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$porta" -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport "$porta" -j ACCEPT
done
sudo apt-get update -y && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent git
sudo netfilter-persistent save

for repo in backend_pc3D ProjetoIA; do
  if [ -d "$BASE/$repo/.git" ]; then
    git -C "$BASE/$repo" pull --ff-only
  else
    git clone "https://github.com/DiegoMatheusS/$repo.git" "$BASE/$repo"
  fi
done

cd "$BASE/backend_pc3D/deploy/oracle"
[ -f .env ] || cp .env.example .env
touch backend.env projetoia.env
chmod 600 .env backend.env projetoia.env
mkdir -p backups

# Backup diário do banco às 4h (horário da VM), mantendo 7 dias.
( crontab -l 2>/dev/null | grep -v criabyte-backup; \
  echo "0 4 * * * bash $BASE/backend_pc3D/deploy/oracle/backup.sh >> $BASE/backup.log 2>&1 # criabyte-backup" ) | crontab -

echo "Pronto. Preencha .env, backend.env e projetoia.env em $PWD e rode: bash atualizar.sh"
