#!/bin/bash
sudo tee /opt/myapp/deploy.sh >/dev/null <<'EOS'
#!/bin/bash
set -e
cd /opt/myapp
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
docker image prune -f
EOS
sudo chmod 750 /opt/myapp/deploy.sh
sudo chown deployer:deployer /opt/myapp/deploy.sh

sudo RESTRICT_CMD=/opt/myapp/deploy.sh bash scripts/setup-deployer.sh
