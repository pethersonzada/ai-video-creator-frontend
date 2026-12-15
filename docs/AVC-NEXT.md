# AVC-NEXT
## 1. Estado atual
- P0 HOLD: worker completou 1049/1049, H264/AAC 720x1280 30 fps, 34.966667 s; decode local integral PASS.
- 579.8 s de render, 360 s gate FAIL. UI ficou em "Preparando a produção", 0 s; reprodução/exportação/share não alcançados.
- FP32 preservado: gate 9 ensaios arquivados + 3 no host Android PASS; 3 runs numéricos concluídos, FP32 finito em todos os 7 relatórios; quantizado apresentou 2482 NaN/53 Inf e Exp acima do limite em CPUs afetadas.
- P2 offline CI PASS na tentativa 2; APK debug isolado, reprodução/exportação de amostra, não geração nova. Capturas e gravações nos dois temas; capturas reclassificadas por inspeção: demo-storyboard=roteiro revisado; demo-studio=diagramas; dark sample-ready=detalhe de cenas em Projetos. Faltam Studio real nos dois temas e monitor pronto escuro.
## 2. Revisões fixadas
- Frontend anterior 7f5652dad3054b01b388c595b97533625d907cfd; harness anterior 1a72476cf38337a5c8730d30498bd56c53fb1ba6.
- Backend a5887a32ddb1c814aef01d8be9a1c5d8526c2893; Atelier 43cfb04ebe3e9cfbb54d86bd18bef5ebc766adb2.
- P2 feat/offline-p2-mesa 2286afd5da85499dc22bc5c564b90026d31d4364; APK SHA256 8766b1334d15423cbd7f4f7f50494ba110a0bee0913df000ffed3ef29ab8a3cd.
- Candidato de instrumentação be5cbb0dbd595f3034948dff6a57150623bc0f21; compile produz APKs da própria revisão, sem assinatura permanente.
## 3. Workflows relevantes
- 49443515508: voice-gate/backend-suite PASS, emulator FAIL LiveBackendTest.kt:214; job 152200389842.
- Artefato 16835389162 ZIP SHA256 1a981ea15cdc70498e8f91cf4ec5e4dde7a410999e6e85df3c2ea0f9efc9cbdf. MP4 worker e fixture idênticos SHA256 35279c60dc9bcf716029eb2c08e3fa05120e22a885908f9397936191077d0276; SRT 1d550b0876c3f9762d56d6545b9e7f3102488d74d81fe3b6bf77518898a7e84e.
- 49443137538, 49443863305, 49445486044 PASS diagnóstico numérico; artefatos 16835066755, 16835316567, 16834092921, 16833868024, 16836840016, 16835333346, 16833694847 inspecionados. Não repetir.
- 49440333373 tentativa 2 PASS; APK 16834658156, evidências 16835261772; app ID com.petherson.avc.nativepreview.offline.p2; modo avião.
- 49448880443: voice-gate/backend-suite PASS; compile 152217055574 ainda running na última consulta; emulator ainda não iniciado. Consultar terminal uma vez.
- 49450515765 (test/fp32-capacity-raster, 00c19e6f0d1e001b233b6d7c026b6d7a9dee0a20): diagnóstico comparativo em andamento; baseline FP32 vs carregamento por arquivo com preparação em subprocesso vs arquivo sem arena; hash integral PCM/AAC/timeline/SRT, PSS/RSS por árvore. Raster software Mesa/llvmpipe vs SwiftShader A/B/A, 24 frames representativos, mesmas opções, hashes exatos, sem adoção.
- 49450392280 (test/p2-evidence-content, 47d4800f93f665a2b4f90a6180bf72ddaaa5aec1): teste captura com âncoras antes/depois e espera real do compositor. Pending; APK aprovado intocado. Classificação visual em docs/P2-EVIDENCE-CONTENT.md dessa revisão.
## 4. Bloqueios abertos
- UI sem progresso real observado. Apenas 1 GET de capabilities após POST render, 290 GET render (inclui polling direto do teste). Hipótese: scheduler Compose virtual não avançava delay da UI; não demonstrada como causa definitiva. Novo teste avança relógio Compose mantendo tempo monotônico real.
- adb device offline ao coletar evidências após falha; novo script tenta reconectar antes da coleta.
- Performance excede 219.8 s (redução necessária 37.91% do total); loop de frames 548.794 s, não reduzir perfil.
- Capacidade incompatível: pipeline-memory.json/csv de 16835389162: pico PSS 1845412 KiB (1802.16 MiB), RSS 1871512 KiB (1827.65 MiB), fase voz; raster RSS 1414828 KiB (1381.67 MiB), PSS 1073459 KiB (1048.30 MiB). 2437 amostras, sem PSS ausente nem sobreposição voz/raster. Documentação backend deploy/CANDIDATE-RUNBOOK.md em a5887a3: VM 1 GB não deve renderizar, MemoryMax=256M para API. OCI: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm . Nenhuma consulta à VM. Mesmo <1024 MiB de árvore isolada não prova capacidade do host. HOLD.
- MP4 worker validado internamente e decodificado localmente; fixture classificada synthetic diagnostic only; exportação não comprovada.
## 5. Próximas ações priorizadas
1. Verificar compile e integração da correção; live-ui-progress.txt deve mostrar pelo menos duas contagens positivas crescentes, com total real.
2. Se UI continuar congelada, instrumentar lifecycle/polling e reproduzir em teste focado antes de novo render completo; não confundir API com UI.
3. Preservar MP4, SRT, ledger, export, gravação e validação independente mesmo se SLO falhar.
4. Inspecionar 49450515765 terminal: adotar apenas candidato FP32 com equivalência integral, repetir em CPU distinta se promissor; medir orçamento de host/cgroup com margem para API/DB/SO. Candidato raster exige driver real, mesma qualidade e ganho substancial; não repetir single-pass/no-query/raw/capture descartados. Se promissor, full replay e integração <=360s. Considerar hash streaming do modelo (Node hoje lê arquivo inteiro) caso alocação inicial continue dominante; não testado.
5. P2: revisar PNGs reais de 49450392280; âncoras não substituem inspeção visual. Não substituir APK aprovado; aceitação física pendente.
6. Após P0, evoluir direção cinematográfica/gestos/objetos/continuidade.
## 6. Critérios de aceitação
- Cadastro, provedor, roteiro, edição, storyboard, aprovação, progresso UI real crescente, render, playback, export, share e isolamento.
- MP4 exportado byte a byte igual ao worker/servidor, áudio finito, AAC 48k, sincronização, 8 cues, lipsync, validação independente, recuperação persistente.
- Gate funcional, integridade audiovisual e desempenho separados; <=360000 ms reais obrigatório.
- P2 offline: APK separado, evidência real em claro/escuro, gravação, sem declarar geração nova.
## 7. Restrições operacionais
- Não alterar Oracle, APK32, offline aprovado, certificado permanente, canal estável, ID de produção; sem deploy/Vercel/publicação ou recursos pagos.
- Não expor credenciais nem relaxar gates; issue #7 aberta; publicação HOLD.
- Consultas seletivas, logs em artefatos, não repetir experimentos concluídos; atualizar continuidade a cada avanço.
