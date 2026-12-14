# Android nativo

A branch parte de architecture/native-monorepo-bootstrap. O Compose do Work
foi integrado ao módulo apps/android. O bundle android-native-ui-work.bundle
preserva os objetos Git originais b3f1b14, 44fcd37 e f114874.

O applicationId de produção é com.petherson.avc. O debug usa
com.petherson.avc.nativepreview e pode
coexistir com o APK instalado. A assinatura permanente e os dados do APK
existente não foram alterados. A migração de dados da WebView não está
implementada e deve ser validada antes de uma versão assinada.

O login por senha, restauração opcional via Android Keystore, logout e consultas
de projetos, tarefas e provedores usam os contratos da base de arquitetura. As telas
de geração, notificações, edição de provedores e atualizador aguardam ligação
aos contratos correspondentes. Nenhuma produção ou publicação é iniciada pelo CI.

Execute com JDK 17 e SDK 35: cd apps/android, ./gradlew :app:assembleDebug
:app:lintDebug :core:contracts:test e, com emulador, :app:connectedDebugAndroidTest.
O workflow Native Android UI reúne relatórios e imagens de fixtures locais
usando o emulador API 35. A Activity real mantém FLAG_SECURE.

## Backlog

Avanço inicial nos itens frontend #6, #7, #8, #10, #11 e #13 e backend #7.
Mantenha os itens abertos até homologar os critérios completos.

- [[P1] Revisar interface do atualizador e validar atualização física ponta a ponta](https://github.com/pethersonzada/ai-video-creator-frontend/issues/15)
- [[P1] Implementar notificações de tarefas e estados de processamento](https://github.com/pethersonzada/ai-video-creator-frontend/issues/14)
- [[P0] Recuperar tarefas de geração e projetos após fechar ou perder conexão](https://github.com/pethersonzada/ai-video-creator-frontend/issues/13)
- [[P0] Unificar fluxo Início–Estúdio e mostrar produção real do prompt](https://github.com/pethersonzada/ai-video-creator-frontend/issues/12)
- [[P1] Oferecer opção de manter sessão no login e validar persistência](https://github.com/pethersonzada/ai-video-creator-frontend/issues/11)
- [[P1] Corrigir navegação de Minha conta e retorno entre abas](https://github.com/pethersonzada/ai-video-creator-frontend/issues/10)
- [[P1] Exibir integração Kaggle individual com estado real de disponibilidade](https://github.com/pethersonzada/ai-video-creator-frontend/issues/9)
- [[P0] Tornar configuração de provedores e modelos compreensível e corrigir salvamento](https://github.com/pethersonzada/ai-video-creator-frontend/issues/8)
- [[P1] Reformular experiência visual mobile e sistema de componentes](https://github.com/pethersonzada/ai-video-creator-frontend/issues/7)
- [[P0] Corrigir layout Android, áreas seguras e navegação fixa](https://github.com/pethersonzada/ai-video-creator-frontend/issues/6)
- [[P1] Auditar robustez do backend FastAPI e capacidade da VM Oracle](https://github.com/pethersonzada/ai-video-creator-backend/issues/9)
- [[P1] Eventos de tarefas e notificações de conclusão/falha](https://github.com/pethersonzada/ai-video-creator-backend/issues/8)
- [[P1] Sessões seguras com opção de permanência e revogação](https://github.com/pethersonzada/ai-video-creator-backend/issues/7)
- [[P1] Avaliar integração individual do Kaggle e bloquear credencial compartilhada](https://github.com/pethersonzada/ai-video-creator-backend/issues/6)
- [[P0] Isolar e validar credenciais BYOK e regras de seleção de modelos](https://github.com/pethersonzada/ai-video-creator-backend/issues/5)
- [[P0] Persistir tarefas de produção e recuperar processamento sem o aplicativo aberto](https://github.com/pethersonzada/ai-video-creator-backend/issues/4)
- [[P0] Diagnosticar e corrigir falhas de geração de roteiro (segment timeout)](https://github.com/pethersonzada/ai-video-creator-backend/issues/3)

## Referências de implementação

As quatro referências estão em .agents/skills. Cada diretório registra a
revisão de origem em SOURCE, a licença upstream e os checksums da cópia.
O repositório jetpack-compose-skills chama o pacote modern-jetpack-compose.
A interface aplica Material 3, coleta de estado vinculada ao ciclo de vida e
tratamento de insets. A navegação permanece na versão Compose do bootstrap.

O contrato da branch de arquitetura foi reutilizado. A implantação Oracle
respondeu 200 em /health e /ready e 401 em /api/auth/status sem credenciais.
A compatibilidade das respostas autenticadas e a migração do APK anterior
precisam ser provadas antes de distribuição.
