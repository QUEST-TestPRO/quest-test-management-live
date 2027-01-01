#!/usr/bin/env bash
# Uploads the public site files to Bluehost over encrypted FTP. Nothing on the server is deleted.
# Needs FTP_SERVER, FTP_USER and LFTP_PASSWORD in the environment. The FTP account's own
# directory decides where the site lands, so the address can change without editing this file.
# With "check" as the first argument it only signs in and looks at the folder. It uploads nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

for name in FTP_SERVER FTP_USER LFTP_PASSWORD; do
  if [ -n "${!name:-}" ]; then echo "$name: saved"; else echo "$name: missing"; fi
done
if [ -z "${FTP_SERVER:-}" ] || [ -z "${FTP_USER:-}" ] || [ -z "${LFTP_PASSWORD:-}" ]; then
  echo "Bluehost secrets are not set, so nothing was uploaded."
  exit 0
fi

# Only these files are public. Anything new must be added here on purpose.
site=$(mktemp -d)
trap 'rm -rf "$site"' EXIT
public=(./*.html .htaccess assets core shared tools)
cp -r "${public[@]}" "$site"/

# Registration and login: on the main site, and on a trial copy in its own folder where new work is tried first.
# Both need the database details, which are kept as repository secrets and written only into the uploaded copy.
missing=""
for name in QUEST_DB_NAME QUEST_DB_USER QUEST_DB_PASSWORD QUEST_MAIL_FROM QUEST_ADMIN_EMAIL; do
  if [ -n "${!name:-}" ]; then echo "$name: saved"; else echo "$name: missing"; missing=yes; fi
done
secret() { printf "base64_decode('%s')" "$(printf '%s' "$1" | base64 -w0)"; }
add_login() { # folder, address
  cp -r account "$1"/
  cat account/gate.htaccess >> "$1/.htaccess"
  rm "$1/account/gate.htaccess"
  cat > "$1/account/config.php" <<PHP
<?php
return [
  'db_host' => 'localhost',
  'db_name' => $(secret "$QUEST_DB_NAME"),
  'db_user' => $(secret "$QUEST_DB_USER"),
  'db_password' => $(secret "$QUEST_DB_PASSWORD"),
  'mail_from' => $(secret "$QUEST_MAIL_FROM"),
  'admin_email' => $(secret "$QUEST_ADMIN_EMAIL"),
  'site_url' => '$2',
];
PHP
}
if [ -z "$missing" ]; then
  trial="$site/trial"
  mkdir "$trial"
  cp -r "${public[@]}" "$trial"/
  add_login "$trial" https://quest.testproeg.com/trial/
  printf '<IfModule mod_headers.c>\nHeader always set X-Robots-Tag "noindex"\n</IfModule>\n' >> "$trial/.htaccess"
  add_login "$site" https://quest.testproeg.com/
else
  echo "Login is skipped until its secrets are saved."
fi

# lftp reads the password from LFTP_PASSWORD, so it never appears in a command line.
connect="set cmd:fail-exit yes; set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate true; set net:max-retries 2; set net:timeout 30; open --env-password --user \"$FTP_USER\" \"ftp://$FTP_SERVER\""

# Safety stop: never upload over the main website. A failed listing also stops here.
listing=$(lftp -c "$connect; cls -1 -a")
if grep -qE '^(\./)?(wp-admin|wp-includes|wp-config\.php|public_html)/?$' <<<"$listing"; then
  echo "This FTP folder holds the main website or the whole hosting account. Point the FTP account at the QUEST folder only."
  exit 1
fi

if [ "${1:-}" = check ]; then
  # The web server's own folders show that this is the folder behind the new address.
  for name in .well-known cgi-bin index.html; do
    if grep -qE "^(\./)?$name/?$" <<<"$listing"; then echo "$name: present"; else echo "$name: absent"; fi
  done
  echo "Signed in over encrypted FTP. Nothing was uploaded."
  exit 0
fi

# The top .htaccess turns login on, so it goes last, when every file it needs is already there.
lftp -c "$connect; mirror --reverse --no-perms --parallel=4 --exclude '^\.htaccess\$' \"$site\" .; put \"$site/.htaccess\" -o .htaccess"
echo "Upload finished."
