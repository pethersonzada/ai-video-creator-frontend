# Integração experimental

atelierFromProduction aceita Cinema V2, resultado com board ou um envelope episodes com id e storyboard/board. Um cast no envelope fixa identidade, figurino e voz ao converter cada episódio. A edição é independente porque a conversão é pura. Ativos sem equivalente usam o cenário do gênero operacional do storyboard ou ficam fora do plano. A adaptação de objetos e de posições é aproximada.

O frontend pode passar rendererFactory: atelierComposite para renderMovie após selecionar o motor. O compositor recebe o canvas e a timeline de voz existentes. A configuração padrão continua usando o compositor anterior. Nenhum backend remoto é selecionado sem autorização explícita. A prova local usa Chromium, ONNX Runtime e FFmpeg. A integração ainda deve ser verificada no Android e com os manifestos reais do APK, além de BYOK autenticado e Surpreenda-me. A tradução mantém nome, voz e roupa a partir do elenco declarado; novos IDs são desenhados com perfis do catálogo.

Rollback: remover a seleção que passa rendererFactory ou selecionar o compositor econômico. O adapter é independente da autenticação, armazenamento, assinatura e publicação. As licenças permanecem em ATELIER.md. Cycles continua candidato opcional para exportação independente de cenas, sem acesso operacional ao Kaggle. A rodada não repetiu benchmarks NVIDIA.

## Evidência do encaixe

Em Chromium, renderMovie recebeu atelierComposite e um PCM sintético de um segundo pelo adaptador de teste. O resultado foi 41 quadros, com H.264, AAC e OPFS. As provas cinematográficas usam PCM real do Kokoro e mux local via FFmpeg. O teste de encaixe não valida voz em Android. A prova 1080p gerada pelo método fiction do Studio usa um tema de bosque. A correção de cotovelos dirige a dobra para fora do tronco na vista frontal.
