# AVC-NEXT
## 1. Estado atual
- PRIORIDADE ÚNICA: primeiro vídeo original do proprietário, tema próprio, roteiro, storyboard, render, playback e exportação. Suspender refinamento visual, novas demos, estudos secundários e arquitetura distribuída até necessidade.
- P0: worker anterior completou 1049 frames, H264/AAC 720x1280/30fps, 34.966667 s, ledger completed; 579.8 s FAIL SLO, sem prova jornada UI. FP32 por arquivo candidato aprovado 9/9 sínteses, preservar.
- P2 offline homologada e capturas corrigidas; sem alterar APK aprovado. Nova variante P2 local-only candidata, não publicação.
- Kit local entregue no chat `AVC-Primeiro-Video.zip`, SHA256 d80028e009f591bb886d7023a7e92becacc8f9e5a77e4703abe10980e6ddd5a5. Browser loopback sem PostgreSQL; tema/roteiro/storyboard usando contratos originais e OpenRouter :free com preço zero/fallback bloqueado; ledger, motor FP32, MP4/SRT verificados e progresso real. APK debug opcional via USB/TLS + API/PG/worker local. Não afirmar funcionamento ponta a ponta: instalação/render no PC não executados (rede GitHub indisponível no container; chave/hardware não fornecidos). Smoke de rotas com stubs e sintaxe shell/Python/JS PASS apenas.
## 2. Revisões fixadas
- Backend a5887a32ddb1c814aef01d8be9a1c5d8526c2893; Atelier baseline 43cfb04ebe3e9cfbb54d86bd18bef5ebc766adb2; file FP32 65bb2fa2c3accd7a96c0f4854213847f11c849b5 (9/9 PASS).
- Android integração f82f81f12f0d84ee9504310d7ff4352c37995250, APK debug 16838955581 SHA256 bec96b4e63ed1250b9be13e4ae5653ca108ba3887824900855c1e6ede70fb7eb, não instalar/abrir sozinho: factory anterior fallback padrão se não pareado; usar assistente local exclusivamente. APK32/estável/Oracle intactos.
- P2 offline base 2286afd5da85499dc22bc5c564b90026d31d4364, APK SHA256 8766b1334d15423cbd7f4f7f50494ba110a0bee0913df000ffed3ef29ab8a3cd. P2 local owner aa53b827eec9018bdc4c8b3bf54a35980bf964db, branch feat/local-owner-first-video, package com.petherson.avc.nativepreview.localowner; factory fail-closed sem pareamento, sem assinatura permanente.
## 3. Workflows relevantes
- 49451535276: voz/backend/compile PASS; build online + offline PASS, cache salvo; emulator 152228544894 ainda em Mandatory actual Android integration na consulta final. Não repetir; obter artefatos após terminal.
- 49452555226: terminal FAIL; 16839555608 ZIP SHA256 21cf343c37c00dad9ae623b10756dd46617d91edda78647e92fbab52bc6535c9. PG e API prontos, GET /ready 200. Worker claimed, voice_start, process_exit -9 em 1.8s, terminal failed. memory.csv último 539185152 bytes, final memory.events/peak ausentes, shell exit143; provável pressão de memória, OOM não comprovado. Não repetir agora, Oracle não usar para render.
- 49453521896: P2 local-only APK compilando, job 152232644046, sem deploy. Artefato esperado avc-local-owner-p2-apk; verificar hash, badging, assinatura debug e instalar com adaptador local USB alterando pacote para com.petherson.avc.nativepreview.localowner; nunca substituir APK32/P2 offline.
- 49450392280 terminal PASS, artefato 16838950809, P2 offline visual/MP4 amostra/export/share aprovados; não é geração original.
- 49451632229 estabilidade file FP32 9/9 PASS, capacidade infraestrutura inicial FAIL. 49450515765 diagnóstico: PSS 1573002→1153984 KiB (-26.64%), hashes idênticos; sem arena e Mesa descartados. Não repetir.
- 49443515508 anterior FAIL UI, 16835389162 ZIP SHA256 1a981ea15cdc70498e8f91cf4ec5e4dde7a410999e6e85df3c2ea0f9efc9cbdf; MP4 worker 35279c60dc9bcf716029eb2c08e3fa05120e22a885908f9397936191077d0276, SRT 1d550b0876c3f9762d56d6545b9e7f3102488d74d81fe3b6bf77518898a7e84e.
## 4. Bloqueios abertos
- Hardware/SO do proprietário e chave gratuita não confirmados; kit local previsto Ubuntu 24.04 x86_64/WSL2 browser, >=4 GiB disponíveis ao Linux, 10 GiB disco, recomendado 8 GiB/4 cores, estimativas não homologadas.
- Oracle 1GB incompatível com picos anteriores voz/raster; não alterar nem acessar infraestrutura. Novo teste interrompeu em voz com SIGKILL, sem OOM final comprovado.
- Integração Android e novo APK P2 local ainda pendentes; não declarar primeiro vídeo original nem jornada completa sem evidência.
- SLO 360s permanece. Se apenas prazo impedir uso individual, solicitar autorização explícita de extensão temporária, sem alterar gate formal e sem reduzir qualidade.
## 5. Próximas ações priorizadas
1. Proprietário executa kit no PC: `bash instalar.sh`, `bash abrir-no-computador.sh`, abre http://127.0.0.1:8765, escolhe tema próprio/30s, chave OpenRouter pessoal :free, revisa/aprova, renderiza, assiste/exporta MP4 e SRT; não cobrar/publicar automaticamente. Confirmar SO/RAM e resultado real.
2. Consultar terminal 49451535276 e 49453521896 uma vez, baixar evidência/apk, verificar progresso, playback/export/share, integridade e tempo; corrigir somente bloqueio concreto. Android local P2 requer USB/CA/invite privados e backend real local, não mock.
3. Preservar vídeo original do proprietário, SHA, SRT, perfil e relatório de validação; obter consentimento de uso individual se SLO for único bloqueio.
4. POC distribuído c892490f0efc18bc8d08ba184ee81ec3a366120c suspenso até necessidade. CI público apenas diagnóstico; nenhum uso para conteúdo do proprietário.
## 6. Critérios de aceitação
- Tema próprio→roteiro revisável→storyboard aprovado→progresso real→FP32 íntegro→playback→MP4 exportado/digest e SRT→share Android quando disponível; não usar fixture como original.
- H264/AAC, 720x1280/30fps, áudio finito/sincronizado, rejeitar mídia inválida, validação independente e recuperação persistente. SLO <=360000 ms real separado de integridade/funcionalidade.
## 7. Restrições
- Oracle, APK32, certificado permanente, versões aprovadas, canal estável e produção intactos. Sem contratação, publicação ou deploy. Issue #7 aberta. Não expor chaves, logs sensíveis ou conteúdo proprietário ao CI. Sem refinamentos e novas demos.
