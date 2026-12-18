#!/bin/sh
# Comx B7 — Ubuntu / Linux x64 portable installer.
# Usage:
#   ./install.sh              install for the current user (~/.local/opt/comx-b7)
#   sudo ./install.sh         system-wide install (/opt/comx-b7, SUID sandbox enabled)
#   ./install.sh --system     same as sudo, requires root
#   ./install.sh --user       force per-user install even when run as root
#   ./install.sh --uninstall  remove the selected installation
set -eu
APP_NAME="Comx B7"
SELF="$0"
SRC="$(CDPATH= cd -P "$(dirname "$SELF")" && pwd)"

MODE=""
DO_UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --system) MODE="system" ;;
    --user) MODE="user" ;;
    --uninstall) DO_UNINSTALL=1 ;;
    -h|--help)
      sed -n '2,9p' "$SELF" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "未知参数：$arg（可用：--system --user --uninstall --help）" >&2; exit 2 ;;
  esac
done
if [ -z "$MODE" ]; then
  if [ "$(id -u)" -eq 0 ]; then MODE="system"; else MODE="user"; fi
fi
if [ "$MODE" = "system" ]; then
  if [ "$(id -u)" -ne 0 ]; then echo "系统安装需要 root：sudo ./install.sh --system" >&2; exit 1; fi
  PREFIX="/opt/comx-b7"
  BIN_DIR="/usr/local/bin"
  DATA_HOME="/usr/share"
  DESKTOP_DIR="$DATA_HOME/applications"
  ICON_DIR="$DATA_HOME/icons/hicolor/256x256/apps"
else
  PREFIX="${HOME:?}/.local/opt/comx-b7"
  BIN_DIR="${HOME}/.local/bin"
  DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
  DESKTOP_DIR="$DATA_HOME/applications"
  ICON_DIR="$DATA_HOME/icons/hicolor/256x256/apps"
fi

if [ "$DO_UNINSTALL" -eq 1 ]; then
  case "$PREFIX" in /opt/comx-b7|*/.local/opt/comx-b7) ;; *) echo "拒绝删除异常路径：$PREFIX" >&2; exit 1 ;; esac
  rm -f "$BIN_DIR/comx" "$DESKTOP_DIR/comx-b7.desktop" "$ICON_DIR/comx-b7.png"
  rm -rf "$PREFIX"
  echo "已卸载 $APP_NAME（$PREFIX）。DSH 里的插件与备份未改动。"
  exit 0
fi

if [ ! -x "$SRC/comx-bin" ] || [ ! -f "$SRC/resources/app/package.json" ]; then
  echo "请在解压后的 ComxB7-linux-x64 目录中运行本脚本（缺少 comx-bin 或 resources）。" >&2
  exit 1
fi
if [ "$SRC" != "$PREFIX" ]; then
  case "$PREFIX" in /opt/comx-b7|*/.local/opt/comx-b7) ;; *) echo "异常安装路径：$PREFIX" >&2; exit 1 ;; esac
  rm -rf "$PREFIX"
  mkdir -p "$PREFIX"
  cp -a "$SRC/." "$PREFIX/"
fi
chmod 755 "$PREFIX/comx" "$PREFIX/comx-bin" "$PREFIX/install.sh"
if [ "$MODE" = "system" ]; then
  chown root:root "$PREFIX/chrome-sandbox"
  chmod 4755 "$PREFIX/chrome-sandbox"
else
  chmod 755 "$PREFIX/chrome-sandbox"
fi
mkdir -p "$BIN_DIR" "$DESKTOP_DIR" "$ICON_DIR"
ln -sfn "$PREFIX/comx" "$BIN_DIR/comx"
cp -f "$PREFIX/resources/icon.png" "$ICON_DIR/comx-b7.png"
cat > "$DESKTOP_DIR/comx-b7.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Comx B7
Name[zh_CN]=Comx B7
Comment=Comx-Deepseekharness control panel (Ubuntu/Linux port)
Comment[zh_CN]=Comx-Deepseekharness 本地插件控制台（Ubuntu 移植版）
Exec="$PREFIX/comx" %U
Icon=$ICON_DIR/comx-b7.png
Terminal=false
Categories=Development;Utility;
StartupNotify=true
StartupWMClass=Comx
EOF
chmod 644 "$DESKTOP_DIR/comx-b7.desktop"
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true; fi

echo "已安装 $APP_NAME 到 $PREFIX"
echo "启动命令：comx（或 $BIN_DIR/comx）"
case ":$PATH:" in *":$BIN_DIR:"*) ;; *) echo "提示：$BIN_DIR 不在 PATH 中，请执行 export PATH=\"$BIN_DIR:\$PATH\" 或重新登录。" ;; esac
if [ -x "/opt/DSH NEXT/dsh-desktop-next" ] || [ -x "/opt/DSH Desktop/dsh-desktop" ] || command -v dsh-desktop-next >/dev/null 2>&1 || command -v dsh-desktop >/dev/null 2>&1; then
  echo "已检测到 DSH Desktop（anywhere-labs/dsh-desktop）。首次打开 Comx 后点「打开 DSH」可确认/选择其可执行文件。"
else
  echo "提示：暂未找到 DSH Desktop。请先安装 anywhere-labs/dsh-desktop（Ubuntu 推荐 GitHub Release 的 deb 或 tar.gz）并打开一次完成 profile 初始化，再回到 Comx 点「一键安装」。"
fi
if [ "$MODE" = "user" ]; then
  echo "说明：用户目录无法设置 root 所有的 SUID sandbox，启动器会自动使用 --no-sandbox（Ubuntu 24.04 可直接运行）。"
fi
