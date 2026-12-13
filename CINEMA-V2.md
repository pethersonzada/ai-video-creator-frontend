# Motor Gráfico V2 — Look development, etapa 1

Branch experimental isolada de produção e da aprovação visual do PR #5. Sem serviços pagos, recursos externos, novas bibliotecas de runtime ou alterações na Oracle.

## Implementação inicial
- Direção por mundo e palco: cinco cenários específicos (floresta, ruínas do deserto, superfície lunar, laboratório e doca submersa), com silhuetas, profundidade, materiais e iluminação própria. Cidade e cenários anteriores continuam disponíveis.
- Os acontecimentos de deslocamento, encontro e reação sem telefone usam os novos palcos; ações com porta/telefone preservam as coreografias de interiores. A seleção explícita do ambiente e o tema direcionam o compilador de IA em vez de forçar city.
- Personagens procedurais determinísticos com cinco estilos de cabelo, cores de figurino por ambiente, detalhes de silhueta, olhos, microexpressões e piscar suave. Pivôs e contatos da coreografia preservados. Não é ainda um sistema de rig skinned nem sincronização labial.
- Perfis de exposição, luz principal, preenchimento, recorte, neblina e atmosfera. Modo econômico mantém sombras de contato e resolução interna econômica; alta usa mapas de sombra de até 1024 em largura adequada.
- Testes de storyboard, direção e determinismo, mais frames reais em Chromium nos modos econômico e alta para seis mundos. Métricas de chamadas e triângulos, não equivalentes a desempenho medido no celular.

## Próximos marcos (não implementados nesta etapa)
1. Biblioteca de personagens originais 2D articulados em mundos 3D e/ou modelos GLTF com esqueleto, expressões e roupas, ativos licenciados com manifesto; comparação artística antes de escolher caminho.
2. Contrato versionado de direção com elenco e identidades persistentes, palcos/objetos por cena, ações reutilizáveis com IK e transições, câmera e enquadramento seguros. Atualizar backend e validar IA por provedor sem liberar execução de código gerado.
3. Voz/diálogo distinguindo narrador de personagens, alinhamento temporal/visemas reais, Foley, mixagem e legendas.
4. Composição/iluminação avançada, efeitos e profundidade de campo com níveis de qualidade e medição de custo real.
5. Três filmes originais de 45–75 s (ficção, história e ciência), H.264/AAC e legendas, revisão humana de continuidade, composição, narrativa e som. Comparar tempo, memória, temperatura e desempenho com a referência de 720p/75 s; validar 1080p em hardware real. Não prometer renderização cinematográfica antes de evidências.

## Revisão após os primeiros 36 frames
As capturas iniciais revelaram aparência de brinquedos, segmentos arredondados desconectados e enquadramento apertado de pares. Esta revisão utiliza perfis contínuos de malha para rosto, tronco e membros, materiais foscos e composição adaptativa de dois atores em 9:16. Mantém pivôs e contatos existentes. O teste verifica limites projetados e exporta um vídeo curto na floresta com Piper, SRT, FFprobe e decodificação integral. Ainda não substitui o rig por animação esquelética nem garante nível cinematográfico.

## Etapa A e primeiro recorte da atuação

A revisão parte do commit `adfc05f468d6149a984f72efd67b5db82333211a` e do [workflow 49111618509](https://github.com/pethersonzada/ai-video-creator-frontend/actions/runs/49111618509). A execução anterior aprovou build, testes, 36 PNGs e um MP4 de 2,71 s em 720p com narração e SRT. Nos frames publicados, a copa interceptava o plano de encontro da floresta e os joelhos e cotovelos ainda formavam junções salientes. A referência [de Davi Xavier](https://www.youtube.com/watch?v=ySHOJp8iVP8) foi examinada pelas miniaturas temporais do próprio vídeo, com foco na leitura da silhueta, no contraste cromático e no enquadramento vertical. A reprodução contínua com áudio da referência ficou fora dessa análise.

### Arquitetura e decisão visual

- `world.js` liga o compositor ao mundo procedural legado ou ao mundo com blocking. `directed-world.js` aplica a coreografia, palco, adereços, luzes e câmeras por tempo absoluto. `cinema-stage.js` gera os cenários e o renderizador agrupa a geometria estática por material. Mantivemos os seis mundos e as alternativas de exportação em `composite.js`, `export.js` e `speech.js`.
- `cinema-director.js` mantém o perfil de luz e os parâmetros faciais determinísticos. `cinema-camera.js` ajusta o enquadramento vertical de elenco duplo. O novo plano do aperto de mão reserva área para rostos e mãos, e as câmeras na floresta ficam dentro do corredor de árvores. A trilha florestal ganhou níveis de vegetação, pedras, musgo e contraste entre a luz quente e o fundo frio.
- A comparação usa o mesmo palco e as mesmas marcações nos quatro modos. O legado preserva a silhueta usada na etapa anterior. O protótipo 2D articula recortes desenhados em Canvas sobre o mesmo rig. O 3D usa deformação esquelética. A opção híbrida acrescenta pintura facial 2D sobre a malha curva, sob a luz do cenário. A redução de geometria do recorte 2D foi maior, com perda de volume e orientação em perfil. Selecionamos o híbrido pela leitura de mãos e rostos em ângulos oblíquos ao custo de uma textura facial por personagem.
- `cinema-skin.js` vincula mangas e calças a cadeias de ossos do Three.js e usa cinemática inversa analítica. `cinema-acting.js` parametriza a marcha pela distância percorrida e conserva pontos de apoio no trecho central da passada. Os frames podem ser amostrados em qualquer ordem. As transições de pose, a respiração, o piscar, o olhar compartilhado e as expressões usam o mesmo relógio da cena.
- `blocking.js` aceita campos opcionais restritos para gestos, contato com a maçaneta e tipo de enquadramento. `assisted.js` suporta `[wave]` e `[point]` e monta o aperto de mão. `direction.js`, `story.js` e `multi.js` mantêm os contratos existentes de validação, leitura de projetos e compilação de IA. A identidade continua vinculada ao elenco pelo storyboard. A porta usa o pivô real do modelo durante a pega e libera o braço no fim.
- As geometrias de modelo são compartilhadas dentro do motor. Cada contexto libera seus esqueletos, materiais, texturas e recursos próprios. Os modos de 720p e 1080p continuam em WebGL. A exportação usa os perfis existentes de resolução interna e OPFS com fallback para RAM. A medição de heap é uma amostra do heap JavaScript antes e depois e inclui variações de coleta. Ela não mede o pico de VRAM.

### Evidências e reprodução

O workflow publica `cinema-v2-acting-and-export`. As tiras `comparison-*.png` apresentam, da esquerda para a direita, legado, 3D esquelético, recorte 2D e híbrido. `published-baseline-pair.png` usa o frame original enquanto o artefato do workflow anterior estiver disponível. `metrics.json` registra seis mundos e dois perfis. `acting-metrics.json` registra o custo de quatro representações, enquadramento, contato e busca temporal. `export-metrics.json` e os relatórios FFprobe registram os arquivos finais e a sincronização. `CINEMA-ASSET-LICENSES.md` registra a autoria e as licenças.

A validação exige 30 fps, resolução vertical, H.264, AAC a 48 kHz, decodificação completa com FFmpeg, diferença inferior a 65 ms entre as durações de áudio e vídeo e alinhamento do SRT aos intervalos de fala. A bancada usa Chromium headless com SwiftShader, viewport de 390 × 844 e comparação após buscar novamente um frame. A tolerância de cor é de um nível por canal no protótipo de recorte. O híbrido exige repetição idêntica. O erro do alvo de contato deve permanecer abaixo de 3,5 cm nas nove amostras de telefone e maçaneta.

A referência histórica de 75 s em aproximadamente 8 min e 36 s permanece como contexto. Os dois testes curtos desta rodada medem o custo da unidade implementada em desktop com rasterização por software, em paralelo ao relatório das chamadas e dos triângulos. Esses números não representam tempo em celular nem equivalência com o filme de 75 s.

### Limites da etapa

A aplicação continua com dois papéis de elenco e um vocabulário de coreografia restrito. O rig ainda não importa GLB, não retargeta clipes e não modela física de roupas. A resolução de contato trata os alvos previstos. A câmera usa restrições de palco e composição, sem um solucionador geral de colisões. A voz existente narra o teste, sem visemas, diálogo multivoz ou trilha nova. O backend e o planejador de IA permanecem com o contrato anterior. A homologação em celular físico, o storyboard versionado de direção, o acabamento de áudio e os três filmes de 45–75 s pertencem às próximas etapas.
