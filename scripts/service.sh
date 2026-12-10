#!/usr/bin/env bash
# 用 launchd 让账本服务在 Mac 登录后自动启动、崩溃后自动重启。
# 用法：pnpm service install | uninstall | restart | status | logs
set -eo pipefail

LABEL="com.miaowang.ledger"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/miaowang-ledger.log"
DOMAIN="gui/$(id -u)"

env_value() {
  [ -f "$ROOT/.env" ] && grep -E "^$1=" "$ROOT/.env" | tail -1 | cut -d= -f2- || true
}

port() {
  local p
  p="$(env_value PORT)"
  echo "${p:-5200}"
}

find_node() {
  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    # shellcheck disable=SC1091
    . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
    local p
    p="$(nvm which 26 2>/dev/null || true)"
    if [ -x "$p" ]; then echo "$p"; return; fi
  fi
  command -v node
}

install() {
  local node
  node="$(find_node)"
  if [ -z "$node" ]; then echo "找不到 node，先装 Node.js 26"; exit 1; fi
  local major
  major="$("$node" -p 'process.versions.node.split(".")[0]')"
  if [ "$major" -lt 26 ]; then echo "需要 Node.js 26 以上，现在是 $("$node" -v)（$node）"; exit 1; fi
  if [ ! -f "$ROOT/dist/client/index.html" ]; then echo "前端还没构建，先运行：pnpm build"; exit 1; fi
  if [ ! -f "$ROOT/.env" ]; then echo "还没有 .env：先 cp .env.example .env，再填 ACCESS_CODE（家庭口令）"; exit 1; fi
  if [ -z "$(env_value ACCESS_CODE)" ]; then echo "⚠️  .env 里 ACCESS_CODE 是空的：账本不设防，只在网络层已经限制访问时这样用"; fi

  mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
  cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$node</string>
    <string>server/index.ts</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key>
  <dict><key>NODE_ENV</key><string>production</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "已安装：$PLIST"
  echo "日志：$LOG"
  sleep 2
  status
}

uninstall() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "已卸载（数据目录没动）"
}

restart() {
  if ! launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then echo "服务还没安装：pnpm service install"; exit 1; fi
  launchctl kickstart -k "$DOMAIN/$LABEL"
  echo "已重启"
  sleep 2
  status
}

status() {
  if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
    launchctl print "$DOMAIN/$LABEL" | grep -E '^\s*(state|pid|last exit code) =' || true
  else
    echo "服务没有安装"
  fi
  if curl -fsS "http://127.0.0.1:$(port)/api/health" >/dev/null 2>&1; then
    echo "接口正常：http://127.0.0.1:$(port)"
  else
    echo "接口没有响应：服务没在跑，或者 .env 里配了 HTTPS / 只监听局域网地址（看日志：pnpm service logs）"
  fi
}

logs() {
  tail -n 100 -f "$LOG"
}

case "${1:-}" in
  install) install ;;
  uninstall) uninstall ;;
  restart) restart ;;
  status) status ;;
  logs) logs ;;
  *) echo "用法：pnpm service install | uninstall | restart | status | logs"; exit 1 ;;
esac
