# Handoff de arquitetura Android — revisão inicial

## Referências verificadas
- Repositório de staging (privado): https://github.com/pethersonzada/ai-video-creator-frontend/tree/architecture/native-monorepo-bootstrap
- Base Kotlin imutável: 4dc0683569d529631080908fe9ee0992330f63cf.
- Base com política de captura e CI: cb42a556cf2db9b294d0a74a6a19a092e266a67d. CI: https://github.com/pethersonzada/ai-video-creator-frontend/actions/runs/49193493549. Compilação, lint, testes unitários e instrumentação obrigatória em emulador API 35 aprovados nos jobs compile e emulator. Isso valida o scaffold, não a UI integrada nem um release de produção.
- Branch Work: feat/android-native-ui, observada em 1593288fbff85050e7690b858adc7f68886a638e; já tem docs/ANDROID-HANDOFF.md próprio. Não sobrescrevê-lo. Integrar skills, docs e core por merge revisado, sem descartar UI.
- APK 31 fonte c4fda278cd5c14c3771524894a22337d386ca700; distribuição 49190241134. Fonte frontend de produção 9ff46094c6d707110503d76ef4f3af5d43693405. Backend fonte 35da7a5ee73ea2ecf2f3510361cc76678d4d562a, feat/cinema-voice-v2.
- Branches preservadas: feat/cinema-art-proof (8b88b45f4f33692ef96e4755d6112cab0ddf5a2f), lab/kaggle-gpu-probe (a90cdfa56e5a0cdc1d8bbeebc9e3544ffd74cb12), fix/persistent-task-followup (bcb614a20a5370790eaafccc0eb42742a7b9a8b1).

## Estrutura real
apps/android/app contém apenas shell nativo na branch de arquitetura; UI Work na branch própria. core/contracts define DTOs, interfaces, estados e capabilities; core/platform contém NativeApi, Sessions, SessionVault, LocalDatabase, LocalPreferences, MediaProbe, CaptureWindow. Cliente HTTPS usa endpoints existentes e bloqueia redirect/hosts arbitrários. Room contém somente índice de jobs por conta. DataStore guarda preferência não secreta. MediaProbe só lista encoders; não renderiza. Dependência WorkManager disponível, worker de sincronização ainda não integrado. ViewModels da UI pertencem ao Work.

## Compilar e integrar
JDK 17, SDK 35, Gradle 8.9 (SHA256 fixado), Kotlin 2.0.21, AGP 8.7.3, Compose BOM 2024.12.01. Na raiz:
    bash apps/android/gradle/gradle-build.sh :core:contracts:test :app:assembleDebug :app:lintDebug :app:assembleDebugAndroidTest
Com emulador ativo:
    bash apps/android/gradle/gradle-build.sh :app:connectedDebugAndroidTest
A branch Work contém wrapper Gradle; conferir sua distribuição e checksum antes de usar. Debug applicationId com.petherson.avc.nativepreview; release ID com.petherson.avc. VersionCode 32 no scaffold é apenas referência, não autorização de release. Não instalar release de desenvolvimento por cima de 31.
Work implementa telas, ViewModels, navegação, acessibilidade, screenshots e UX; engenharia integra e testa contratos, servidor, worker, assinatura, dados e motor. Não duplicar APIs no app. Não gravar tokens em SavedStateHandle ou Room. Inicialização do motor só após sessão válida e pedido real.

## Contratos
docs/API-CONTRACTS.md descreve endpoints existentes e proposta V2 explicitamente não implantada. packages/contracts é o destino de schemas exportados da fonte Pydantic. Sessions restaura apenas sessão nativa escolhida, expiração atual do servidor 8 h, sem refresh ainda. OAuth Google, cadastro, renovação, eventos, renderização e atualizador aguardam integração nativa; não simular como funcional.
CaptureWindow exige main thread; Work deve proteger rota de credencial antes da composição, observar lifecycle e aplicar DataStore depois de confirmação. Até então manter FLAG_SECURE sempre ligado. Não capturar conteúdo real sensível em CI; screenshot fixture isolada.

## Monorepo
O repositório separado ai-video-creator ainda não foi criado: o conector atual não oferece criação de repositório nem transferência de Git entre repositórios. A branch de staging é uma base de código real, não o monorepo final. Use infra/migration/prepare-monorepo.sh em ambiente Work com acesso Git autenticado, após revisão e com repositório destino privado vazio. O script prepara migração local; não publica, não altera Oracle, não copia .env ou chaves e não altera repositórios originais. Auditoria de todo histórico é obrigatória. Retirar arquivos proibidos pode reescrever SHAs; mapa de commits e originais permanecem para rastreabilidade. Merge do Work só após seu consentimento/commit congelado.

## Critérios de integração
Compilação, lint, unitários, emulador obrigatório; screenshots no Work; API/PG isolados; teste negativo entre contas; sem deploy nem serviços pagos. Antes de release, testar migração 31→nativa sobre instalação existente com certificado permanente e dados preservados, login real Google e senha, BYOK real autorizado, geração, voz, render, exportação, atualização interrompida/retomada e ciclo de vida físico. Atualizador e arquivos WebView/Keystore anteriores ainda precisam de migração explícita; não fazer destructive migration. Os experimentos de Ateliê permanecem preservados e não equivalem a engine nativa pronta.

