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
