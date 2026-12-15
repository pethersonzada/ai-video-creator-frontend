# AVC-NEXT — 15/12/2026

## Estado confirmado
- Proprietário informou APK33 instalado; Oracle em a5887a32 com correção manual JSONB. Não foi realizada nova conexão administrativa nem deploy.
- APK34 parte de design/apk34-clear-flow 3d019d3753a05253a64397e4aefcc3425dc51b73, seis telas preservadas; artefato anterior 16907682171 não é o candidato atual.
- Backend candidato fix/apk34-production-flow 42b009d03e712881c28dd15d56bfc225d9826324. Run 49606306038 PASS, 24 testes, PostgreSQL isolado real, artefato 16911069848. ZIP SHA256 4a2e44b3aea6dbd682441875603631b516113b6d095590844d33a8c357288ab8; TAR SHA256 c1d6aba27728e7e340e0d4aefa67192fa5b10ffeabc90f2405758b86c7000991.
- Android 9b3a3085585f79fab32e6d02c1908317bba4d35a, run 49606118007 PASS assembleRelease/unit/lint, artefato 16912725120, ZIP SHA256 b76b4a20d334189fed55836d5737415596e4ddab0f635d82f5027577dc0993e1, APK unsigned SHA256 02a3bece30e04ded52c942ff757dceeda6be2eda779255ed20b2892b4692dc69. Package com.petherson.avc, versionCode 34, versionName 0.1.2-native. Não assinado/publicado. Falha anterior 49605650145 por Build Tools 34.0.0 ausente; resolvida.

## Correções
- Prompt integral 3000 codepoints; validações Android/API/produção, sem truncamento ou trim; testes incluindo Unicode.
- Histórico de etapas e estado saveable; voltar/avançar sem descartar edição da etapa no fluxo; ação Gerar cenas; mensagens específicas.
- SQL JSONB; prazos cooperativo 330s/BD 6min, fila 30min, watchdog 15s; fencing de tentativa; regeneração idempotente com novo job e original preservado, bloqueio de corrida resume/regenerate; quotas existentes.
- Groq reasoning low e preferência 120b para cenas quando configurado; linhas requeridas derivadas sem perda de palavras, reparo direcionado antes de fallback, circuito só falhas de serviço/credencial/limites. Validação de storyboard preservada.
- Catálogo público OpenRouter registrado no artefato: GPT-OSS 20b/120b :free ausentes, meta/muse-ember-1.1:free e nvidia/nemotron-3.5-super-vl:free listados com preço entrada/saída zero, resposta estruturada. Substituição somente para configuração gratuita já habilitada; revalidação de preço na chamada, sem fallback pago. Inferência autenticada não testada com BYOK do usuário.
- Progresso real de frames existente preservado; sem percentuais fictícios de LLM.

## Bloqueios e gates
- Ainda não há vídeo original do proprietário completo. Teste integrado histórico 49451535276 comprovou MP4 H264/AAC, 1049 frames, 34,9667 s, render/playback/export/share, usando transporte de provedor controlado; 408,992 s excedeu SLO 360s. Não é vídeo original do usuário.
- Oracle 1 GiB: teste de capacidade 49452555226, worker -9 durante voz, OOM não confirmado; capacidade do host não comprovada. Executor remoto não autorizado, rota device-render existente requer capability ativa e browser em primeiro plano, não homologada no celular atual. Não retomar pesquisa de infraestrutura nem simular sucesso.
- Testes de UI em dispositivo/emulador para este APK34 e geração original ponta a ponta ainda pendentes. Compilação não equivale a homologação.
- Publicação: procedimento único deploy/android/owner-apk34.py, limitado a quatro arquivos backend, artefatos fixos, backup criptografado verificável, assinatura permanente existente, confirmação do proprietário, rollback código/manifesto. Não executado na Oracle. Não altera esquema, .env, chave, canal estável ou APK33. Se houver alteração local desconhecida, aborta. Preservar filas recentes. Não executar sem revisão/aprovação.

## Próximo passo
1. Homologar navegação e etapa regenerada com API atualizada; validação autenticada na publicação experimental.
2. Gerar ideia original de usuário no APK34, revisar roteiro/cenas e confirmar capability real de render. Se indisponível, registrar erro específico; não entregar amostra como vídeo original.
3. Validar narração, SRT, sincronismo, MP4 decodificável e exportação/share. Gate funcional e SLO separados; issue #7 aberta.
