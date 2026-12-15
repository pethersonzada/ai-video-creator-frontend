# Alternativas condicionais para o executor AVC

Estado: HOLD. O worker atual em software raster levou 579.8s; o file FP32 isolado reduziu PSS para 1126.94 MiB, ainda acima de 1024 MiB do host antes dos demais serviços. Não há arquitetura comprovada simultaneamente em capacidade, qualidade e SLO.

## A. Mesma VM, otimização sem reduzir qualidade
- Gate atual: 768 MiB cgroup real agregado, swap 0, reserva 256 MiB para SO (hipótese conservadora, não medição da Oracle); PostgreSQL, API, worker reais.
- Próximos candidatos somente se evidência: preparação do grafo alinhado antes do runtime, verificação de pesos por hash streaming, isolamento do carregamento/vida útil; sem desativar arena, sem quantização instável. Rasterização ainda requer ganho medido de 37.91% do total.
- Aceitar apenas zero OOM, zero swap, saúde API/DB durante toda jornada, ledger concluído, áudio/timeline íntegros, <=360s e exportação real. Depois medir disponibilidade e picos da VM com autorização; sem inferir que a reserva reproduz o SO.

## B. Oracle somente control plane, executor local pareado
- Sem contratar infraestrutura: máquina já existente do proprietário, executor sob controle dele, conexão de saída autenticada; Oracle mantém API, PostgreSQL, fila, autorização e metadados. Não presumir que uma máquina adequada está disponível.
- Benchmark: control plane sob 768 MiB agregado e API <=256 MiB, executor com memória e hardware documentados; alvo inicial de teste 4 GiB disponíveis (hipótese, não requisito medido). Render com perfil cinema-720/30fps/FP32; medir tempo fila+voz+render+transferência+verificação <=360s, sem reduzir complexidade.
- Protocolo: lease com expiração/heartbeat, idempotência, owner isolation, cancelamento/recuperação, artefato e digest verificados, sem upload público/segredos em logs. Sem executor disponível, produção indisponível; não usar CI público como executor de clientes.

## C. Dispositivo do usuário com aceleração gráfica
- Aproveitar caminho device existente somente após prova de capacidade real de FP32 e WebGL/GPU no Android; não assumir suporte, estabilidade, memória nem equivalência do vídeo. Validar em aparelhos reais, incluindo bateria, térmica, retomada, exportação e limite de 360s.
- Reutilizar as mesmas regras de áudio, legenda, lipsync, integridade e isolamento; falhar de modo explícito se dispositivo incompatível. Não reduzir perfil nem simular produção.

B/C são opções de arquitetura, não implementadas nem autorizadas para produção. Escolher mediante medição e disponibilidade de hardware, sem contratar recursos e sem modificar Oracle até autorização expressa.
