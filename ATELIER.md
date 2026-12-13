# Ateliê cinematográfico

Branch experimental isolada. O módulo Three.js recebe um JSON declarativo e gera planos por quadro absoluto. A entrada `web/atelier/index.html?preview` abre a cena de exemplo no servidor Vite. O renderizador aceita qualquer roteiro válido no mesmo formato. Ele não depende do estúdio, do login, do APK, de Kaggle ou de um provedor pago.

## Comparação artística

A mesma personagem, luz, montagem de três planos e ação da lanterna foram testadas em três abordagens. Os frames de referência do [vídeo indicado](https://www.youtube.com/watch?v=ySHOJp8iVP8) ajudaram a comparar silhuetas, alternância de escala e contraste. A análise foi feita por amostras temporais estáticas. A linguagem nova usa papel granulado, contornos em tinta, fundos em planos com perspectiva e luzes de cobre sobre sombra violeta e azul. Os cenários de pesquisa são observatório, trilha, oficina e diagrama orbital.

- **Recorte 2D.** Membros e olhos articulados em planos. Roupa, cabelo, rosto e mãos têm desenhos próprios. A silhueta de Lia e as expressões ficam legíveis. Volumes e luz incidente variam pouco com a vista.
- **GLB 3D toon.** Personagem Lia original, exportado por Blender com malhas deformáveis, pesos para braços e pernas e um morph de mandíbula. A câmera quase lateral preserva o volume. A expressão, a superfície da roupa e a forma das mãos ainda ficam abaixo da variante desenhada. O VRM anterior aparece apenas como comparação histórica. O Ateliê não incorpora seu modelo.
- **Híbrido multicamadas.** Escolhido pela leitura das expressões do desenho e pela integração com profundidade, sombra de contato, objetos reais, luz da lanterna e camada traseira com espessura. Em closes, a orientação de vista continua limitada e os dedos usam duas conformações desenhadas, com articulação contínua de braço, antebraço e punho. Costuras, oclusão e contraste foram comparados antes da entrada em produção dos filmes.

Entre quadros, há arcos do braço, IK, antecipação, reação, pausa, retomada, transferência de peso, piscar, olhar e atraso de cabelo e lenço. O controle identifica o ponto de destino. No GLB o relatório mede o erro do punho em espaço tridimensional. No 2D o número descreve somente a solução no plano, não uma verificação visual de toque.

## Contrato e integração

Use `compilePlan` para validar `atelier-1` e `Atelier.create` para renderizar o mesmo documento no navegador. Os recursos permitidos são declarados em `plan.js`. O contrato contém elenco, posição, locação, objeto, ação, destino do olhar, câmera, movimento e áudio. O áudio usa o mesmo roteiro para gerar novos tempos em segundos, trilha PCM e SRT. O filme é renderizado lendo esse JSON temporizado e não contém coreografia codificada por episódio. Em uma integração futura, o Studio pode gerar esse contrato ou adicionar um adaptador para os planos e identidades V2. Os geradores e presets atuais ainda precisam desse adaptador. A UI de produção não participa da experiência.

```bash
cd web
npm ci
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install chromium
cd ..
blender -b --python-exit-code 1 -t 2 -P atelier-tools/author-rig.py -- "$PWD/web/public/atelier-original.glb"
cd web
node --test atelier/plan.test.mjs
node atelier/render.mjs atelier/sample.json
```

Para gerar um filme a partir de um documento em `web/atelier/stories`, instale ONNX Runtime, ONNX, SciPy e NumPy em um ambiente Python e informe a pasta local de modelos. O diretório de modelos Kokoro contém tokenizer, ONNX quantizado e as três vozes fixadas abaixo. A comparação carrega também Piper e Supertonic de diretórios separados. Com a saída de voz pronta, execute com `ATELIER_MODE=hybrid node atelier/render.mjs CAMINHO/filme.json`. O WAV estéreo usa ambiente por locação, impacto de contato, passos seguindo as marcas de deslocamento, trilha original procedural, ducking e normalização K-weight com teto de pico. A boca usa classes de fonemas, com 25 ms por passo do tensor de duração do Kokoro, e distingue fala de personagem de locução.

Não há avaliação perceptiva automatizada de naturalidade. As 12 amostras usam o mesmo texto por estilo, com velocidades equivalentes e alvo de escuta de −23 LUFS. As vozes exportadas para filme usam os tempos do áudio gerado. A bancada de comparação prioriza WAVs e mantém cada arquivo sem trilha.

## Medição e limites

O pipeline registra CPU de preparação, submissão, temporizador de rasterização quando disponível, captura WebP com leitura de pixels, cópia para o processo de exportação, espera de pipe, drenagem do codificador e mux final. Skinning permanece parte do desenho e GPU, e os tempos de leitura, sincronização e compressão WebP não são totalmente separáveis nesta interface. A quantidade de triângulos e draw calls vem do renderer. SwiftShader é software. A resolução das provas de movimento é 360 × 640 e os stills de comparação são 540 × 960 no workflow e 720 × 1280 nas tomadas selecionadas. Os filmes longos usam 432 × 768. O lote de cenário estático agrupa peças opacas com o mesmo material. Isso reduz submissões. A malha em lote pode agrupar triângulos que ficavam fora do enquadramento quando o frustum era testado por objeto. O renderer local compõe e exporta sem execução remota e o laboratório tem evidências à parte.

A aparência em close, a troca de mãos real e a animação fora do plano são limitações do híbrido. O laboratório não substitui o pipeline de produção. A prévia ainda admite integração com o exportador WebCodecs e OPFS do aplicativo. Esta prova faz mux local dos quadros pelo FFmpeg.

## Licenças e fontes

- Ilustrações, ambientes, personagens, rigs, Foley, trilha procedural e roteiros são originais do projeto. Nenhum frame ou personagem da referência integra os outputs novos. Three.js r180 sob MIT, Blender sob GPL e FFmpeg conforme licença da compilação instalada.
- O GLB de Lia é gerado a partir de `atelier-tools/author-rig.py`. O VRM da comparação histórica é **VRM1_Constraint_Twist_Sample © 2022 pixiv Inc.**, [VRM Public License 1.0](https://vrm.dev/en/licenses/1.0/), [fonte e atribuição](https://github.com/vrm-c/vrm-specification/tree/94e82dd346fa6cf0337c4421728640e5252dd38e/samples/VRM1_Constraint_Twist_Sample). O binário do VRM não é fornecido.
- Kokoro-82M e os vetores pt-BR `pf_dora`, `pm_alex`, `pm_santa`: Apache-2.0, revisão ONNX `1939ad2a8e416c0acfeecc08a694d14ef25f2231`. O cartão do autor documenta origens agregadas e atribuições CC BY. A origem individual das três vozes não é publicada. ONNX Runtime MIT. eSpeak NG GPL v3 ou posterior, fonemizador do Piper em WASM. [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) · [Pesos ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) · [eSpeak NG](https://github.com/espeak-ng/espeak-ng)
- Piper Faber 2026: gravações CC0 do OHF Voice Datasets e modelo base Hi-Fi TTS reader 92, Cori Samuel, CC BY 4.0. Supertonic 3 M1: pesos OpenRAIL-M, código de exemplo MIT e acervo de treinamento sem inventário público no cartão. Candidatos usados na bancada de voz. O port ONNX de Chatterbox multilíngue foi considerado. É MIT, e ficaram pendentes o custo local e a documentação de dados do modelo recente pt-BR. [Piper Faber](https://huggingface.co/rhasspy/piper-voices/blob/787e2bde51f316fdd6727dbe37b765f37c766413/pt/pt_BR/faber/medium/MODEL_CARD) · [Hi-Fi TTS](https://www.openslr.org/109/) · [Supertonic](https://huggingface.co/Supertone/supertonic-3) · [Chatterbox](https://huggingface.co/ResembleAI/chatterbox)
- `lua-de-cobre` usa a explicação da NASA para o eclipse total. Tamanhos e posições das esferas são esquemáticos. `as-letras-soltas` apresenta a impressão com tipos móveis e distingue o Jikji da oficina europeia de Gutenberg. O cenário é uma oficina genérica, e os documentos são ilustrações. [NASA](https://science.nasa.gov/moon/eclipses/) · [BnF sobre o Jikji](https://www.bnf.fr/en/jikji-treasure-world-printing) · [Library of Congress sobre Gutenberg](https://www.loc.gov/exhibits/bibles/the-gutenberg-bible.html)
