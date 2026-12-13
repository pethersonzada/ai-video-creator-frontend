# AI Video Creator

## Planejamento local com Sign in with ChatGPT

A integração usa o [fluxo oficial para aplicativos locais elegíveis](https://developers.openai.com/siwc/token-sharing-open-source).
Rode os comandos no seu computador, com navegador disponível. O processador de
OAuth fica no aplicativo local. A Vercel hospeda somente o estúdio gratuito e
recebe, opcionalmente, o storyboard importado. O modo local pode usar a franquia
elegível do ChatGPT. A concessão do escopo comprova permissão para tentar
planejar. A disponibilidade efetiva só se confirma quando uma chamada termina
com sucesso. A publicação de uma integração paga ou hospedada remotamente
exige o processo de aprovação descrito pela OpenAI.

```sh
python -m pip install -r requirements-chatgpt.txt
python -m film.chatgpt login
python -m film.chatgpt models
python -m film.chatgpt plan --model MODELO_DA_LISTA --theme "Uma cidade no fundo do mar" --out roteiro.json
```

No estúdio 3D, abra **Editar ou importar storyboard**, selecione o JSON e
clique em **Gerar MP4**. O JSON contém roteiro e direção, sem credenciais.
As escolhas dirigem personagem, cenários, objetos, câmera, iluminação,
gestos, expressões e efeitos do motor procedural. A voz sintetizada pelo
Piper e a composição do vídeo continuam locais. **Abrir A última luz do
abismo** carrega um exemplo de 65 segundos que pode ser renderizado sem login.

Use `python -m film.chatgpt status` para ver contas e permissões. Use
`login --new` para outro workspace, `use IDENTIFICADOR` para escolher uma
conta e `logout` para remover a sessão ativa. Se a permissão tiver sido
recusada, `login --consent` pede autorização novamente. Os tokens ficam
no diretório privado do aplicativo no perfil do usuário, e a renovação
é serializada. O cliente não configura chave, faturamento ou compra de
créditos. Confira as permissões e a utilização em
[Configurações do ChatGPT](https://chatgpt.com/settings/usage). Após um
limite, use o modo gratuito ou tente novamente com `--retry-limit` depois
de conferir a conta. Se o plano ou workspace não for elegível, use o
modo gratuito.

O aplicativo chama Responses diretamente. Ele evita processos de agente,
comandos de shell e dependência de uma sessão do Codex. O endpoint aceita
planejamento de texto para o storyboard e o render é feito pelo motor web.
Os testes de integração usam respostas simuladas para OAuth e a API;
o login real exige consentimento na instalação do usuário.

```sh
python -m unittest film.test_chatgpt
```

## Estúdio 3D no navegador

Na interface web, abra **Estúdio 3D com exportação MP4**. Digite um tema e
clique em **Gerar MP4**. O navegador cria as cenas, prepara a voz em português,
mede cada fala e exporta o vídeo vertical com legendas. A página também
pré-visualiza as cenas e aceita storyboard JSON editável.

- **Ficção procedural** aceita texto livre e usa seis famílias de cenário
  (submerso, espacial, floresta, deserto, cidade e laboratório). O tema orienta
  o ambiente e o título. As sequências e a personagem usam modelos narrativos
  e visuais reutilizáveis.
- **Resumo da Wikipédia** consulta a introdução do artigo em português e usa
  os trechos selecionados como narração. Use o título exato do artigo. A fonte
  acompanha o storyboard e aparece no vídeo. Revise o roteiro factual antes de publicar.
- O primeiro render baixa o modelo [Piper Faber](https://huggingface.co/diffusionstudio/piper-voices/tree/main/pt/pt_BR/faber/medium)
  de cerca de 63 MB. A voz é sintetizada no dispositivo. A geometria 3D é
  procedural, com juntas de braços e pernas, expressões e cinco ângulos de câmera.
- Para exportar, use Chrome ou Edge recente com WebGL 2, H.264 via WebCodecs
  e espaço para o modelo. A opção 720p reduz o custo em dispositivos modestos.
  AAC usa um codificador WASM se o navegador não disponibilizar o codec.
- A Vercel serve o site e os arquivos WASM. A renderização usa CPU/GPU e
  memória do dispositivo, sem função serverless de vídeo e sem API paga.

Para rodar a mesma interface localmente, use Node.js 20.19+ ou 22.12+:

```sh
cd web
npm ci
npm test
npm run dev
```

Para produzir o build estático, execute `npm run build` em `web` e publique
`web/dist`. O projeto Git conectado à Vercel deve usar `web` como diretório raiz.
O fluxo de Pisa em Python abaixo mantém suas próprias ilustrações e seu formato
de storyboard.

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

O estúdio Python roda na máquina que tem Piper e FFmpeg instalados. O motor atual usa ilustração em perspectiva e câmera 2D,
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

Os fluxos anteriores continuam disponíveis no repositório.


## Codex como diretor do vídeo (serviço local)

Esta modalidade reutiliza o OAuth oficial em film/chatgpt_auth.py e o motor 3D do navegador. Não usa API key, Gemini ou credenciais do Codex CLI, e não envia tokens ao navegador. Uso depende de consentimento e elegibilidade. No ChatGPT, mantenha desativado qualquer uso de créditos adicionais: https://chatgpt.com/settings/usage. A lista de modelos não comprova acesso a uma inferência.

1. Instale Python 3.11+, Node.js 22.12+, Codex CLI oficial (npm install -g @openai/codex), Chrome/Edge recente.
2. Na raiz, instale pip install -r requirements-chatgpt.txt.
3. Em web, execute npm ci, npm test e npm run build. Volte à raiz.
4. Execute python -m film.local_video e abra http://127.0.0.1:8765/studio.html.
5. Escolha Codex · assinatura ChatGPT. Clique Continue with ChatGPT, autorize no navegador oficial e selecione um modelo. Se já autorizado, Atualizar modelos reutiliza a sessão. Também é possível usar python -m film.chatgpt login --consent.
6. Confirme na interface que desativou créditos adicionais nas configurações do ChatGPT. O serviço não consegue inspecionar nem alterar essa configuração remotamente. Digite o tema e clique Gerar MP4. O Codex recebe as ferramentas engine_contract e submit_storyboard. O contrato informa cenários, objetos, câmera, poses, expressões, sons e trilhas por fala. O servidor executa o validador real em Node e devolve os erros para o agente corrigir. Somente turn/completed com status completed e storyboard válido libera o renderizador existente. O navegador sintetiza voz local, anima, codifica H.264/AAC e disponibiliza o MP4. Mantenha a aba aberta.
7. O botão Cancelar interrompe a tarefa local ou o render. O serviço aceita uma geração por vez, mantém até 12 registros em memória e não persiste vídeos ou histórico após reinício. Cada geração inicia um novo thread em ambiente temporário. O OAuth renova antes de cada tarefa, com lock e substituição atômica; cada app-server recebe o token atualizado. Se o turno falhar com indicação explícita de token inválido ou expirado, o serviço tenta uma única renovação sincronizada e reinicia o App Server para retomar o thread salvo no mesmo diretório temporário. Outros erros não repetem a inferência automaticamente. A renovação durante a execução precisa de validação real.

Teste real (requer consentimento do usuário, não pode ser substituído por mocks): faça o fluxo acima com um tema novo, verifique no terminal ausência de erros, observe a geração e a renderização na interface, reproduza o vídeo com áudio, baixe o MP4 e confira o uso no ChatGPT. Teste também cancelamento, token expirado, modelo inelegível, franquia esgotada e reinício. Não habilite créditos adicionais. Se o modelo não suportar as ferramentas experimentais do App Server, selecione outro modelo elegível. Verifique a compatibilidade da versão instalada com a documentação do protocolo.

Segurança: apenas 127.0.0.1, checagem Host/Origin, capacidade CSRF, sem CORS, sem logs de tokens, ambiente CODEX_HOME temporário, política read-only/never, shell desabilitado na configuração, ferramentas de domínio limitadas. O sandbox depende do sistema operacional e da versão do Codex; não constitui isolamento forte contra leitura de arquivos por um agente adversarial. Não exponha a porta, nem coloque a integração em servidor multiusuário. Nenhum código gerado pelo modelo é executado pelo motor.

Vercel: continue hospedando somente as modalidades estáticas existentes. O serviço de OAuth e App Server é local; não faça proxy público para ele. A documentação reserva este fluxo a apps locais/open-source e solicita contato para apps pagos ou hospedados remotamente. Não há deploy remoto desta integração.

Referências oficiais:
- https://developers.openai.com/siwc/token-sharing-open-source
- https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server
- https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
- https://github.com/openai/codex/tree/main/codex-rs/app-server
