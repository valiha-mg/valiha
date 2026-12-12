#!/bin/bash
# One-time setup of the VPS for the deploy of Valiha (docs/DEPLOYMENT.md). Safe to run again.
#   sudo bash setup-vps.sh [folder with valiha-receive and valiha-deploy.pub]
# Why:
# - The CI logs in as valiha-deploy, a system account that can write only in data/valiha.
#   It cannot write in its home, so it cannot change its authorized_keys.
# - root owns the forced command and authorized_keys: the key can run valiha-receive only.
# - "restrict" stops port forwarding, agent forwarding, X11 and the terminal.
set -euo pipefail

SRC=${1:-$(dirname "$(readlink -f "$0")")}
USER_NAME=valiha-deploy
HOME_DIR=/var/lib/valiha-deploy
DATA=/home/donovan/dockers/nginx/data/valiha

[[ $EUID -eq 0 ]] || { echo "Run as root: sudo bash $0 [folder]" >&2; exit 1; }
PUB=$SRC/valiha-deploy.pub
[[ -f $SRC/valiha-receive && -f $PUB ]] || { echo "$SRC must contain valiha-receive and valiha-deploy.pub" >&2; exit 1; }
if [[ $(grep -c '' "$PUB") -ne 1 ]] || ! grep -qE '^ssh-ed25519 [A-Za-z0-9+/]+={0,3}( [^[:cntrl:]]*)?$' "$PUB"; then
  echo "$PUB must be one line: ssh-ed25519 <base64> [comment]" >&2; exit 1
fi

if ! id "$USER_NAME" >/dev/null 2>&1; then
  useradd --system --home-dir "$HOME_DIR" --create-home --shell /bin/bash "$USER_NAME"
  echo "created user $USER_NAME"
fi
chown root:root "$HOME_DIR"
chmod 755 "$HOME_DIR"

install -o root -g root -m 755 "$SRC/valiha-receive" /usr/local/bin/valiha-receive
install -d -o "$USER_NAME" -g "$USER_NAME" -m 755 "$DATA" "$DATA/releases"
# /home/donovan is 700: let the account go through it, not read it. The other folders of the path are 755.
setfacl -m "u:$USER_NAME:x" /home/donovan

install -d -o root -g "$USER_NAME" -m 750 "$HOME_DIR/.ssh"
printf 'restrict,command="/usr/local/bin/valiha-receive" %s\n' "$(cat "$PUB")" > "$HOME_DIR/.ssh/authorized_keys"
chown root:"$USER_NAME" "$HOME_DIR/.ssh/authorized_keys"
chmod 640 "$HOME_DIR/.ssh/authorized_keys"

echo "home $HOME_DIR: root:root 755"
echo "installed /usr/local/bin/valiha-receive (root, 755)"
echo "folders $DATA and $DATA/releases: $USER_NAME, 755"
echo "ACL u:$USER_NAME:x on /home/donovan"
echo "$HOME_DIR/.ssh/authorized_keys: one key, forced command valiha-receive"
