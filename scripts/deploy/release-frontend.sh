#!/usr/bin/env bash
# Usage: bash release-frontend.sh /absolute/path/candidate.jar current_sha256 candidate_sha256
set -euo pipefail
umask 077
app=/opt/xgsz-website/app.jar
candidate=${1:?candidate jar required}
base=http://127.0.0.1:8080
exec 9>/opt/xgsz-website/.release.lock
flock -n 9
[[ $2 =~ ^[0-9a-f]{64}$ && $3 =~ ^[0-9a-f]{64}$ ]]
printf '%s  %s\n' "$2" "$app" "$3" "$candidate" | sha256sum -c -
python3 - "$app" "$candidate" <<'PY'
import hashlib,sys,zipfile
def backend(path):
    with zipfile.ZipFile(path) as jar:
        if jar.testzip() or len(set(jar.namelist())) != len(jar.namelist()):
            raise SystemExit('Invalid archive')
        return {n:hashlib.sha256(jar.read(n)).digest() for n in jar.namelist()
                if not n.startswith('BOOT-INF/classes/static/')}
if backend(sys.argv[1]) != backend(sys.argv[2]):
    raise SystemExit('Refusing a backend change')
PY
backup=$(mktemp -d "/opt/xgsz-website/frontend-backup-$(date +%Y%m%d-%H%M%S)-XXXX")
echo "Backup $backup"
cp -a "$app" /opt/xgsz-website/app.env /etc/systemd/system/xgsz-website.service "$backup/"
fetch() { curl -fsS --max-time 8 "$base$1"; }
fetch /api/public/content > "$backup/before.json"
ready() {
  for attempt in $(seq 1 60); do
    if fetch /api/health 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin); sys.exit(0 if r["code"]==0 and r["data"]["status"]=="ok" and r["data"]["database"]=="MySQL" else 1)' 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}
rollback() {
  trap - EXIT
  echo 'Restoring previous website package' >&2
  cp -a "$backup/app.jar" "$backup/restore.jar"
  mv -f "$backup/restore.jar" "$app"
  systemctl restart xgsz-website
  ready
  echo 'Rollback healthy' >&2
  exit 1
}
cp "$candidate" "$backup/new.jar"
chmod --reference="$app" "$backup/new.jar"
chown --reference="$app" "$backup/new.jar"
printf '%s  %s\n' "$3" "$backup/new.jar" | sha256sum -c -
trap rollback EXIT
mv -f "$backup/new.jar" "$app"
systemctl restart xgsz-website
ready
fetch /api/public/content > "$backup/after.json"
python3 - "$backup" "$app" <<'PY'
import json,sys,zipfile,urllib.request,re
def read(name):
    with open(sys.argv[1]+'/'+name+'.json',encoding='utf8') as f:
        return json.load(f)['data']
old,new=read('before'),read('after')
for key in ('products','market','pages','services','settings'):
    if old.get(key) and not new.get(key):
        raise SystemExit('Missing public data: '+key)
print('Public content unchanged:',old==new)
with zipfile.ZipFile(sys.argv[2]) as jar:
    def check(path):
        with urllib.request.urlopen('http://127.0.0.1:8080/'+path,timeout=8) as r:
            data=r.read()
        if data!=jar.read('BOOT-INF/classes/static/'+(path or 'index.html')):
            raise SystemExit('Asset mismatch: '+path)
        return data
    for page in ('','admin.html'):
        for asset in re.findall(r'["\x27]/(assets/[\w.-]+\.(?:css|js))',check(page).decode()):
            check(asset)
PY
systemctl is-active xgsz-website
sha256sum "$app"
trap - EXIT
