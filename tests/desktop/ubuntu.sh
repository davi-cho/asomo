#!/usr/bin/env bash
# Installs the desktop of Ubuntu and logs in automatically with Wayland. It keeps the default
# restrictions of AppArmor, which stop the sandbox of programs without a profile.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -qy --no-install-recommends \
  ubuntu-session gdm3 gnome-shell-extension-appindicator \
  gnome-terminal nautilus xdg-desktop-portal-gnome yaru-theme-icon yaru-theme-gtk \
  yaru-theme-gnome-shell dbus-user-session dconf-cli xdg-utils fonts-ubuntu language-pack-es
update-locale LANG=es_ES.UTF-8

cat > /etc/gdm3/custom.conf <<'CONF'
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
