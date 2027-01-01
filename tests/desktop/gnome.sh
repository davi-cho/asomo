#!/usr/bin/env bash
# Installs GNOME and logs in automatically with Wayland. The extension that shows tray icons is
# installed but not enabled, because GNOME does not include it.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -qy --no-install-recommends \
  gnome-shell gnome-session gdm3 gnome-control-center gnome-settings-daemon \
  gnome-terminal nautilus gnome-shell-extension-prefs gnome-shell-extension-appindicator \
  xdg-desktop-portal-gnome xdg-desktop-portal-gtk pipewire pipewire-pulse wireplumber \
  gstreamer1.0-pipewire epiphany-browser adwaita-icon-theme \
  dbus-user-session dconf-cli fonts-noto-core fonts-noto-color-emoji mesa-utils \
  libnss3 libgtk-3-0t64 libgbm1 libasound2t64 libnotify4 libnotify-bin xdg-utils locales

sed -i 's/^# *es_ES.UTF-8/es_ES.UTF-8/' /etc/locale.gen
locale-gen
update-locale LANG=es_ES.UTF-8

cat > /etc/gdm3/daemon.conf <<'CONF'
[daemon]
AutomaticLoginEnable=true
AutomaticLogin=vagrant
CONF

# A locked or sleeping screen would interrupt the tests.
mkdir -p /etc/dconf/db/local.d /etc/dconf/profile
printf 'user-db:user\nsystem-db:local\n' > /etc/dconf/profile/user
cat > /etc/dconf/db/local.d/00-asomo <<'CONF'
[org/gnome/desktop/session]
idle-delay=uint32 0
[org/gnome/desktop/screensaver]
lock-enabled=false
[org/gnome/settings-daemon/plugins/power]
sleep-inactive-ac-type='nothing'
CONF
dconf update

systemctl set-default graphical.target
