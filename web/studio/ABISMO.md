# A última luz do abismo

No corte anterior, a corrente movia partículas enquanto Íris mantinha a pose de
caminhada. As três batidas, o botão pressionado, o irmão e o resgate existiam
principalmente na narração. A revisão usa a lista abaixo para verificar se cada
fala tem uma ação, um enquadramento e um resultado reconhecíveis na imagem.

| Acontecimento | Ação visível |
| --- | --- |
| Luz nas ruínas | O emissor pulsa e Íris interrompe a descida. |
| Resposta no rádio | Um insert mostra o rádio repetir os pulsos sob a mão de Íris. |
| Busca da origem | Íris vira o corpo para a entrada. |
| Fluxo na passagem | As partículas passam de um lado para o outro junto aos aros. |
| Corrente arrasta Íris | O corpo é deslocado e girado. A pose e a câmera acompanham o arrasto. |
| Três batidas | A luva toca o metal e recua entre os três contatos. Cada contato dispara som e partículas. |
| Resposta atrás do metal | A fechadura emite três pulsos separados. Íris recua para escutar. |
| Abertura | A trava pulsa e a folha desliza lateralmente. Íris libera a passagem. |
| Descoberta do transmissor | Um contraplano mostra Íris entrando e encontrando o visor. |
| Repetição do socorro | Um insert mostra o visor pulsando. |
| Descoberta do botão | O botão vermelho ocupa o quadro antes da aproximação da luva. |
| Pressão do botão | O indicador articulado toca e deprime o botão. O clique usa o mesmo instante. |
| Sinal na primeira torre | O transmissor pulsa e as primeiras janelas acendem. |
| Retransmissão | A câmera sobe e mostra as torres acendendo em sequência. |
| Resposta sob o cais | A mão de outro mergulhador alcança um rádio aceso. |
| Busca da abertura | Íris nada em direção ao alçapão marcado pelo clarão. |
| Irmão vivo | O segundo personagem reage e alcança Íris no mesmo quadro. |
| Lançamento | A boia sai da mão, sobe em arco, gira e desce pela abertura. A corda acompanha o movimento. |
| Resgate | O irmão segura a boia com as duas mãos e se desloca enquanto Íris recua e puxa a corda. |
| Última luz | Os dois seguram a boia. As janelas se apagam em cadeia e a boia permanece acesa. |

A lista está na ordem dos acontecimentos de `deep-signal.json`. A locução foi
ajustada para descrever o que aparece no quadro. Por exemplo, o resgate começa
visto sob o cais e a história dispensa a lembrança de infância e a duração do
desaparecimento.

Cada entrada de `blocking` corresponde à fala de mesmo índice. A duração é dada
pela fala sintetizada com sua folga de edição. Os tempos dos keyframes vão de
0 a 1 dentro dessa janela. `cast` controla personagens de forma independente,
`camera` define a posição, alvo e lente, e `props` posiciona objetos.
Os canais opcionais `gate`, `button` e `power` alteram o cenário.
`events` dispara som e efeito no mesmo ponto da linha do tempo.

O motor resolve o braço para alcançar o ponto de contato. Porta, lançamentos,
corda e resgate têm trajetórias dirigidas por keyframes. A sequência é
determinística e pode ser avançada quadro a quadro. Storyboards do formato
anterior continuam funcionando no renderizador procedural.
