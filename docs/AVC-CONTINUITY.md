# AVC continuity

Atualizado em 2026-12-14 (America/Recife). Fonte de retomada: [AVC-NEXT.md](AVC-NEXT.md), com estado, pins, bloqueios, ações e gates.
Histórico detalhado até o candidato anterior permanece arquivado imutavelmente no [commit 1a72476](https://github.com/pethersonzada/ai-video-creator-frontend/blob/1a72476cf38337a5c8730d30498bd56c53fb1ba6/docs/AVC-CONTINUITY.md).

## Evidência terminal P0
Run 49443515508: voz e backend PASS, Android FAIL na observação do progresso. Artefato 16835389162 baixado e SHA256 verificado. Ledger 1049/1049 completed, 579.8 s, worker-only.mp4 e fixture.mp4 idênticos; FFprobe 720x1280 30 FPS H264/AAC 34.966667 s, FFmpeg decode sem erro. Validação interna concluiu; exportação e compartilhamento não atingidos, fixture diagnóstica não equivale a exportação. Gravação mostra UI parada em Preparando a produção, 0 s até último segmento. Job logs mostram adb offline após teste, arquivos vazios/ausentes não representam PASS. Três workflows numéricos inspecionados: FP32 finito nos sete artefatos, quantizado falha em CPUs afetadas; manter FP32.

## Intervenção isolada
LiveBackendTest avança explicitamente relógio virtual Compose sem mudar cronômetro real; requer dois valores intermediários crescentes de frames exibidos, total coerente com API. Captura progresso e mantém a asserção final, porém permite coletar playback/export/share antes de falhar por progresso ou SLO. Hipótese de scheduler ainda não confirmada. CI compila APKs desta revisão com cache/retentativas, hashes e pin, conserva gates de voz/backend e perfil; coleta tenta reconectar adb. Nenhuma alteração no código de produção Android/backend/Atelier. Não declarar PASS até novo CI terminal.

## Offline P2
49440333373 tentativa 2 PASS, 2286afd5da85499dc22bc5c564b90026d31d4364, APK isolado SHA256 8766b1334d15423cbd7f4f7f50494ba110a0bee0913df000ffed3ef29ab8a3cd. Exportação de amostra idêntica em ambos temas, modo avião, captura real e gravações. Inspeção: captura dark demo-sample-ready mostra Projetos, não monitor; revisar rotulagem/UX antes de alegar conjunto visual perfeito. Aceitação física pendente, não substitui P0.

## Operação
Issue #7 aberta. APK32, versões offline aprovadas, Oracle, assinatura permanente, canal estável e produção intocados. Sem recursos pagos/publicação. Próximo: consultar novo workflow terminal e evidências progress/functional/performance separados. Se não houver progress, teste focado antes de repetir render. 

## Capacidade, desempenho e classificação P2 (retomada seguinte)
- 49448880443: voz/backend PASS; compile ainda running, sem resultado emulator. Não declarar progresso/playback/export/share. Nova consulta somente após atividade independente ou terminal.
- Memória: artefato 16835389162, pipeline-memory.json/csv, 2437 amostras. Pico voz PSS 1845412 KiB / RSS 1871512 KiB; raster PSS 1073459 KiB / RSS 1414828 KiB; sem sobreposição. Oracle 1024 MiB conforme documentação OCI e runbook backend a5887a3 deploy/CANDIDATE-RUNBOOK.md (API MemoryMax=256M; VM não deve renderizar). Bloqueio de capacidade independente de performance, sem acesso à VM. 579.8s -> 360s exige 37.91% redução.
- Candidato diagnóstico 00c19e6f0d1e001b233b6d7c026b6d7a9dee0a20 / workflow 49450515765: mesma FP32, preparação alinhada em subprocesso com modelo em arquivo e variante sem arena; compara baseline com PCM/AAC/timeline/SRT integral e PSS/RSS. Software GL Mesa/llvmpipe vs SwiftShader A/B/A em amostras, mesmas dimensões/AA/WebP, identidade de pixels obrigatória para próximo passo. Não é adoção nem benchmark completo; resultados pendentes. Nenhuma mudança Android/backend/Atelier aprovado. O hash do modelo no Node carrega arquivo inteiro; streaming é hipótese adicional não testada.
- P2 classificação visual corrigida: demo-storyboard=roteiro revisado, demo-studio=diagramas; dark sample-ready=detalhe de cenas em Projetos. ZIP reclassificado SHA256 41453748931352ebcda56fa48566f29db8b7cfdf32df10dc10cec7a48b89c8d0, manifesto com hashes dos PNGs originais. Faltam capturas corretas Studio ambos temas e monitor pronto escuro. Teste em branch separada 47d4800f93f665a2b4f90a6180bf72ddaaa5aec1 / workflow 49450392280, sem alteração ao APK homologado. Âncoras e espera real do compositor; inspeção visual ainda exigida.
- Sem deploy, recursos pagos, Oracle, APK32, certificado, canal estável ou publicação. Issue #7 aberta. Docs-only commit [skip ci] evita duplicar integração ativa.

## APK34 — 15/12/2026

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

Próximos passos e pins completos em AVC-NEXT.md. Nenhuma alteração na Oracle, chaves, contas, projetos ou canais nesta sessão.
