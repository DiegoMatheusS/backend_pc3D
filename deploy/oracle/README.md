# Criabyte na Oracle Cloud (Always Free)

Roda **Postgres + backend + ProjetoIA + Caddy (HTTPS)** numa VM ARM grátis da Oracle.
O frontend continua no Cloudflare Pages.

## 1. VM

- Home region: a escolhida no cadastro (só ela tem a cota grátis).
- Shape `VM.Standard.A1.Flex`, 2 OCPUs e 12 GB (limite grátis em 2026), Ubuntu 24.04 aarch64.
- Security List da sub-rede pública: liberar TCP 80 e 443 de `0.0.0.0/0`.
- **Não** fazer upgrade para Pay As You Go.

## 2. Instalação (uma vez, na VM)

```bash
curl -fsSL https://raw.githubusercontent.com/DiegoMatheusS/backend_pc3D/main/deploy/oracle/instalar.sh -o instalar.sh
bash instalar.sh            # instala Docker, abre 80/443 no iptables, clona os repositórios e agenda o backup
exit                        # saia e entre de novo no SSH para o grupo docker valer
```

## 3. Variáveis (em `/opt/criabyte/backend_pc3D/deploy/oracle`)

| Arquivo | Conteúdo |
|---|---|
| `.env` | `POSTGRES_PASSWORD`, `API_DOMAIN`, `IA_DOMAIN` |
| `backend.env` | mesmas variáveis do serviço backend no Railway, **exceto** `DATABASE_URL`, `PRODUTO_IA_URL` e `PORT` (o compose define) |
| `projetoia.env` | mesmas variáveis do ProjetoIA no Railway, **exceto** `PORT` e `ML_TOKEN_STORE_PATH`; `ML_REDIRECT_URI` passa a ser `https://<IA_DOMAIN>/mercadolivre/oauth/callback` |

Os três arquivos ficam com permissão 600 e estão no `.gitignore`.

## 4. Subir / atualizar

```bash
bash atualizar.sh   # git pull dos dois repositórios + docker compose up -d --build
```

## 5. Copiar o banco do Railway (uma vez, na virada)

```bash
pg_dump "<DATABASE_URL pública do Railway>" -Fc -f railway.dump   # na sua máquina ou na VM
docker compose cp railway.dump postgres:/tmp/railway.dump
docker compose exec postgres pg_restore -U criabyte -d criabyte --no-owner --clean --if-exists /tmp/railway.dump
```

## 6. DNS no Cloudflare

- `api` e `ia` → registro A com o IP público da VM, **DNS only** (nuvem cinza) para o Caddy emitir o certificado.
- No app do Mercado Livre (developers), trocar a URL de redirecionamento para o novo `ML_REDIRECT_URI` e refazer o login OAuth no admin.

## 7. Backup e cuidados

- `backup.sh` roda todo dia às 4h e guarda 7 dias em `backups/`. Copie de vez em quando para fora da VM.
- A Oracle pode recolher VM grátis ociosa (CPU, rede e memória abaixo de 20% por 7 dias). Com backup fora da VM, recriar é só repetir os passos acima.
- Logs: `docker compose logs -f backend` / `projetoia`.
