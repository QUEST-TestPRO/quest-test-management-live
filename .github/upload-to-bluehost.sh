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
cp -r ./*.html .htaccess assets core shared tools "$site"/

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

lftp -c "$connect; mirror --reverse --no-perms --parallel=4 \"$site\" ."
echo "Upload finished."
