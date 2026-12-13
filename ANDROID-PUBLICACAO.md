# Publicação definitiva — Ubuntu 22.04
## Antes de tudo
Salve projetos no servidor, exporte MP4 e ZIP para a galeria/armazenamento externo. O APK debug pode exigir uma única desinstalação por certificado diferente. Depois preserve com.petherson.avc e a mesma chave. Nenhum deployment é automático.
## Etapa A: preparação (sem alterar serviços)
O procedimento offline foi testado em Ubuntu 22.04 com Python 3.10, JDK 17 headless e ferramentas Ubuntu apksigner/aapt/zipalign no workflow 49144900311. JDK 21/SDK/Gradle permanecem no GitHub Actions. Confira o plano apt e espaço; se faltar memória/disco, interrompa.
```bash
sudo apt-get update
sudo apt-get install --no-install-recommends git gh python3 python3-venv openjdk-17-jdk-headless apksigner aapt zipalign gnupg openssl ca-certificates
gh auth login
gh repo clone pethersonzada/ai-video-creator-frontend avc-release -- --branch feat/cinema-engine-v2 --single-branch
cd avc-release
bash deploy/android/prepare-owner-release.sh
```
Se checkout existe, use git status e git pull --ff-only na branch correta; não use reset. Se Java aponta para versão antiga, ajuste PATH da sessão para JDK 17. O script verifica versões, espaço, workflows e checksum, baixa o APK unsigned 0.1.0-exp.18 e backend 40ad51a, baixa scripts de manutenção fixados por revisão e Git blob, gera chave PKCS12 se inexistente, testa backup GPG, assina e gera manifesto/assetlinks. Senha sem eco; GPG pede senha independente. Chave permanece na VM. Não armazene secrets no GitHub por padrão. Backup .gpg e checksum devem ser copiados para fora da VM.
Resultado em ~/.avc-candidates/android-49143142919-backend-49142097689. Compartilhe apenas assetlinks.json ou fingerprint público para preparação do domínio, nunca a chave.
## Etapa B: diagnóstico read-only
```bash
release="$HOME/.avc-candidates/android-49143142919-backend-49142097689"
sudo bash "$release/maintenance/candidate-preflight.sh"
```
Verifica serviço, memória, banco, RLS, fila, formato da chave BYOK, configuração Google e CORS sem mostrar valores. Acesso SSH direto não está disponível ao agente; operação existente é restrita.
## Etapa C: somente após autorização expressa e revisão do diagnóstico
O backend usa apenas um serviço existente; janela exige fila vazia e backup. Script de ativação exige confirmação local ATIVAR-40ad51a e valida hash exato, backup criptografado/restauração isolada no mesmo PostgreSQL (banco até 128 MiB, 2 GiB de disco livre), migrações, CORS, prontidão e rollback de código/configuração. Nenhuma mudança Caddy/Vercel.
```bash
sudo bash "$release/maintenance/activate-candidate.sh" "$release/backend"
```
Apenas depois de backend aprovado:
```bash
sudo bash deploy/android/publish-owner-release.sh "$release/android" "$HOME/.avc-android-signing/owner-cert.der"
```
Exige PUBLICAR-ANDROID, verifica assinatura, publica APK por hash, manifesto assinado e fragmento Caddy validado. Confere HTTPS e Range, restaura Caddyfile se falhar. Apenas os APKs e manifestos são públicos; nunca publique pasta inteira. Primeira instalação usa APK definitivo. Após aprovação do domínio, publique assetlinks.json com fingerprint definitivo e callback HTTPS no frontend; GET 200 JSON sem redirects, Android verified e login real. Não associe debug. Preserve autenticação por senha.
## Próximas versões
Use somente o mesmo workflow Android e versionCode maior. Assinatura offline: AVC_BUILD_TOOLS=/usr/bin bash deploy/android/sign-offline-candidate.sh RUN_ID NOVO_DIRETORIO experimental 'Changelog'. Após autorização, publique com publisher. Não gere chave nova. APK rollback exige versão maior com código corrigido; nunca downgrade. Canal stable só após homologação física. Não force instalação silenciosa; PackageInstaller usa confirmação nativa. Consulta de update funciona deslogado; nenhuma chave GitHub embutida.
## Limites e evidências
Emulador 49143717033 instalou APK mas UIAutomator retornou apenas WebView, não comprovou tela nem upgrade. Não retire FLAG_SECURE para contornar. Use aparelho físico. Assinatura definitiva, autorização, Google, BYOK e atualização N→N+1 física permanecem dependentes do proprietário. Veja FIRST-VIDEO.md.
