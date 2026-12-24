#!/usr/bin/env bash
set -euo pipefail

# Lumina Quant — 绿云服务器 (GreenCloud VPS) 一键部署脚本
# 用法：chmod +x deploy-greencloud.sh && ./deploy-greencloud.sh

PORT="${PORT:-3001}"
echo "==> [1/3] 安装依赖并构建前端生产包..."
npm ci
npm run build

echo "==> [2/3] 检查 PM2 进程管理器..."
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

echo "==> [3/3] 启动 Lumina Quant 后端服务 (端口 ${PORT})..."
pm2 delete lumina-quant >/dev/null 2>&1 || true
PORT="${PORT}" pm2 start npx --name lumina-quant -- tsx server/index.ts
pm2 save

IP=$(curl -s4 ifconfig.me || echo "你的绿云IP")
echo ""
echo "部署完成！请在手机 Lumina Quant App -> 左上角「设置」->「绿云服务器后端地址」中填入："
echo "  http://${IP}:${PORT}"
echo "（如果已配置域名和 Nginx HTTPS，推荐填入 https://你的域名 ）"
