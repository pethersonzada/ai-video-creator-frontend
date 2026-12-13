# AI Video Creator

A sala de edição tem dois materiais. O espaço de criação usa papel mineral
claro e texto em tinta. A cabine de vídeo usa preto azulado. Vermelho coral
marca ações de criação e o foco. A cor dos filmes vem dos próprios quadros.

Manrope local organiza ideia, título de projeto e comandos. Use 48–72 px
para a entrada, 22–32 px para títulos operacionais e 14–16 px para controles.
Os tokens vivem em `web/studio/style.css`. Bordas organizam divisões; elevação
fica reservada para superfícies que contêm trabalho em curso.

Início, estúdio, projetos e conta são destinos com histórico. Conta,
provedores e consumo são contextos separados dentro da sessão. Uma chave
de API só é digitada na área de provedor. A sessão continua em memória.

No desktop, o monitor e a sequência ficam à esquerda do inspetor. No
celular, as abas Prévia e Roteiro alternam painéis preservando estado,
com ações de exportação junto do monitor e navegação inferior.

Os pôsteres Abismo e Estação são quadros exportados do próprio projeto.
A sequência usa ações, rótulos e número de falas do storyboard ativo.
Projetos que não têm imagem persistida usam um ícone de filme.

Hover altera o estado do controle em 140 ms. O único movimento contínuo é
a prévia iniciada explicitamente. Movimento reduzido suprime transições.

Fonte Manrope sob SIL OFL, distribuída junto com a licença. O ícone do
botão de autenticação é o ativo oficial do Google, servido localmente.
