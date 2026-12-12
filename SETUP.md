# AI Video Creator

Python 3.11+, FFmpeg com libass e ffprobe. Em Ubuntu: `sudo apt-get update && sudo apt-get install -y ffmpeg fonts-dejavu-core`.

```sh
pip install -r requirements.txt
streamlit run app.py
```

Insira um roteiro curto e envie gameplay próprio ou licenciado. A aplicação gera um MP4 vertical de 30 segundos, com narração e legendas. Edge TTS depende de acesso à internet e de um serviço externo sem garantia de disponibilidade ou gratuidade permanente. Geração de cenas por IA, divisão automática em episódios e efeitos sonoros ainda não implementados. Não há provisionamento de nuvem nem chamadas pagas configuradas.

## Estúdio de storyboard local

O fluxo de storyboard usa Pillow para cenários ilustrados e câmera em camadas planas,
Piper para narração offline e FFmpeg para sincronizar, codificar e verificar o MP4.
O fluxo de gameplay acima continua disponível separadamente.

Pré-requisitos: Python 3.11+, FFmpeg com libx264, FFprobe e DejaVu Sans.
Instale as dependências e baixe os arquivos ONNX e JSON uma vez:

```sh
pip install -r requirements-film.txt
mkdir -p voices
python -m piper_tts.download_voices --data-dir voices pt_BR-faber-medium
python -m film.render --model voices/pt_BR-faber-medium.onnx --speed 1.1 --out pisa.mp4
python -m streamlit run film/studio.py
```

A voz [Faber](https://huggingface.co/rhasspy/piper-voices/blob/main/pt/pt_BR/faber/medium/MODEL_CARD)
tem dataset CC0, e o catálogo de pesos declara MIT. Os pesos não são distribuídos neste
repositório. A renderização usa os arquivos já instalados e não requer chaves de API.

### Storyboard

O exemplo completo está em [film/pisa.json](film/pisa.json). Use `title`,
`duration` entre 10 e 120 segundos e `scenes`. Cada cena tem `shot`, `label`,
`headline` e `captions`, com uma frase curta por entrada. Use `camera` opcional
(`push`, `pull`, `pan`, `static`) e `sound: false` para desligar o sinal de corte.
Para outro assunto, use `shot: "image"` e `image` com nome de um PNG, JPEG ou WebP
original ou licenciado. Passe `--storyboard caminho/episodio.json` na CLI ou importe
o JSON e as imagens no estúdio. Importe roteiros de qualquer ferramenta usando esse formato.

A duração usa o áudio medido de cada frase, com folga distribuída. Se o texto exceder
o tempo disponível, a exportação pede ajuste de duração, roteiro ou velocidade.
A CLI pode salvar quadros com `--preview pasta`. O MP4 sai com H.264, AAC,
1080 × 1920, 30 FPS e legendas incorporadas. FFprobe inspeciona as trilhas e FFmpeg
decodifica ambas antes de publicar o arquivo de saída.

A Vercel hospeda a interface web legada. O estúdio novo roda na máquina que tem
Piper e FFmpeg instalados. O motor atual usa ilustração em perspectiva e câmera 2D,
com cenas de Pisa específicas ou imagens próprias. A edição visual de personagens,
animações articuladas, recursos 3D, geração automática por tema e histórico persistente
ainda estão fora deste fluxo.

Fontes do piloto: [Burland et al. (2003)](https://doi.org/10.3208/sandf.43.5_63) e
[Burland et al. (2009)](https://geocasehistoriesjournal.org/issues/volume-1-3/leaning-tower-of-pisa-behaviour-after-stabilization-operations).
O diagrama de centro de massa ilustra a condição geométrica de tombamento de um
corpo rígido com apoio simples. O caso real também envolve instabilidade do solo.

O modo **Roteiro com imagens** também monta o storyboard a partir de parágrafos.
Envie uma imagem para cada parágrafo, na ordem da narração. Em cenas ilustradas
procedurais, `tilt` pode especificar uma inclinação horizontal no início e no fim
de cada frase. O exemplo mostra o chão cedendo, a linha da gravidade ultrapassando
a base no modelo simplificado e parte da inclinação voltando durante a intervenção.

Testes do motor e da prévia: `python -m unittest film.test_render`.

### Auditoria do código anterior

- `web/src.js`: a prévia usa `SpeechSynthesis` e a exportação grava apenas o
  canvas. O storyboard web aceita um vocabulário fixo, divide a duração igualmente
  e pode interromper a frase ao trocar de cena.
- `web/api/plan.js`: o planejador Gemini depende de credencial e modelos remotos.
- `app.py`: o editor de gameplay entrega MP4 com áudio e continua disponível.
  Usa Edge TTS e exige mídia de entrada.
- `auto_video.py`: o fluxo de imagens via SDXL depende de pesos, GPU e Edge TTS.
  A divisão por número de palavras não representa automaticamente os acontecimentos.

O estúdio local é a entrada para storyboard e exportação com voz offline. Os
fluxos anteriores continuam disponíveis no repositório.
