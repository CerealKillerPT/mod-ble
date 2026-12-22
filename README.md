# Mod BLE — v1.2

Página Web Bluetooth para ler o estado e mudar a potência, a voltagem e o modo de um Vandy Vape Jackaroo Dual. Foi escrita de raiz a partir do [PROTOCOLO.md](PROTOCOLO.md), sem usar código do `vandy-control` nem da app oficial. É um só `index.html`, sem dependências, e pode ser instalada como app (PWA) que abre sem internet.

## Ficheiros

| Ficheiro | Para quê |
|---|---|
| `index.html` | A página: interface, protocolo e autotestes |
| `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png` | Instalação como app |
| `sw.js` | Service worker: a página vem da rede quando há internet; sem internet, abre a cópia guardada |
| `PROTOCOLO.md` | Análise do protocolo: o que está confirmado no mod e o que é suposição |
| `dev/` | Versão de desenvolvimento, em `/dev/` |
| `versoes/` | Versões de desenvolvimento anteriores à v1.0, só para referência |

A v1.0, a v1.1 e a v1.1.1 continuam disponíveis nas tags `v1.0`, `v1.1` e `v1.1.1`.

## Como publicar

O Web Bluetooth só funciona em **https://** (ou em `localhost`). Abrir o ficheiro com duplo clique (`file://`) não basta.

1. Publica os 6 ficheiros da raiz juntos, na mesma pasta, num alojamento https. Por exemplo:
   - **GitHub Pages:** envia este repositório para o GitHub e ativa Settings → Pages → *Deploy from a branch* (`main`, pasta `/`).
   - **Netlify Drop:** arrasta a pasta para app.netlify.com/drop.
2. No telemóvel, abre o endereço no **Chrome** (Android) com internet, pelo menos na primeira vez.
3. Instala a app: Avançado → **Instalar no telemóvel**, ou menu do Chrome → *Adicionar ao ecrã principal*. Em Avançado → App deve aparecer "Disponível sem internet".

**Quando publicares uma versão nova**, muda `VERSION` em `sw.js` e o número da versão em Avançado → App, no `index.html`.

- **Com internet**, a página vem sempre da rede.
- **Sem internet**, abre a última cópia guardada.
- **Vindo da v1.0** (que servia primeiro a cache), pode ser preciso abrir a app duas vezes até aparecer a versão nova.
- **O `/dev/` e as outras páginas do site** não passam pelo service worker da raiz: só a página da raiz e os seus ficheiros ficam guardados.
- **Predefinições e preferências** ficam guardadas no telemóvel (`localStorage`) e passam de uma versão para a outra.

Para testar no PC sem publicar, serve a pasta em localhost, por exemplo com `npx serve .`, e abre-a no Chrome.

## Como ligar ao mod

1. Liga o Bluetooth do telemóvel e acorda o mod.
2. Carrega em **Ligar** (o botão grande no centro do mostrador) e escolhe o mod na lista do Chrome. Aparece com o nome que lhe deste.
   - Se o mod não aparecer, ativa Avançado → "Mostrar todos os equipamentos BLE ao ligar".
3. Ao ligar, a página lê:
   - o modo ativo, com `02000000`;
   - os valores de WATTS, Volt e TC Ni, Ti e SS, com `02000012`, `02000011`, `02000018`, `02000019` e `0200001a`;
   - outra vez o modo ativo, com `02000000`. Se for diferente do primeiro, bloqueia.

   Enquanto não houver resposta ao primeiro `02000000`, os controlos ficam inativos.
4. Se o mod pedir verificação, aparecem 4 dígitos. Confirma que são iguais aos do ecrã do mod antes de aceitar. No Jackaroo Dual testado, a verificação não foi pedida.

**Mudar de modo.** Os botões por baixo do mostrador são **WATTS**, **VOLT**, **SS**, **Ni** e **Ti** (TC SS, TC Ni e TC Ti).

- **De onde vêm os valores:** cada trama é feita com o último estado que o mod enviou desse modo nesta ligação. A página não inventa valores.
- **TC:** copia os bytes 4–8 sem os alterar (temperatura, limite de watts e bytes 7–8) e mostra o aviso "Usa o modo do metal da tua coil. Kanthal não funciona em TC."
- **Confirmação:** depois de mudar, a página lê o modo ativo e compara os valores (em TC, os bytes 4–8). Se algo não bater certo, bloqueia.
- **Bypass:** aparece só em leitura.

**Mudar o valor.** Arrasta a bolinha do arco, usa −/+ ou toca numa predefinição (por baixo do arco, só em WATTS). Em Avançado há também o campo "Ir para…" e o "Guardar atual".

- **WATTS:** só inteiros de 5 a 188 W, com −1/+1.
- **Volt:** de 0.50 a 8.00 V, com −0.1/+0.1. Com atomizador, mostra os watts estimados (V² / Ω) e avisa em destaque acima de 188 W.
- **TC:** o arco é só de leitura, com o limite de watts em pequeno. A temperatura, o limite e os bytes 7–8 só se mudam no mod.
- **Toques seguidos e toque longo no −/+:** são juntados e só o valor final é enviado, cerca de 300 ms depois de largares.
- **Arco:** só se arrasta a partir da bolinha, de 5 em 5 W (0.1 V em Volt), e só envia quando a largas. Durante o arrasto, as notificações do mod não mexem na bolinha. Se o mod mudar de modo, a ligação cair ou o browser cancelar o gesto, o arrasto é cancelado e não é enviado nada.
- **Verificação:** depois de cada envio, a página lê o valor de volta. Se o mod devolver outro valor ou não responder em 4 s, **nenhum envio é feito** até desligares e voltares a ligar.
- **Valor em grande:** é sempre o que o mod devolveu. Um valor pedido e ainda não confirmado aparece esbatido, com "à espera do mod…". A notificação `05` aparece como "recebido", mas a confirmação é sempre a leitura do estado.
- **Modo de testes** (Avançado, ligado por omissão): cada envio mostra a trama em hex e pede confirmação. Desligado, os envios são imediatos, com as mesmas verificações.

**Encontrar o mod:** o ícone do altifalante, no topo, envia `30000000`; tocar outra vez envia `300000ff` para parar.

O log em hex de tudo o que é enviado e recebido está em Avançado → **Log**, com o botão "Copiar log". O botão "Executar autotestes" verifica o CRC, as tramas e os bloqueios.

## Comandos permitidos e bloqueados

Todas as tramas passam por uma lista de comandos permitidos (`checkAllowed` em `index.html`) antes de serem escritas. **O que não está na lista é bloqueado** e fica registado no log como `BLOQ`.

**Permitidos:**

| Trama | Para quê |
|---|---|
| `02000000`, `02000011`–`0200001A` | Ler o estado e os parâmetros de um modo |
| `36000027` | Pedido do modo ativo. A resposta `37` só fica no log: o byte 3 não é o modo (PROTOCOLO.md §1.17) |
| `F600000000000000`, `F6000000000000FF`, `F6000000000000FE` | Responder à verificação de 4 dígitos |
| `04 00 00 02 PP 00×13 CRC` | WATTS: PP = 5–188 W |
| `04 00 00 01 VV VV 00×12 CRC` | Volt: V × 100 em u16 LE, de 0.50 a 8.00 V |
| `04 00 00 0M B4…B8 00×9 CRC` (M = `08`, `09`, `0A`) | TC Ni, Ti e SS, com os bytes 4–8 copiados do mod. Regras: temperatura de 200 a 600 °F ou de 100 a 315 °C, limite de 5 a 188 W e bytes 7–8 diferentes de 0 |
| `30000000`, `300000ff` | Encontrar o mod: tocar e parar o som |

Todas as tramas `04` precisam de CRC-16/MODBUS válido e dos bytes restantes a zero.

**Bloqueados, e porquê:**

| O quê | Porquê |
|---|---|
| **Disparo remoto** | Acionar a resistência à distância é perigoso: aquecimento sem o mod na mão, bateria, fogo. A app oficial também não o tem. Não existe no código. |
| **`0e00004f5441`** (entrar em OTA) e **atualização de firmware (Nordic DFU)** | Um firmware errado ou interrompido pode inutilizar o mod. Não existe no código, e o comando de entrada em OTA está explicitamente nos autotestes de bloqueio. |
| **Curvas de potência** (`12…`, `18…`, `1E…`, `24…`, `2A…` e leituras `14…`, `1A…`, `20…`, `26…`, `2C…`) | O formato não está confirmado (ver PROTOCOLO.md §1.5). Uma curva mal escrita muda o comportamento do disparo. |
| **Temas** | Não há formato conhecido e podem usar o mesmo mecanismo do firmware, com o mesmo risco. Só serão considerados com confirmação explícita do risco e da compatibilidade. |
| **Bypass** (`04` com M = `0B`, e a leitura `0200001B`) | Só leitura: o Bypass nunca é enviado. |
| **Modos `03`–`07`** | Não existem no Jackaroo Dual. |
| **Alterar a temperatura, o limite ou os bytes 7–8 em TC** | Não há controlos para isso. Os bytes 7–8 parecem ser o TCR, mas é só uma hipótese (PROTOCOLO.md §1.16). |
| `3600008A`, `fc`, `380000` e qualquer outro | Não são necessários e o efeito não está confirmado. |
| Valores fora dos limites ou não inteiros | A página recusa antes de montar a trama, e a lista de permitidos recusa outra vez. |

## Estado

- **v1.0:** potência em WATTS. Confirmada a funcionar no mod real (Jackaroo Dual) em 2026-12-22.
- **v1.1:** mudança de modo entre WATTS, Volt e TC SS, Ni e Ti, e Volt com −/+ e barra. Testada no mod real como dev-modos-6 em 2026-12-22.
- **v1.1.1:** correção do service worker. Na v1.1, abrir o `/dev/` ou outra página do site podia deixar essa página guardada no lugar da app para usar sem internet.
- **v1.2:** novo ecrã com o mostrador (arco com bolinha, −/+ com toque longo, predefinições por baixo do arco e baterias em 6 barras). O protocolo, a lista de comandos permitidos e as verificações são os da v1.1.1. Testada no mod real como dev-a-1 em 2026-12-22.
- O que está confirmado no mod e o que ainda falta verificar estão em [PROTOCOLO.md §1.10](PROTOCOLO.md).

Projeto pessoal, sem ligação à Vandy Vape. Usa por tua conta e risco.
