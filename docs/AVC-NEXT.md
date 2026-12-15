# AVC-NEXT
## 1. Estado atual
- P0 HOLD: worker completou 1049/1049, H264/AAC 720x1280 30 fps, 34.966667 s; decode local integral PASS.
- 579.8 s de render, 360 s gate FAIL. UI ficou em "Preparando a produção", 0 s; reprodução/exportação/share não alcançados.
- FP32 preservado: gate 9 ensaios arquivados + 3 no host Android PASS; 3 runs numéricos concluídos, FP32 finito em todos os 7 relatórios; quantizado apresentou 2482 NaN/53 Inf e Exp acima do limite em CPUs afetadas.
- P2 offline CI PASS; APK aprovado preservado. Novo 49450392280 terminal PASS; inspeção visual do artefato 16838950809 confirmou roteiro revisado, storyboard, Estúdio, monitor pronto e reprodução corretamente apresentados nos dois temas. Exportação da amostra byte-idêntica em ambos, share PASS; não é geração nova. Aceitação física pendente.
## 2. Revisões fixadas
- Frontend anterior 7f5652dad3054b01b388c595b97533625d907cfd; harness anterior 1a72476cf38337a5c8730d30498bd56c53fb1ba6.
- Backend a5887a32ddb1c814aef01d8be9a1c5d8526c2893; Atelier 43cfb04ebe3e9cfbb54d86bd18bef5ebc766adb2.
- P2 feat/offline-p2-mesa 2286afd5da85499dc22bc5c564b90026d31d4364; APK SHA256 8766b1334d15423cbd7f4f7f50494ba110a0bee0913df000ffed3ef29ab8a3cd.
- Instrumentação be5cbb0dbd595f3034948dff6a57150623bc0f21; build resiliente f82f81f12f0d84ee9504310d7ff4352c37995250, sem mudança app/testes. Atelier file FP32 isolado 65bb2fa2c3accd7a96c0f4854213847f11c849b5; harness 1bb5a69d0375d55feebd0b6f4684b2622f655a0d. Gate de estabilidade 9/9 PASS; file FP32 candidata prioritária, não promover à produção. POC executor isolado backend c892490f0efc18bc8d08ba184ee81ec3a366120c (test/paired-executor-poc), sem deploy.
## 3. Workflows relevantes
- 49443515508: voice-gate/backend-suite PASS, emulator FAIL LiveBackendTest.kt:214; job 152200389842.
- Artefato 16835389162 ZIP SHA256 1a981ea15cdc70498e8f91cf4ec5e4dde7a410999e6e85df3c2ea0f9efc9cbdf. MP4 worker e fixture idênticos SHA256 35279c60dc9bcf716029eb2c08e3fa05120e22a885908f9397936191077d0276; SRT 1d550b0876c3f9762d56d6545b9e7f3102488d74d81fe3b6bf77518898a7e84e.
- 49443137538, 49443863305, 49445486044 PASS diagnóstico numérico; artefatos 16835066755, 16835316567, 16834092921, 16833868024, 16836840016, 16835333346, 16833694847 inspecionados. Não repetir.
- 49440333373 tentativa 2 PASS; APK 16834658156, evidências 16835261772; app ID com.petherson.avc.nativepreview.offline.p2; modo avião.
- 49448880443 terminal FAIL: voice-gate/backend-suite PASS, compile 152217055574 FAIL HTTP 429 Maven Central nas três tentativas; cache miss; emulator skipped. 49451535276: compile, voice-gate e backend-suite PASS; emulator 152228544894 em execução. Build online 4m11s, offline 57s PASS, cache salvo; artefato 16838955581 ZIP SHA256 f5b861bbe245b425b1f0ef87280cd5079c21ee0666f6daad33fabca625df003e, ambos APKs SHA256SUMS e revisão f82f81f12f0d84ee9504310d7ff4352c37995250 verificados. Não repetir build/gates enquanto integração ativa.
- 49450515765 terminal PASS diagnóstico; 16838246272 SHA256 a3ef8fa7c31639c0526ca7ad81c560d37498fc53412f643387964ac697dd8f8e. CPU Xeon 8573C. Baseline PSS 1573002 KiB/15.904s, file 1153984 KiB/16.520s (-26.64%, cinco hashes idênticos), file-no-arena 1215935 KiB/17.351s descartado. Mesa exit 1, sem resultado; não repetir sem mudança técnica. SwiftShader 24 amostras 20.873/18.501s, sem ganho validado. Não repetir baseline.
- 49451632229: estabilidade terminal PASS (9/9, artefatos 16838975252, 16838062890, 16837833834); capacity 152227418300 terminal FAIL infraestrutura, não OOM. ZIP 16839281332 SHA256 b8b7154ed43015319270e2ca9fb87a630382efacc942de0d73471d89668382ae; PostgreSQL 16.16 iniciou initdb, falhou em criar /var/run/postgresql/.s.PGSQL.55432.lock por permissão. memory.events inicial zero, sem coleta final; API/worker não iniciados. Nenhuma conclusão de OOM/fase audiovisual.
- 49452555226: capacity-only recovery, 86f68dd6b8db89228d4de249d672a45c0bd81a92. Socket privado, UTF8, trap antes de initdb, coleta memory.events/peak mesmo em falha e fase no ledger; reutiliza os 3 artefatos de voz, não repete sínteses de estabilidade. Running; orçamento 768 MiB cgroup, swap=0, OS 256 MiB assumidos.
- 49450392280 terminal PASS (compile/preview). 16838950809 ZIP SHA256 ca684487ce557ffc1233d4ec6281638e02f39a91b1620cd55a3b8fc9cd7bce4d; capturas de ambos temas inspecionadas, corrigidas; ambos MP4 exportados SHA256 bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422. APK aprovado anterior não substituído.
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
4. Inspecionar terminal 49452555226: distinguir OOM via memory.events delta, fase do ledger, infraestrutura e erro funcional. Se incapacidade demonstrada, priorizar POC autenticado local backend c892490: claim por conta, lease/heartbeat, upload limitado com SHA, verificador independente. Testes focados preparados, não executados; sem hardware presumido. Ver docs/PAIRED-EXECUTOR-POC.md no backend. Validar TLS real e controle 768 MiB, media/SLO <=360s; verifier ainda no controle, medir ou separar antes de Oracle. Não usar CI público como produção.
5. P2 CI e inspeção visual PASS; não repetir. Preservar APK aprovado e entregar evidência; aceitação física pendente.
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
