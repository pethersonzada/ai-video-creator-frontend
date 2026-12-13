# Ateliê no Kaggle privado

[Workflow de confirmação](https://github.com/pethersonzada/ai-video-creator-frontend/actions/runs/49147062225) e [artefato de medições](https://github.com/pethersonzada/ai-video-creator-frontend/actions/runs/49147062225/artifacts/16689353578). Cada execução recebe tempo máximo e usa um notebook privado. Os testes usam cenas e voz de pesquisa. O aplicativo e a publicação dos filmes não dependem dele.

O primeiro envio com CLI 2.2.5 precisou da dependência six. A segunda execução renderizou em Cycles, mas caiu ao coletar dados da API gráfica do Blender em background e o perfil do Kokoro acusou somente CPU, porque a biblioteca CUDA não encontrou `libcublasLt.so.12`. O terceiro envio ajustou a coleta no Blender e instalou as bibliotecas CUDA 12 no ambiente temporário da sessão.

- **Cycles CUDA.** Dois processos renderizaram três imagens cada, com 360 × 640 e 12 amostras. Os dispositivos separados foram `0000:00:04` e `0000:00:05`, ambos Tesla T4. Os tempos quentes foram 0,85–0,90 s por quadro. Esse intervalo descreve esta carga curta e não o tempo de um filme.
- **Cycles OptiX.** Dispositivo `0000:00:04`, com 3,92 s no primeiro quadro e 0,83 s e 0,66 s nos demais. São três amostras de render e gravação, insuficientes para afirmar aceleração relativa de filme.
- **Kokoro.** O arquivo de profiling registrou 7.800 eventos de nó em CUDA e 1.524 em CPU do ONNX Runtime. Com a mesma fala de 2,45 s, a primeira inferência levou 0,829 s e as três seguintes 0,232 s, 0,178 s e 0,175 s. Os eventos incluem várias inferências; não são contagens de operadores únicos.
- **VRAM.** A série conjunta amostrou 1.151 MiB na GPU 0 e 665 MiB na GPU 1. As cargas de browser, Blender e voz se sobrepuseram parcialmente. Os números não atribuem VRAM exclusiva aos renderizadores.
- **Three.js WebGL2.** A geometria foi renderizada, com renderer ANGLE/SwiftShader. Resultado em software.
- **Three.js WebGPU.** A instância Dawn retornou `A valid external Instance reference no longer exists`. A rota NVIDIA ficou sem comprovação.
- **Eevee.** O runtime não instanciou Vulkan 1.2. A tentativa registrou erro EGL e nenhum quadro NVIDIA do Eevee. A prova de contexto em software anterior continua separada.

CUDA, OptiX e o perfil CUDA da voz ficaram comprovados no laboratório. A camada de rasterização gráfica do contêiner ainda impede validar Three.js e Eevee com NVIDIA nesse ambiente. Não houve benchmark repetido de NVENC, teste de matriz CUDA ou uso de GPU para publicar o catálogo de filmes.
