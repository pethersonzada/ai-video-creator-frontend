# AI Video Creator — regras de engenharia

## Coordenação
- Base de arquitetura: architecture/native-monorepo-bootstrap. Work possui feat/android-native-ui e apps/android/app (UI, navegação, tema e testes visuais). Engenharia possui API, worker, contracts, engine, atelier, infra e docs de arquitetura. Alterações em core/platform e core/contracts exigem integração acordada. Não reescreva a branch de outro agente.
- Leia docs/ARCHITECTURE-HANDOFF.md e docs/API-CONTRACTS.md antes de alterar interfaces. O documento docs/ANDROID-HANDOFF.md já existe na branch Work e será integrado sem sobrescrevê-lo.
- Backlog oficial: issues dos dois repositórios listadas em docs/BACKLOG.md. Não duplique nem feche sem comprovar todos os critérios.
- Para UI, use as skills em .agents/skills (veja docs/SKILLS.md). Verifique compatibilidade real de bibliotecas; não execute scripts de skills sem revisão. Use Compose/Material 3, navegação fora do conteúdo rolável, insets consumidos uma vez, IME, estado observável e evidência visual.

## Segurança e release
- Custo adicional R$ 0. Não ativar billing, serviços pagos, auto-upgrade ou fallback global de credenciais.
- Identificador final com.petherson.avc; debug .nativepreview nunca substitui produção. Não transportar certificado privado nem passphrase. Certificado permanente e atualizador ficam preservados na Oracle.
- FLAG_SECURE ativo por padrão. Captura opcional local, proteção obrigatória antes de exibir/editar segredo, ao pausar e em recents. Não expor tokens em estado UI, logs, screenshots, bundles ou arquivos.
- API é autoridade sobre sessão, conta e tarefas. RLS por conta; Keystore guarda apenas sessão escolhida, não senha/chave BYOK. Não apagar dados legados nem usar migração destrutiva.
- Nenhuma chamada real de IA, rede de provedor ou produção em CI. Fixtures devem ser rotuladas. Nenhuma publicação sem aprovação explícita do proprietário e todos os checks vinculados ao mesmo commit/artefato.
- Não alterar produção nem ativar workflows legados durante migração. Não editar assinador/publicador por rotina de teste.
- Não adicionar WebView/Capacitor à interface Android definitiva. Three.js e Ateliê são executores de legado isolados até equivalência comprovada; Compose não renderiza cinema.

## Testes
- JDK 17, compile/target SDK 35, Gradle 8.9. Veja comandos no handoff. Não rodar release ou deploy em preview. Testar contratos, integração PostgreSQL e emulador real; teste sintético de codec não prova filme real.
- Não anunciar vídeo concluído sem MP4 validado, nem recurso remoto sem executor operacional. Timeout não é causa raiz; registre etapa/código seguro e preserve trabalho concluído.
- Branches antigas e repositórios originais permanecem ativos até migração auditada, backup/restauração e aprovação do proprietário.
