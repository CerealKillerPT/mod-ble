# Mod BLE — v1.0

Página Web Bluetooth para ler o estado e mudar a potência de um Vandy Vape Jackaroo Dual. Foi escrita de raiz a partir do [PROTOCOLO.md](PROTOCOLO.md), sem usar código do `vandy-control` nem da app oficial. É um só `index.html`, sem dependências, e pode ser instalada como app (PWA) que abre sem internet.

## Ficheiros

| Ficheiro | Para quê |
|---|---|
| `index.html` | A página: interface, protocolo e autotestes |
| `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png` | Instalação como app |
| `sw.js` | Service worker: guarda os ficheiros para abrir sem internet |
| `PROTOCOLO.md` | Análise do protocolo: o que está confirmado no mod e o que é suposição |
| `versoes/` | Versões de desenvolvimento anteriores à v1.0, só para referência |

## Como publicar

O Web Bluetooth só funciona em **https://** (ou em `localhost`). Abrir o ficheiro com duplo clique (`file://`) não basta.

1. Publica os 6 ficheiros da raiz juntos, na mesma pasta, num alojamento https. Por exemplo:
   - **GitHub Pages:** envia este repositório para o GitHub e ativa Settings → Pages → *Deploy from a branch* (`main`, pasta `/`).
   - **Netlify Drop:** arrasta a pasta para app.netlify.com/drop.
2. No telemóvel, abre o endereço no **Chrome** (Android) com internet, pelo menos na primeira vez.
3. Instala a app: Avançado → **Instalar no telemóvel**, ou menu do Chrome → *Adicionar ao ecrã principal*. Em Avançado → App deve aparecer "Disponível sem internet".

**Quando publicares uma versão nova**, muda `VERSION` em `sw.js`. Assim os telemóveis descarregam os ficheiros novos em vez de usarem os que estão em cache.

Para testar no PC sem publicar, serve a pasta em localhost, por exemplo com `npx serve .`, e abre-a no Chrome.

## Como ligar ao mod

1. Liga o Bluetooth do telemóvel e acorda o mod.
2. Carrega em **Ligar** e escolhe o mod na lista do Chrome. O nome é o que deste ao mod, por exemplo "Estanislau".
   - Se o mod não aparecer, ativa Avançado → "Mostrar todos os equipamentos BLE ao ligar".
3. A página pede o estado (`02000000`) e o modo ativo (`36000027`), e mostra os watts, a resistência, os puffs e as duas baterias.
4. Se o mod pedir verificação, aparecem 4 dígitos. Confirma que são iguais aos do ecrã do mod antes de aceitar. No Jackaroo Dual testado, a verificação não foi pedida.

**Mudar os watts.** Usa −1/+1, a barra deslizante, o campo "Ir para…" ou uma predefinição.

- **Limites:** só inteiros de 5 a 188 W. Cada valor vai num só envio.
- **Toques seguidos:** são juntados e só o valor final é enviado, cerca de 300 ms depois do último toque.
- **Barra:** só envia quando a largas.
- **Verificação:** depois de cada envio, a página lê o valor de volta. Se o mod devolver outro valor ou não responder em 4 s, **nenhum envio é feito** até desligares e voltares a ligar.
- **Valor em grande:** é sempre o que o mod devolveu.
- **Modo de testes** (Avançado, ligado por omissão): cada envio mostra a trama em hex e pede confirmação. Desligado, os envios são imediatos.

**Encontrar o mod:** o botão "Tocar som" envia `30000000`, e "Parar som" envia `300000ff`.

O log em hex de tudo o que é enviado e recebido está em Avançado → **Log**, com o botão "Copiar log". O botão "Executar autotestes" verifica o CRC, as tramas e os bloqueios.

## Comandos permitidos e bloqueados

Todas as tramas passam por uma lista de comandos permitidos (`checkAllowed` em `index.html`) antes de serem escritas. **O que não está na lista é bloqueado** e fica registado no log como `BLOQ`.

**Permitidos:**

| Trama | Para quê |
|---|---|
| `02000000`, `02000011`–`0200001A` | Ler o estado e os parâmetros de um modo |
| `36000027` | Ler o modo ativo |
| `F600000000000000`, `F6000000000000FF`, `F6000000000000FE` | Responder à verificação de 4 dígitos |
| `04 00 00 0M PP 00×13 CRC` | Mudar a potência: só M = `02`–`07` (modos de potência), PP = 5–188 W, CRC-16/MODBUS válido, restantes bytes a zero |
| `30000000`, `300000ff` | Encontrar o mod: tocar e parar o som |

**Bloqueados, e porquê:**

| O quê | Porquê |
|---|---|
| **Disparo remoto** | Acionar a resistência à distância é perigoso: aquecimento sem o mod na mão, bateria, fogo. A app oficial também não o tem. Não existe no código. |
| **`0e00004f5441`** (entrar em OTA) e **atualização de firmware (Nordic DFU)** | Um firmware errado ou interrompido pode inutilizar o mod. Não existe no código, e o comando de entrada em OTA está explicitamente nos autotestes de bloqueio. |
| **Curvas de potência** (`12…`, `18…`, `1E…`, `24…`, `2A…` e leituras `14…`, `1A…`, `20…`, `26…`, `2C…`) | O formato não está confirmado (ver PROTOCOLO.md §1.5). Uma curva mal escrita muda o comportamento do disparo. |
| **Temas** | Não há formato conhecido e podem usar o mesmo mecanismo do firmware, com o mesmo risco. Só serão considerados com confirmação explícita do risco e da compatibilidade. |
| **Voltagem e temperatura** (`04` com M = `01` ou `08`–`0A`) | Fora do âmbito e não testados no mod. Os valores têm outra codificação. |
| **Mudança de modo** (`03…`/`07…` enviados), `3600008A`, `fc`, `380000` e qualquer outro | Não são necessários e o efeito não está confirmado. |
| Potência fora de 5–188 W ou não inteira | São os limites do mod. Fora deles, a página recusa antes de montar a trama. |

## Estado

- **v1.0:** confirmada a funcionar no mod real (Jackaroo Dual), em 2026-12-22.
- O que está confirmado no mod e o que ainda falta verificar estão em [PROTOCOLO.md §1.10](PROTOCOLO.md).

Projeto pessoal, sem ligação à Vandy Vape. Usa por tua conta e risco.
