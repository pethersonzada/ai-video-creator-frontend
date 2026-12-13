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
