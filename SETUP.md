# AI Video Creator — MVP

Python 3.11+, FFmpeg com libass e ffprobe. Em Ubuntu: `sudo apt-get update && sudo apt-get install -y ffmpeg fonts-dejavu-core`.

```sh
pip install -r requirements.txt
streamlit run app.py
```

Insira um roteiro curto e envie gameplay próprio ou licenciado. A aplicação gera um MP4 vertical de 30 segundos, com narração e legendas. Edge TTS depende de acesso à internet e de um serviço externo sem garantia de disponibilidade ou gratuidade permanente. Geração de cenas por IA, divisão automática em episódios e efeitos sonoros ainda não implementados. Não há provisionamento de nuvem nem chamadas pagas configuradas.
