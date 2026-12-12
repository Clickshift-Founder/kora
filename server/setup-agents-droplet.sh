#!/usr/bin/env bash
# One-time setup for the agents droplet (134.209.175.137, Ubuntu 24.04, 1 GB).
# Run as root:  bash setup-agents-droplet.sh
# Opens no web ports: Kora talks out to Telegram and the AI APIs, nothing talks in except SSH.
set -euo pipefail
hostnamectl set-hostname agents
export DEBIAN_FRONTEND=noninteractive
apt-get update && apt-get -y upgrade
apt-get -y install ufw fail2ban unattended-upgrades git curl ffmpeg fonts-dejavu fonts-liberation build-essential
# Firewall: SSH only
ufw default deny incoming && ufw default allow outgoing && ufw allow OpenSSH && ufw --force enable
systemctl enable --now fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades
# 2 GB swap so 1 GB RAM survives image and video work
if [ ! -f /swapfile ]; then fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf
# Node 22 + PM2
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get -y install nodejs
npm install -g pm2
# A non-root user for the agents
id agents >/dev/null 2>&1 || adduser --disabled-password --gecos "" agents
mkdir -p /home/agents/.ssh && cp ~/.ssh/authorized_keys /home/agents/.ssh/ 2>/dev/null || true
chown -R agents:agents /home/agents/.ssh && chmod 700 /home/agents/.ssh
echo; echo "Done. Check:"; ufw status; free -h; node -v; pm2 -v
