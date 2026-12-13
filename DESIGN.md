# AI Video Creator — Sala de montagem

Direção escolhida: estação de montagem cinematográfica, em carvão neutro, imagem como foco e cobre claro reservado para ações e seleção. Modo principal Operate. A experiência de entrada apresenta o material audiovisual real, não ilustrações genéricas.

## Tokens
Base #111114, navegação #151519, superfície #1b1b20, controles #202025, monitor #09090b. Texto #f0eee9, secundário #b0acaa, destaque #e7b879 sobre texto escuro #171310. Bordas #333239. Manrope local, títulos com peso 750, controles 14 px, metadados 11–12 px. Alvos de interação 44 px como base; controles compactos do transporte 40–42 px. Foco visível, seleção por cor e contorno, estados desabilitados, movimento reduzido.

## Composição
Início: composer com método, duração, ambiente procedural e estratégia de IA; seleção de modelos autorizados permanece na conta, porque o contrato do backend não recebe modelo individual na geração. Pôster real de exemplo. Projeto ativo usa quadro gerado pelo motor; projetos abertos ou salvos na sessão ganham miniaturas em memória, sem imagens falsas ou novas chamadas de API. Demais projetos usam ícone neutro.

Estúdio: monitor de vídeo central, timeline com quadros reais, seleção de cena, transporte para a ação em prévia e posição estimada por duração/palavras. A timeline não é o tempo final da narração; o rótulo indica estimativa. O ajuste detalhado de acontecimentos permanece acessível. MP4 concluído mantém controles nativos de vídeo. No celular, abas prévia/roteiro preservam o estado e a navegação inferior continua funcional.

Conta: autenticação individual com quadro do próprio motor, botão oficial Google preservado, perfil e segurança, provedores, consumo e preferências em contextos próprios. Nenhum contrato de autenticação ou segredo é modificado. Miniaturas privadas são limpas no logout.

## Refinamento da interface
Conta sem cartão envolvente; navegação lateral no desktop e categorias individuais no celular. Confirmação de senha somente durante vinculação/desvinculação. Provedores com divulgação progressiva, sem expor credenciais; comparação de modelos fica recolhida, e no celular apenas o provedor selecionado permanece visível durante configuração. Biblioteca em galeria, pesquisa e ordenação por título; miniaturas reais em memória, sem persistir dados privados no disco. Quando a listagem retorna o storyboard, até quatro frames são regenerados em tempo ocioso com o motor existente, sem novas requisições; se não houver storyboard nem frame disponível, usa-se o placeholder neutro. Metadados aparecem somente quando fornecidos pela API. Editor de falas por cena sem alterar coreografias; texto e JSON continuam disponíveis. Preferências são temporárias e vinculadas aos controles do estúdio. O símbolo usa dois cantos de enquadramento e um triângulo; âmbar com texto escuro para ação primária. Estados de autorização, consumo e projeto derivam do backend, não de estimativas fictícias.

## Verificação
Impeccable oficial, modo Operate: craft-floor, critique, audit e polish. O workflow visual-review instala a skill e executa o launcher e detector; os testes Playwright capturam o build local em sete larguras. Os endpoints privados são interceptados com fixtures identificadas, sem OAuth real ou inferência paga. Aprovação estética depende da inspeção das imagens. A branch permanece excluída de deployments Vercel; nenhum merge automático.
