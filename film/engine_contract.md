# Contrato de direção do motor 3D v2

Chame `submit_storyboard({board: …})` com JSON puro. Crie um curta original em português brasileiro. O gancho estabelece uma pergunta, cada plano altera a informação ou o conflito, o clímax depende de uma ação e o plano final mostra a consequência. Procure alternar plano geral, detalhe e reação. Escreva falas curtas que caibam na duração. Para 30–40 s, 55–85 palavras costumam permitir pausas. O compilador e o navegador alocam a duração a partir da voz real.

## Estrutura

- Raiz `{version:2, kind:"fiction", title, genre, duration, world?, cast, scenes}`. Título de 3–90 caracteres. Gênero `suspense|drama|adventure`. Duração inteira de 15–90 s. Mundo `city|forest|desert|ocean|space|lab`, padrão `city`.
- Até quatro identidades no elenco `cast`. Cada pessoa tem `{id,name,profile,suit,skin,hair,hairStyle}`. Identificadores de 2–24 caracteres com letras minúsculas, dígitos e hífens, começando por letra. Nome até 28 caracteres, cores `#RRGGBB`, perfis `operator|keeper|courier`, cabelo `short|crest|bob|bun|curly`. Figurino e rosto persistem sob a mesma identidade.
- Duas a cinco cenas `{label,stage,shots}`, título até 45 caracteres. Cada cena tem 1–5 planos. Palcos `relay-yard|relay-control|street|tunnel|archive|bridge|dock|chamber|room|hall|forest-path|desert-ruins|lunar-ridge|lab-workbench|reef-dock`. A entrada e sala da repetidora formam um par coerente. Os palcos têm x lateral, y vertical, z de profundidade. Prefira manter os personagens perto de x entre -2 e 2.
- Plano `{intent,line,light,actors,camera,speaker?,voice?,props?,sounds?,gate?}`. `intent` descreve a ação visível ou a função do plano em até 145 caracteres. `line` até 175 caracteres e palavras de até 34. Luz `work|emergency|blackout|signal`. `lightTo` opcional define a luz de destino e `lightAt` a fração do plano em que a transição começa (maior que 0 e menor que 0.92). Omissão de `speaker` indica narrador. Diálogo presencial aponta para um ator do plano. `voice:"radio"` permite um locutor do elenco fora de quadro e exige um objeto `radio` no plano.
- Ator `{id,at?,to?,yaw?,pose,mood,look?,gesture?,left?,right?}`. `at` e `to` são vetores `[x,y,z]` com componentes de -18 a 18. Dentro de uma cena, ao omitir `at`, o ator continua a partir da última marca do plano anterior em que aparece no elenco consecutivo. `yaw` opcional, em radianos de -π a π. Pose `stand|listen|reach|walk|run|brace|kneel|pull|swim|float`. Emoção `calm|worry|focus|surprise|relief|fear`. Olhar pode apontar para outro ator ou objeto presente. Gesto opcional `wave|point|talk|flinch`.
- Até oito objetos distintos `{id,at,to?,display?}`. IDs `beacon|radio|gate|button|network|buoy|hatch|beam|handhold|phone|roomdoor|table|fuse|fusebox`. Objetos com `to` seguem a trajetória entre as marcas. `spin:[início,fim]` é opcional, em radianos de -π a π. `phone` aceita `incoming|self|connected|sister|off`. `gate:[início,fim]` aceita dois números de 0–1 para indicar o estado de abertura.
- Contato `left` ou `right` recebe `{prop,shape,during?}`. `prop` é o ID de um objeto presente, `shape` é `grip|finger|fist` e `during` é uma janela ordenada de 0 a 1, padrão `[.2,.77]`. O braço segue o objeto nessa janela. Posicione a pega entre 0,3 e 0,65 m do ombro e use a mão que está do lado do objeto. Centro aproximado da mão com o corpo neutro: y≈1,1 m. Altura do ombro: 1,69 m. A interação pode combinar deslocamento de objeto e gesto, por exemplo retirar um fusível enquanto outro ator reage.
- Câmera `{format,subject,side?,push?,offset?,ensemble?}`. Formato `wide|medium|close|detail`. `detail` aponta para objeto; os outros apontam para membro do elenco. `side` de -1 a 1, `push` de -.35 a .35. `offset` opcional é o deslocamento explícito relativo ao alvo, de magnitude .55–9 m. `ensemble:true` em plano geral ou médio enquadra os atores presentes. Evite cortar o rosto involuntariamente ou filmar através de paredes.
- Até oito sons por plano `{at,sound}`. `at` é fração de 0–1 do plano. Catálogo `ring|steps|slam|ping|knock|answer|current|gate|click|wake|splash|latch|breath|trip|spark|relay|wind`. Sincronize os sons com o contato, o corte ou a mudança de luz.

Exemplo de plano em que Joana, identificada como `joana` no elenco, recebe uma mensagem da própria voz:

```json
{
  "intent": "O rádio adianta a ordem que Joana ainda vai dar",
  "line": "Anselmo, larga o fusível. Agora.",
  "speaker": "joana",
  "voice": "radio",
  "light": "signal",
  "actors": [{"id":"joana","at":[-0.48,0,0],"pose":"listen","mood":"worry","look":"radio"}],
  "props": [{"id":"radio","at":[-0.12,1.37,0.38]}],
  "camera": {"format":"detail","subject":"radio","offset":[0.74,0.29,0.89],"push":0.19},
  "sounds": [{"at":0.05,"sound":"click"}]
}
```

Use números com zero antes do decimal no JSON entregue. `web/studio/cinema-o-aviso.json` é um exemplo completo. O contrato não contém código nem caminhos de assets. O motor compila planos para o rig existente, e o validador do estúdio ignora qualquer trilha derivada fornecida ao importar V2. A entrada legada continua disponível para storyboards anteriores.
