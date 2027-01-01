#!/usr/bin/env bash
# Installs Plasma and logs in automatically with Wayland.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -qy --no-install-recommends \
  plasma-desktop plasma-workspace kwin-wayland sddm sddm-theme-breeze breeze \
  konsole dolphin kde-spectacle falkon systemsettings \
  xdg-desktop-portal-kde pipewire pipewire-pulse wireplumber \
  dbus-user-session fonts-noto-core fonts-noto-color-emoji mesa-utils \
  libnss3 libgtk-3-0t64 libgbm1 libasound2t64 libnotify4 xdg-utils qdbus-qt6 locales

sed -i 's/^# *es_ES.UTF-8/es_ES.UTF-8/' /etc/locale.gen
locale-gen
update-locale LANG=es_ES.UTF-8

mkdir -p /etc/sddm.conf.d
cat > /etc/sddm.conf.d/autologin.conf <<'CONF'
[Autologin]
User=vagrant
Session=plasma
CONF

# A locked or sleeping screen would interrupt the tests.
install -d -o vagrant -g vagrant /home/vagrant/.config
cat > /home/vagrant/.config/kscreenlockerrc <<'CONF'
[Daemon]
Autolock=false
LockOnResume=false
CONF
cat > /home/vagrant/.config/powerdevilrc <<'CONF'
[AC][Display]
TurnOffDisplayWhenIdle=false
[AC][SuspendAndShutdown]
AutoSuspendAction=0
CONF
chown vagrant:vagrant /home/vagrant/.config/{kscreenlockerrc,powerdevilrc}

systemctl set-default graphical.target
systemctl enable sddm
systemctl restart sddm
