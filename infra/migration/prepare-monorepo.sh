#!/usr/bin/env bash
# Local preparation only. No push, deploy, production secret or host mutation.
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo "usage: $0 NEW_DIR ARCH_COMMIT WORK_COMMIT BACKEND_COMMIT"; exit 2; }
dest="$1"; arch="$2"; work="$3"; backend="$4"
[[ ! -e "$dest" && "$arch" =~ ^[0-9a-f]{40}$ && "$work" =~ ^[0-9a-f]{40}$ && "$backend" =~ ^[0-9a-f]{40}$ ]] || exit 2
command -v git >/dev/null
command -v gitleaks >/dev/null
git filter-repo --version >/dev/null
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
q="$scratch/quarantine.git"
git init --bare "$q"
git -C "$q" fetch --no-tags https://github.com/pethersonzada/ai-video-creator-frontend.git '+refs/heads/*:refs/heads/archive/frontend/*'
git -C "$q" fetch --no-tags https://github.com/pethersonzada/ai-video-creator-backend.git '+refs/heads/*:refs/heads/archive/backend/*'
backend_floor=64236a0910dc888dd0842258730ee8cdd72f10f1
atelier=8b88b45f4f33692ef96e4755d6112cab0ddf5a2f
git -C "$q" merge-base --is-ancestor "$arch" refs/heads/archive/frontend/architecture/native-monorepo-bootstrap
git -C "$q" merge-base --is-ancestor "$work" refs/heads/archive/frontend/feat/android-native-ui
git -C "$q" merge-base --is-ancestor "$backend_floor" "$backend"
git -C "$q" merge-base --is-ancestor "$backend" refs/heads/archive/backend/fix/byok-stage-diagnostics
git -C "$q" merge-base --is-ancestor "$atelier" refs/heads/archive/frontend/feat/cinema-art-proof
# Never push quarantine. Scan the original history before any filtering; do not suppress findings.
# Redacted reports remain outside the repository and must never become artifacts.
# Stop before import if the scan finds a credential. Revoke/rotate through its provider,
# then review the exact affected paths and extend the exclusion policy before retrying.
if ! gitleaks git --redact=100 --exit-code 1 --log-opts="--all --full-history" "$q"; then
  echo "Original history audit blocked import; review findings and rotate any real credentials first." >&2
  exit 1
fi
# Remove prohibited paths from all imported history, even if no match was found.
git -C "$q" filter-repo --force --prune-empty never --prune-degenerate never --invert-paths --path-regex '(?i)(^|/)([.]env($|[.])|kaggle[.]json$|credentials[.]json$|id_rsa($|[.])|id_ed25519($|[.])|[^/]*[.](pem|key|p12|pfx|jks|keystore|bundle)$)'
gitleaks git --redact --exit-code 1 --log-opts="--all --full-history" "$q"
mapfile="$q/filter-repo/commit-map"
test -f "$mapfile"
mapped() { awk -v old="$1" '$1==old && $2 !~ /^0+$/ { print $2; found=1 } END{if(!found)exit 1}' "$mapfile"; }
arch2="$(mapped "$arch")"; work2="$(mapped "$work")"; back2="$(mapped "$backend")"; art2="$(mapped "$atelier")"
git init "$dest"
git -C "$dest" fetch --no-tags "$q" '+refs/heads/archive/*:refs/heads/archive/*'
git -C "$dest" switch -c main "$arch2"
cd "$dest"
git merge --no-ff --no-edit "$work2"
# Preserve backend ancestry and import its tree under services/api.
git merge --allow-unrelated-histories -s ours --no-commit "$back2"
rm -f services/api/README-MIGRATION.md
git rm --cached -f services/api/README-MIGRATION.md
git read-tree --prefix=services/api/ -u "$back2^{tree}"
git commit -m "Import reviewed API history and source under services/api"
mkdir -p infra/legacy/frontend-workflows infra/legacy/backend-workflows docs/legacy/frontend packages/engine/legacy-python
# The staging README stubs are replaced by source snapshots.
git rm -f apps/web/README-MIGRATION.md
rmdir apps/web
 git mv web apps/web
git mv film packages/engine/legacy-film
git mv deploy infra/legacy/frontend-deploy
git mv services/api/.github/workflows infra/legacy/backend-workflows/workflows
for f in .github/workflows/*; do
  case "$(basename "$f")" in
    native-bootstrap-ci.yml|native-android-ui.yml) ;;
    *) git mv "$f" infra/legacy/frontend-workflows/ ;;
  esac
done
for f in ./*.md; do
  [ "$(basename "$f")" = AGENTS.md ] || git mv "$f" docs/legacy/frontend/
done
for f in app.py auto_video.py requirements*.txt; do git mv "$f" packages/engine/legacy-python/; done
# Preserve Ateliê experiment as its own history parent; import only its own source.
git add -A
git commit -m "Relocate legacy web and deployment source without activating old workflows"
git merge --allow-unrelated-histories -s ours --no-commit "$art2"
git read-tree --prefix=packages/atelier/web/ -u "$art2:web/atelier"
git read-tree --prefix=packages/atelier/tools/ -u "$art2:atelier-tools"
for f in ATELIER.md ATELIER-INTEGRATION.md ART-PROOF.md RIG-ART-PROOF.md; do
  git show "$art2:$f" > "packages/atelier/$f"
done
cp "$mapfile" docs/MIGRATION-COMMIT-MAP.txt
git add packages/atelier docs/MIGRATION-COMMIT-MAP.txt
git commit -m "Preserve isolated Ateliê source and sanitized historical commit map"
gitleaks git --redact --exit-code 1 --log-opts="--all --full-history" .
gitleaks dir --redact --exit-code 1 .
git fsck --full
echo "LOCAL MIGRATION READY FOR REVIEW. No remote added, no push, no publication."

