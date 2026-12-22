# PROTOCOLO.md — Vandy Vape BLE (análise do `vandy-control`)

Data da análise: 2026-12-22
Fonte: `https://github.com/OctavioCore/vandy-control`, commit `ada48bd` (2 commits, ambos de 2026-12-07).
Método: análise estática apenas. **Nada foi compilado nem executado.** Os ficheiros originais não foram alterados.

Legenda usada ao longo do documento:

- ✅ **CONFIRMADO**: lido diretamente no código (smali ou Java), com a referência ao ficheiro.
- ⚠️ **SUPOSIÇÃO**: dedução razoável que o código não prova. Tem de ser verificada no mod real.
- ❓ **DESCONHECIDO**: o código não diz nada.
- 🟢 **CONFIRMADO NO MOD REAL**: observado no Jackaroo Dual do utilizador com nRF Connect (2026-12-22). Ver §1.9.

> **Atualização 2026-12-22, com capturas reais:** os UUIDs NUS, o layout da trama de estado e o CRC-16/MODBUS LE nas tramas **recebidas** estão confirmados no mod. A resposta a `02000000` é `03 00 00 MM` (com `MM` = `02`, o código do modo, e não `12`). O mod não pediu verificação. Detalhes em §1.9.
>
> **Versão 1.0 da página (2026-12-22):** o utilizador confirmou que **tudo funciona no mod real**: leitura do estado, mudança de watts num só envio (5–188 W, sem passos), leitura do valor de volta e "Encontrar o mod". Resumo do que fica confirmado em §1.10.

Os caminhos `smali/...` e `smali_classes2/...` são relativos a `apktool/` no repositório. O pacote da app é sempre `zz/md/gcl/electronic_cigarette/`, que omito abaixo.

---

## 0. Resumo executivo

1. O `vandy-control` **não é uma app escrita de raiz**. É o APK oficial *Vandy 1.6.1* (descarregado do APKPure), descompilado com apktool para smali e modificado: tem um servidor falso local, menos ecrãs e correções para Android 12+.
2. O protocolo BLE é o **Nordic UART Service (NUS)**: comandos curtos em hexadecimal, alguns com **CRC-16/MODBUS**. **Não há cifra.** A única "autenticação" é um código de 4 dígitos que o próprio mod envia **em claro** pela ligação BLE.
3. A app **não conhece nenhum modelo pelo nome** e não reconhece o Jackaroo Dual. A lista de modelos vinha do servidor (agora morto). No modo offline, aceita qualquer equipamento que anuncie o marcador `ff8888`.
4. O código **não tem temas nem envio de imagens**. O firmware é atualizado por **Nordic DFU** depois do comando `0e00004f5441` ("OTA" em ASCII).
5. Não encontrei **nenhum comando de disparo remoto**. Há comandos de **escrita** (potência, modo, curvas, temperatura, voltagem) e o comando de entrada em OTA. Esses comandos têm de ficar fora da v1.
6. O repositório **não tem licença** e contém código da Vandy Vape protegido por direitos de autor (ver §0.3).

---

## FASE 0 — Análise do projeto existente

### 0.1 Estrutura do repositório ✅

| Pasta / ficheiro | Conteúdo |
|---|---|
| `apktool/` | Árvore do APK oficial descodificada (~8 500 ficheiros smali, 949 recursos). É a "fonte" que compila. |
| `apktool/apktool.yml` | `apkFileName: Vandy_1.6.1_APKPure.apk`, `versionName 1.7.6`, `minSdk 21`, `targetSdk 33`. |
| `inject/.../offline/*.java` | 4 classes Java novas (li todas na íntegra): `OfflineMockInterceptor`, `OfflineFileUtil`, `CrashReporter`, `DeviceIdUtil`. |
| `.github/workflows/release.yml` | CI que compila e assina com segredos do repositório e publica uma Release. |
| `apk/` | **Não existe.** |
| `temas/` | **Não existe.** |
| `reference/jadx/` | Está no `.gitignore`, por isso não vem no clone. |

Consequência para a Fase 1: como não há APK em `apk/`, **não usei o JADX** (de qualquer forma, não está instalado nesta máquina). Analisei o smali do `vandy-control`, como pediste.

### 0.2 O código é seguro? Que permissões pede?

**Código novo (Java em `inject/`)** ✅: li as 4 classes e não encontrei nada malicioso.
- `OfflineMockInterceptor`: responde localmente a pedidos cujo caminho termina em `.rm` (as 34 APIs antigas). Guarda os dados em `SharedPreferences`. **Os outros pedidos HTTP seguem para a rede** (`chain.proceed`), mas os servidores (`app.vandyvape.com:8088`, `47.106.196.51`) estão mortos.
- `DeviceIdUtil`: faz parsing protegido do anúncio BLE (ver §1.6).
- `OfflineFileUtil`: copia um ficheiro escolhido pelo utilizador para `cache/dfu/firmware_*.zip`. **Serve para carregar firmware local** (é usado por `UpdateFileActivity`).
- `CrashReporter`: quando a app falha, escreve o stack trace em `files/`, em `Download/vandy_crash.log` e **na área de transferência**. É uma pequena fuga de privacidade, mas não é malicioso.

**Código herdado (smali do APK oficial)** ⚠️: não auditei os ~8 500 ficheiros, que incluem bibliotecas de terceiros (Glide, RxJava, Retrofit, ViseBle, Nordic DFU, Firebase, Facebook, Umeng, ZXing). A origem é um **mirror de terceiros (APKPure)**, e não consigo verificar se esse APK base é idêntico ao da Play Store. Os problemas concretos que encontrei:

| Problema | Onde | Gravidade |
|---|---|---|
| `DfuService` declarado `android:exported="true"` **sem permissão**. Qualquer app instalada pode chamar o serviço de atualização de firmware. | `AndroidManifest.xml` | **Alta** (é um caminho para alterar o firmware do mod) |
| `cleartextTrafficPermitted="true"` global (HTTP sem TLS) | `res/xml/network_security_config.xml` | Média |
| WebView com `addJavascriptInterface("imagelistner")` a carregar HTML vindo de `http://` | `main/device/UpdateDetailsActivity.smali` | Média (o servidor está morto, mas o código continua lá) |
| Chaves antigas no APK (Google Maps, Facebook App ID). Não as reproduzo aqui. | `res/values/strings.xml` | Baixa (o README admite) |
| O código de firmware/DFU continua presente; só foram removidos os botões da interface | `UpdateDetailsActivity`, `UpdateFileActivity`, `util/dfu/DfuService`, `no/nordicsemi/...` | **Alta** face às tuas regras |

**Permissões** ✅ (`apktool/AndroidManifest.xml`). Muitas são herdadas e desnecessárias:

- **Necessárias para BLE:** `BLUETOOTH`/`BLUETOOTH_ADMIN` (≤ API 30), `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT`, `ACCESS_FINE_LOCATION`/`ACCESS_COARSE_LOCATION` (scan em Android ≤ 11).
- **Úteis:** `POST_NOTIFICATIONS`, `VIBRATE`, `WAKE_LOCK`.
- **Desnecessárias para controlar o mod:** `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_NETWORK_STATE`, `CHANGE_WIFI_STATE`, `CAMERA`, `FLASHLIGHT`, `READ_PHONE_STATE`, `READ/WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`, `SYSTEM_OVERLAY_WINDOW`, `ACCESS_NOTIFICATION_POLICY`, `GET_TASKS`, `RESTART_PACKAGES`, `RECEIVE_BOOT_COMPLETED`, `DISABLE_KEYGUARD`.
- **Só para apps de sistema** (o Android ignora-as): `BLUETOOTH_PRIVILEGED`, `BROADCAST_PACKAGE_ADDED/CHANGED/INSTALL/REPLACED`.

### 0.3 Licença ✅

- **Não há ficheiro LICENSE.** O único ficheiro de licença é o `LICENSE-junit.txt` da biblioteca JUnit, que vem dentro do APK. Sem licença, aplica-se "todos os direitos reservados" ao que o autor escreveu.
- O README diz que o APK original é obra da Vandy Vape protegida por direitos de autor, e que o repositório é um *repack* para uso pessoal e não comercial, a retirar se o fabricante se opuser.
- Implicação prática: usar o `vandy-control` para **estudar o protocolo** e para uso pessoal no teu próprio mod é a utilização que o próprio projeto assume. **Redistribuir** uma app derivada dele (smali da Vandy) é juridicamente frágil. Uma app escrita de raiz que só implemente o protocolo não copia esse código.

### 0.4 Como identifica cada modelo? Reconhece o Jackaroo Dual?

✅ **Não reconhece.** Procurei no código, nos recursos e nos assets por "jackaroo", "dual" e outros nomes de modelos Vandy, sem resultados. A app não tem nenhum nome de modelo embutido.

O mecanismo original ✅ (`main/device/DeviceAddActivity.smali`, `DeviceAddActivity$1.smali`):
1. O servidor devolvia um catálogo (`get_device_list.rm`). Cada modelo tinha `modelName`, `minPower`, `maxPower`, `minVoltage`, `maxVoltage`, `imgUrl` e **`identification`**, uma lista de substrings separadas por vírgulas.
2. Durante o scan BLE, para cada equipamento **com nome**, a app converte o *scan record* em hex e extrai um ID de 32 caracteres hex (16 bytes) a seguir a `ff8888` (§1.6).
3. O equipamento aparece na lista se esse ID **contiver** uma das substrings `identification` do modelo escolhido.

No `vandy-control` ✅ (`OfflineMockInterceptor.catalog()`): o catálogo falso tem **um único modelo**, "Vandy Vape Device", com `identification = ""`, 5–200 W e 0–8,5 V. Como `"".split(",")` dá `[""]` e qualquer string contém `""`, **qualquer equipamento com `ff8888` é aceite** e não há distinção de modelo.

### 0.5 Como trata os temas e o firmware?

- **Temas** ✅: não existem no código. Não encontrei referências a temas, imagens de ecrã, `.bmp`, RGB565 ou logótipos ligadas ao BLE. ⚠️ Se o Jackaroo Dual suporta temas, isso indica que usava **uma versão mais recente da app oficial** do que a 1.6.1, com comandos que este código não tem.
- **Firmware** ✅: ver §1.8. Resumindo: comando `0e00004f5441` → o mod entra em bootloader → **Nordic DFU** com um `.zip`. O `vandy-control` removeu os botões, mas **o código continua no APK**. Além disso, `UpdateFileActivity` + `OfflineFileUtil` permitem escolher um `.zip` local (não encontrei nenhum ecrã que abra `UpdateFileActivity`) e o `DfuService` está exportado.

### 0.6 O que falta para suportar o Jackaroo Dual (usando o vandy-control como base)

| # | O que falta | Tipo |
|---|---|---|
| 1 | ~~Confirmar o serviço NUS `6e400001-…`~~ 🟢 confirmado. **Falta** confirmar o marcador `ff8888` no anúncio. | Verificação no mod |
| 2 | Obter o valor `identification` real do Jackaroo Dual (estava no servidor morto) ou identificá-lo pelo ID do anúncio. 🟢 O nome BLE pode ser personalizado pelo utilizador, por isso **não serve** para identificar o modelo. | Dados em falta |
| 3 | ~~Confirmar o layout da trama de estado~~ 🟢 confirmado com a resposta a `02000000`, incluindo as duas baterias (§1.9). **Falta** ver o valor `0xAA` com uma só bateria e a resposta a `0200001X`. | Verificação |
| 4 | Limites reais do modelo (potência, temperatura, voltagem). O mock usa 5–200 W genéricos. | Dados em falta |
| 5 | Temas: não há nada no código. Seria preciso o APK oficial mais recente (o que o Jackaroo usava) e analisá-lo. | Fonte em falta |
| 6 | Neutralizar a escrita de firmware (DFU, `0e00004f5441`, `DfuService` exportado), retirar permissões a mais e bloquear todos os comandos de escrita na v1. | Trabalho de limpeza |
| 7 | Corrigir o bug do CRC para valores < 0x100 (§1.3), se algum dia for preciso enviar comandos com CRC. | Bug |

---

## FASE 1 — Protocolo

### 1.1 GATT / UUIDs ✅

Fonte: `smali_classes2/.../util/BLEInstructions.smali` (UUID1..3). Uso em `DeviceAddActivity.smali` e `main/DeviceFragment.smali` (`bindChannel`).

| Papel | UUID | Propriedade usada |
|---|---|---|
| Serviço | `6e400001-b5a3-f393-e0a9-e50e24dcca9e` | — |
| Escrita (app → mod) | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` | `PROPERTY_WRITE` |
| Notificações (mod → app) | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` | `PROPERTY_NOTIFY` |

São os UUIDs padrão do **Nordic UART Service** (chip nRF da Nordic, o que bate certo com o uso de Nordic DFU).

🟢 **No mod real:** o serviço `6e400001` existe. `6e400002` aceita **Write** e **Write Without Response** (nRF Connect mostra `[W WNR]`) e `6e400003` faz **Notify** (`[N]`). O nome BLE do mod é personalizado e não identifica o modelo.

Biblioteca BLE: `com.vise.baseble` (ViseBle). `BluetoothDeviceManager.write()` divide cada comando em **pedaços de 20 bytes** e envia-os com **100 ms** de intervalo ✅ (`splitPacketFor20Byte`, `send`, `postDelayed 0x64`).

### 1.2 Formato geral das tramas

✅ Os comandos são strings hex convertidas em bytes (`HexUtil.decodeHex`). O padrão observado é:

```
[CMD 1 byte] [00] [00] [SUB 1 byte] [payload …] [CRC16 2 bytes, só em alguns comandos]
```

- Os comandos curtos de leitura (`02000000`, `36000027`, `30000000`, …) são enviados **sem CRC** ✅.
- `sendPower` (definir potência) envia `0400000M` + valor + `00…00` (13 bytes de zeros) + **CRC** ✅ (`ControlDevice1Fragment.smali`, `sendPower`).
- `postCurve` **calcula o CRC mas não o junta** à trama: só o escreve no log ✅. Parece um bug ou um descuido do código original.
- Nas notificações de estado, a app ignora os 2 últimos bytes (`substring(8, len-4)`) ✅. A app original **nunca verifica o CRC do que recebe**.
- 🟢 **No mod real**, as tramas recebidas terminam com **CRC-16/MODBUS em little-endian**, calculado sobre todos os bytes anteriores. Verificado nas tramas `03…` (`A5 E9`) e `31…` (`D0 E8`), ambas com **20 bytes**.

### 1.3 Checksum ✅ (CRC-16/MODBUS)

Fonte: `smali_classes2/.../util/MyUtil.smali` → `Make_CRC([B)`.

- Valor inicial `0xFFFF`, polinómio refletido `0xA001`, sem XOR final: é o **CRC-16/MODBUS**.
- Saída: string hex **little-endian** (byte baixo primeiro), junta ao fim da trama.
- **Bug** ✅: quando o CRC < `0x100`, `toHexString` devolve 2 caracteres e o código produz `"0"+c[1]+"0"+c[0]`. Por exemplo, CRC `0x00AB` dá `0b0a` em vez de `ab00`. Quando o CRC < `0x10`, devolve 1 carácter sem formatação. Uma app nova deve gerar sempre 2 bytes LE corretos. ⚠️ Não sei se o firmware aceita a forma errada.
- Existe também `util/crc/CrcheckUtil.smali` (CRC-16 por tabela e `hexStringToBytes`), mas só `hexStringToBytes` é usado nos caminhos BLE.

### 1.4 Cifra / autenticação ✅

- **Não há cifra.** Não encontrei AES, XOR nem chaves nos caminhos BLE, e não há bonding/pairing explícito.
- **"Verificação" do equipamento** (`main/device/DeviceVerificationActivity*.smali`):
  1. A app escreve `fc`.
  2. O mod mostra um código no ecrã ⚠️ (é o que a UI sugere) e **envia-o por notificação**: `fd 00 00 d1 d2 d3 d4 …`, com cada dígito num byte (`0x00`–`0x09`). A app guarda `hex[6..14]`.
  3. O utilizador escreve os 4 dígitos. A app compara **localmente** `"0"+dígito` com o que recebeu.
  4. Se o código estiver certo, escreve `F600000000000000` (aceitar). À 3.ª falha escreve `F6000000000000ff` (sair). Quando o tempo esgota, escreve `F6000000000000FE`.
  5. Se o mod enviar `f80000ff`, a app fecha o ecrã (cancelado no mod ⚠️).
- Conclusão: o código viaja em claro. **Isto não é segurança**, é só uma confirmação de que o utilizador tem o mod na mão.
- 🟢 **No mod real**, a verificação **não foi pedida**: o mod respondeu a `02000000` diretamente. ⚠️ Talvez só seja pedida na primeira associação, ou noutro firmware.

### 1.5 Comandos e respostas

#### Leitura (seguros para a v1) ✅

| Envio (hex) | Significado | Resposta esperada | Fonte |
|---|---|---|---|
| `02000000` | Pedir estado / modo atual (enviado ao abrir "Control") | `03 00 00 MM …` ou `07 00 00 MM …`. 🟢 No mod real: `03 00 00 02 …`, trama de estado completa com 20 bytes | `ControlDeviceActivity.initView` |
| `36000027` | Pedir o modo ativo (segundo a app) | `37 00 00 MM` segundo a app. ⚠️ **No mod real o byte 3 não é o modo** (§1.17) | `ControlDevice1Fragment` (`firstGet`, `showDeviceNotifyData`) |
| `02000011` | Pedir parâmetros do modo **Voltagem** | `03 00 00 11 …` | `ControlDevice3Fragment` |
| `02000012`…`02000017` | Pedir parâmetros dos modos de **potência** Normal, S, H, DL, MTL, App | `03 00 00 12`…`17 …` | `ControlDevice1Fragment.postOne` |
| `02000018`…`0200001A` | Pedir parâmetros dos modos de **temperatura** | `03 00 00 18`…`1A …` | `ControlDevice2Fragment` |
| `380000` | Pedido periódico ao ligar ⚠️ (talvez um *ping*) | `39 00 00 …` (verificado mas ignorado) | `MainActivity.HH`, `DeviceFragment` |

Códigos de modo `MM` ✅ (`ControlDeviceActivity.initModel` + `postOne`):

| MM | Separador | Submodo |
|---|---|---|
| `01` | Voltage | — |
| `02` | Power | Normal |
| `03` | Power | S (soft) ⚠️ significado do nome |
| `04` | Power | H (hard) ⚠️ |
| `05` | Power | DL |
| `06` | Power | MTL |
| `07` | Power | App (curva personalizada) |
| `08`, `09`, `0a` | Temperature | ❓ provavelmente Ni/Ti/SS (o código não nomeia) |

`07 00 00 MM` chega também **sem ser pedido** quando o modo muda ⚠️ (por exemplo, quando o utilizador muda o modo no próprio mod).

#### Trama de estado (resposta `03 00 00 SUB` / `07 00 00 0M`) ✅

Layout por índice de byte. Fonte: `ControlDevice1/2/3Fragment.smali` (`fillPower` e equivalentes). Os 3 separadores usam as mesmas posições a partir do byte 9.

| Bytes | Campo | Codificação | Notas |
|---|---|---|---|
| 0 | CMD | `03` resposta, `07` mudança | |
| 1–2 | `00 00` | | |
| 3 | SUB | 🟢 resposta a `02000000`: **código do modo** `01`–`0A` (visto `02`). ⚠️ resposta a `0200001X`: o código sugere `11`–`1A`, mas ainda não foi observado. `07`: `01`–`0A` | Corrigido: o PROTOCOLO.md original dava a entender que a resposta usava sempre `1X` |
| 4–5 | Valor principal | u16 **LE** | **Potência:** watts inteiros. 🟢 `32 00` = 50 W. **Voltagem:** valor/100 = V. **Temperatura:** 12 bits = `(byte5 & 0x0F)<<8 \| byte4`; nibble alto do byte 5 = `8` → **°F** (barra 200–600), outro valor → **°C** (barra com amplitude 215 ⚠️ provavelmente 100–315) |
| 6–8 | ❓ | — | a app não lê estes bytes na trama de estado. 🟢 No mod real: `00 00 00` |
| 9–10 | Resistência | u16 LE, /100 = Ω | `moneyFormat` divide por 100. 🟢 `E7 03` = 999 → **9,99 Ω** = "sem atomizador" (valor sentinela ⚠️) |
| 11–13 | Contador de puffs | u24 LE | mostrado como `PUFF 000000`. 🟢 `C2 32 01` = **78530** |
| 14 | Bateria 1 | nível **0–6** (barras) | `batterySet`. 🟢 `03` = meio cheia |
| 15 | Bateria 2 | nível 0–6, ou **`0xAA` = não há 2.ª bateria** | relevante para o **Dual**. 🟢 `06` = cheia. ⚠️ `0xAA` ainda não observado |
| 16…(n-3) | Dados de curva (modos de potência, 1.ª leitura) | 1 byte por ponto ⚠️ | `reSetLine`. 🟢 Na resposta a `02000000`: só `00 00` (bytes 16–17) |
| n-2…n-1 | CRC-16/MODBUS LE | — | 🟢 confirmado (`A5 E9`). A app original descarta sem verificar |

#### "Encontrar o mod" ✅ (`main/device/FindDeviceActivity.smali`)

| Envio | Significado |
|---|---|
| `30000000` | O mod **toca um som** (a UI mostra "Playing Sound") |
| `300000ff` | Cancelar o som |
| Notificação `330000ff` | O som parou no mod (a app volta a "Click To Play Sound") |

- O ecrã tem também um temporizador (15 s a 15 min, `showTime`). ⚠️ Parece ser para lembretes/anti-perda do lado da app; não encontrei esse valor a ser enviado ao mod.
- ⚠️ **Não sei se o Jackaroo Dual tem besouro/vibrador.** Se não tiver, o mod pode ignorar o comando.
- É um comando de **escrita**, mas não toca na potência nem no disparo. Fica para a fase "encontrar o mod", como pediste.

#### Escrita (NÃO implementar na v1)

| Envio | Significado | Fonte |
|---|---|---|
| `0400000M` + valor + zeros + CRC | Definir potência/valor do modo `M` (`01` voltagem, `02`–`07` potência, `08`–`0a` temperatura). 🟢 **Potência confirmada no mod real** (§1.9 C) | `sendPower`, `ControlDevice2/3Fragment` |
| ~~`0300001X`, `0700000X` (enviados pela app)~~ | ✅ **Corrigido (§1.11):** a app **não envia** estas tramas. Só as **compara** com as notificações recebidas (`fillPower`, `ControlDeviceActivity.showDeviceNotifyData`) | — |
| `120000`, `180000`, `1E0000`, `240000`, `2A0000` + pontos | ⚠️ gravar curvas (S/H/DL/MTL/App) | `ControlDevice1Fragment` (`postCurve`, `sendLine`) |
| `140000`, `1A0000`, `200000`, `260000`, `2c0000` | ⚠️ ler ou repor curvas por modo | `ControlDevice1Fragment` |
| `3600008A` | ❓ definida em `BLEInstructions`, nunca usada | |
| `F6…` | Aceitar / sair / timeout da verificação | §1.4 |
| **`0e00004f5441`** | **Entrar em modo OTA/bootloader** (`4f 54 41` = "OTA") | `UpdateDetailsActivity` |

**Disparo remoto:** ✅ não encontrei nenhum comando, botão ou texto ("fire", "puff on", etc.) que acione a resistência à distância. O "PUFF" que aparece é só o contador de puffs.

### 1.6 Anúncio BLE / identificação ✅

Fonte: `inject/.../DeviceIdUtil.java`, `main/device/f/UpdateDeviceFragment.smali`.

- A app procura `ff8888` no *scan record* em hex. ⚠️ É o tipo AD `0xFF` (Manufacturer Specific Data) com o *company ID* `0x8888` (bytes `88 88`). A procura é feita por texto, por isso podia coincidir por acaso noutra parte do anúncio.
- **ID do equipamento** = `"8888"` + os 28 caracteres hex seguintes = 16 bytes.
- **Número de série** = últimos 8 caracteres hex (4 bytes) desse ID.
- Só são considerados equipamentos que anunciam um **nome** (`getName()` não vazio).

### 1.7 Temas

✅ Não há pasta `temas/` e o código não tem nenhum mecanismo de temas. Por isso não posso indicar formato, cabeçalho, dimensões ou modelo de destino, nem dizer se os temas usam o mesmo canal do firmware. Para isso seria preciso:
- os ficheiros de tema (se os tiveres), e/ou
- o APK oficial **mais recente** que suportava o Jackaroo Dual (colocado em `apk/` para eu descompilar com JADX, sem o executar).

### 1.8 Firmware (só para documentar: não implementar) ✅

Fonte: `main/device/UpdateDetailsActivity.smali`, `util/dfu/DfuService.smali`, `no/nordicsemi/android/dfu/*`.

1. A app escreve `0e00004f5441` no canal NUS e o mod reinicia em bootloader ⚠️.
2. Usa `DfuServiceInitiator` (Nordic) com `setKeepBond`, `setForceDfu`, PRN ativo e `setZip(<ficheiro .zip>)`.
3. O `.zip` vinha do servidor (`FileUrl`) ou, no repack, de um ficheiro local (`ACTION_GET_CONTENT`, `*/*`, depois `OfflineFileUtil.copyToCache`).

**Os temas e o firmware usam o mesmo mecanismo?** ❓ Não há temas no código, por isso não dá para comparar. ⚠️ Se uma versão mais recente enviar temas por DFU ou por um modo OTA semelhante, o envio de um tema teria um **risco comparável a uma atualização de firmware** (equipamento inutilizado se o ficheiro for incompatível). Por isso não envio temas sem a tua confirmação explícita do risco e da compatibilidade.

### 1.9 Capturas reais (Jackaroo Dual, nRF Connect, 2026-12-22) 🟢

**A) Resposta a `02000000`** (20 bytes). No ecrã do mod: modo Watts, 50 W, 9,99 Ω (sem atomizador), PUFF 78530, bateria 1 meio cheia, bateria 2 cheia.

```
03 00 00 02 | 32 00 | 00 00 00 | E7 03 | C2 32 01 | 03 | 06 | 00 00 | A5 E9
cmd     modo  50 W    ?           9,99 Ω  78530      b1   b2   ?       CRC LE
```

| Campo | Bytes | Valor descodificado | Ecrã do mod |
|---|---|---|---|
| Modo | 3 = `02` | Potência — Normal | Watts ✔ |
| Potência | 4–5 = `32 00` | 50 W | 50 W ✔ |
| Resistência | 9–10 = `E7 03` | 9,99 Ω | 9,99 Ω ✔ |
| Puffs | 11–13 = `C2 32 01` | 78530 | 78530 ✔ |
| Bateria 1 | 14 = `03` | 3/6 | meio cheia ✔ |
| Bateria 2 | 15 = `06` | 6/6 | cheia ✔ |
| CRC | 18–19 = `A5 E9` | CRC-16/MODBUS de 0–17 = `0xE9A5` | válido ✔ |

Esta trama é agora um autoteste da página (`index.html`).

**B) Envio acidental em modo texto.** No nRF Connect foi enviado `02000000` como **texto ASCII** (`30 32 30 30 …`) em vez de bytes. O mod respondeu com 20 bytes:

```
31 00 00 00 FF 00 00 00 00 00 00 00 00 00 00 00 00 00 D0 E8
```

- 🟢 O CRC é válido (`0xE8D0`).
- ⚠️ O primeiro byte enviado, `0x30`, é o **opcode de "Encontrar o mod"** (`30000000` = tocar o som, §1.5). A resposta `31` segue o padrão *resposta = comando + 1* (`02→03`, `36→37`, `38→39`, `30→31`). Isto sugere que o mod interpretou a trama como um comando `0x30`, com bytes de parâmetro diferentes de `00 00 00`.
- ❓ Não se sabe se o mod chegou a tocar o som nem o que significa o `FF` no byte 4.
- **Cuidado no nRF Connect:** escolha sempre o formato **Byte Array** e não Text. Em texto, um comando de leitura passa a ser um opcode diferente.

**C) Mudança de potência (página `index.html` v1, 2026-12-22).** O utilizador confirmou que a mudança de watts **funciona no mod real**. Fica confirmado:

- 🟢 A trama `04 00 00 0M | PP | 00 ×13 | CRC LE` (20 bytes) é aceite pelo mod. `PP` = watts inteiros num só byte, CRC-16/MODBUS LE.
- 🟢 Escrever em `6e400002` com resposta (*Write*) funciona.
- 🟢 Depois do envio, o pedido de estado do modo ativo devolveu o novo valor nos bytes 4–5. Sem isto, a página teria bloqueado os envios.
- ❓ **Não está registado** qual foi o byte 3 dessa resposta (`02` ou `12`) nem se o mod enviou alguma notificação logo depois do `04`. O log "Copiar log" da página tem esta informação. Juntá-lo aqui quando estiver disponível.
- ⚠️ Só foi exercido o modo em que o mod estava. Os outros modos de potência (`03`–`07`) usam a mesma trama segundo o código, mas não foram testados.

**D) Encontrar o mod.** 🟢 Confirmado pelo utilizador com a página v1.0: `30000000` faz o mod tocar e `300000ff` para o som. ⚠️ Não há captura hex da resposta, por isso não está documentado se o mod responde `31 …` (como em B) nem se chega a enviar `330000ff` quando o som para sozinho.

**E) Página v1.0: mudança de watts direta.** 🟢 Confirmado pelo utilizador:

- Um só envio `04` muda a potência para **qualquer** valor de 5 a 188 W, mesmo com saltos maiores do que 10 W. Os passos intermédios das versões de desenvolvimento não são necessários.
- Depois de cada envio, `0200001X` (X = modo ativo) devolve uma trama de estado `03 …` desse modo, com o novo valor nos bytes 4–5. Se não fosse assim, a página teria bloqueado os envios por falta de resposta ou por valor diferente.
- ❓ Continua sem captura hex o byte 3 dessa resposta (`02` ou `12`). A página aceita os dois.

### 1.10 Resumo do que está confirmado no mod real 🟢

| Item | Estado |
|---|---|
| Serviço NUS `6e400001`, escrita `6e400002` (Write / Write Without Response), notificações `6e400003` | 🟢 confirmado |
| CRC-16/MODBUS em little-endian nas tramas recebidas (`03…`, `31…`) e na trama `04` enviada | 🟢 confirmado |
| `02000000` → trama de estado `03 00 00 MM` de 20 bytes (layout §1.5) | 🟢 confirmado, com captura |
| Duas baterias (bytes 14 e 15, níveis 0–6) | 🟢 confirmado, com captura |
| `36000027` → `37 00 00 02 0a 00…` com o mod em TC SS | 🔴 **o byte 3 NÃO é o modo ativo**: é `02` com o mod em TC SS. ⚠️ Hipótese: o byte 4 é o modo. Desde a dev-modos-6, a página não usa o `37` (§1.17) |
| `04 …` → `05 00 00 00×15 61 29` | 🟢 o mod indica que recebeu o comando `04`; igual nas 6 vezes (§1.17) |
| `04` muda o modo: WATTS, Volt, TC SS, TC Ni e TC Ti, com os bytes 4–8 iguais depois do envio | 🟢 confirmado no mod real (§1.17) |
| Ler `02000012`, `02000011`, `02000018`, `02000019` e `0200001a` não muda o modo ativo | 🟢 confirmado no mod real, com o mod em TC SS (§1.18) |
| `0200001X` → `03 …` do modo X com o valor atual | 🟢 funcionou; byte 3 ❓ |
| `04 00 00 0M PP 00×13 CRC`, 5–188 W, num só envio | 🟢 confirmado (modo em uso) |
| `04 00 00 02 …` / `04 00 00 01 …` mudam o modo ativo entre WATTS e Volt | 🟢 confirmado (§1.14) |
| `30000000` / `300000ff` (tocar / parar o som) | 🟢 confirmado |
| Verificação `fd` / `F6…` | 🟢 **não foi pedida** neste mod; código mantido por segurança |
| `330000ff` (o som parou) | ⚠️ não observado em hex |
| `0xAA` na bateria 2 (sem 2.ª bateria) | ⚠️ não observado |
| Modos `03`–`07` | não existem neste mod |
| Voltagem: mudar para Volt com `04 00 00 01` | 🟢 confirmado |
| TC: byte 6 = limite de watts | 🟢 confirmado no ecrã do mod (TC SS, menu de 4 cliques: 50 → 51 → 50 W) |
| TC: bytes 7–8 = TCR × 1 000 000 (u16 LE) | ⚠️ **hipótese**: o TCR não aparece no menu do mod e a app original nunca lê estes bytes |
| Temperatura (TC) por `04` | 🧪 página dev-modos-4 (§1.16), ainda não testado |
| Marcador `ff8888` no anúncio | ⚠️ não verificado |

### 1.11 Mudança de modo na app original ✅ (análise do smali, 2026-12-22)

Ficheiros: `main/device/f/ControlDevice1Fragment.smali` (potência), `ControlDevice2Fragment.smali` (temperatura), `ControlDevice3Fragment.smali` (voltagem), `main/device/ControlDeviceActivity.smali`.

**Não existe um comando próprio de "mudar de modo".** A `BLEInstructions` não tem nenhuma constante para isso. As strings `0300001X` e `0700000X` só aparecem em comparações com o que é **recebido**:
- `fillPower` testa `03000012`…`03000017` e `07000002`…`07000007` no início da notificação.
- `ControlDeviceActivity.showDeviceNotifyData` muda o separador da app quando chega `07 00 00 MM` ou `03 00 00 MM`.

**O que a app envia quando se toca num separador de modo** (`ControlDevice1Fragment.OnClick`, por exemplo no ramo de S):
1. `setS()`: só mexe na interface (cores e texto). Também define `curveFlag = "s"`.
2. `getLine("120000")`: escreve **3 bytes sem CRC**. É o comando de curva do modo: `120000` S, `180000` H, `1E0000` DL, `240000` MTL, `2A0000` App (BLE05–BLE09). No ramo Normal não há `getLine`.
3. `setModel()` agenda, para **1 s depois** (`postDelayed 0x3e8`), uma lambda que chama `seekSave()`.
4. `seekSave()` converte `curveFlag` em modo (`no`→0, `s`→1, `h`→2, `dl`→3, `mtl`→4, `app`→5) e escolhe o prefixo `04000002`…`04000007`. Depois chama `sendPower`, que envia **a mesma trama de potência**: `04 00 00 0M | PP | 00×13 | CRC-16/MODBUS LE` (20 bytes).
5. `PP` é o campo `power` da app, isto é, **o valor que estava no ecrã**, preenchido pelo `fillPower` com a última trama recebida (do modo anterior).

Os separadores de temperatura e de voltagem seguem o mesmo padrão: o Fragment 2 tem `04000008`/`09`/`0a` e o Fragment 3 tem `04000001`.

**Conclusões**
- ✅ A única trama que a app envia e que tem um modo diferente do atual é `04 00 00 0M PP … CRC`. **Leva sempre um valor de watts e CRC.**
- ⚠️ O código **não prova** que esta trama ativa o modo `M` no mod. Só mostra que é o que a app envia depois de mudar de separador. A trama pode ativar o modo, ou apenas gravar a potência do modo `M`.
- ⚠️ **Resposta esperada:** não está no código como resposta direta ao `04`. A app reage a `07 00 00 MM` (muda o separador) e a `03 00 00 1X`/`0X` (preenche os valores). Que o mod envie `07` depois de um `04` de outro modo é uma suposição.
- Por isso, **não é possível mudar de modo sem enviar watts** usando o que o código mostra. O "Registo de modos" (página, separador Avançado) recolhe as notificações `07 00 00 MM` reais, para confirmar os códigos e os nomes do ecrã antes de qualquer envio.

---

### 1.12 Registo de modos real (Jackaroo Dual, 2026-12-22) 🟢

O utilizador mudou o modo **nos botões do mod**, com a página só a escutar. O mod enviou uma notificação `07 00 00 MM` (20 bytes, CRC-16/MODBUS LE válido) em cada mudança:

| # | MM | Nome no ecrã | Bytes 4–5 | Byte 6 | Bytes 7–8 | Trama |
|---|---|---|---|---|---|---|
| 1 | `0b` | **BP(turbo)** | `32 00` = 50 | `00` | `00 00` | `07 00 00 0b 32 00 00 00 00 e7 03 c2 32 01 03 06 00 00 2d de` |
| 2 | `01` | **Volt** | `2c 01` = 300 → 3,00 V | `00` | `00 00` | `07 00 00 01 2c 01 00 00 00 e7 03 c2 32 01 03 06 00 00 bb 46` |
| 3 | `0a` | **TCSS** | `c2 81` → 450 °F | `32` = 50 | `4c 04` = 1100 | `07 00 00 0a c2 81 32 4c 04 e7 03 c2 32 01 03 06 00 00 73 ad` |
| 4 | `08` | **TCNI** | `c2 81` → 450 °F | `32` = 50 | `64 19` = 6500 | `07 00 00 08 c2 81 32 64 19 e7 03 c2 32 01 03 06 00 00 e0 63` |
| 5 | `09` | **TCTI** | `c2 81` → 450 °F | `32` = 50 | `a0 0f` = 4000 | `07 00 00 09 c2 81 32 a0 0f e7 03 c2 32 01 03 06 00 00 29 da` |
| 6 | `02` | **WATTS** | `32 00` = 50 W | `00` | `00 00` | `07 00 00 02 32 00 00 00 00 e7 03 c2 32 01 03 06 00 00 e4 d8` |

Os bytes 9–15 são iguais nas 6 tramas: 9,99 Ω (sem atomizador), 78530 puffs, bateria 1 = 3 e bateria 2 = 6.

**Confirmado 🟢**
- Uma mudança de modo feita no mod gera uma notificação `07 00 00 MM` com o estado completo **do novo modo**, no mesmo layout de §1.5.
- Os códigos dos modos neste mod são `02` WATTS, `01` Volt, `08` TCNI, `09` TCTI, `0a` TCSS e **`0b` BP(turbo)**.
  - `0b` não existe no código da app original.
- Voltagem: `u16/100` → 3,00 V ✔.
- Temperatura: 12 bits, com o nibble `8` = °F → 450 °F ✔.
- **Cada modo tem o seu próprio valor guardado** no mod: WATTS 50 W, Volt 3,00 V, TC 450 °F.

**Não observado neste registo**
- `03`–`07` (S, H, DL, MTL, App). ⚠️ O mod pode não ter estes modos, ou o utilizador pode não ter passado por eles.
  - Dos modos de potência, **só o `02` (WATTS) está confirmado**.

**Suposições ⚠️**
- **BP(turbo):** os bytes 4–5 = 50 podem ser os watts do WATTS repetidos, ou outra coisa.
- **Modos TC:** o byte 6 = 50 deve ser a potência máxima em TC, e os bytes 7–8 devem ser o TCR × 10⁻⁶ (SS 0,00110, Ni 0,00650, Ti 0,00400), por serem valores típicos de TCR. *Atualização (§1.16):* o byte 6 = limite de watts ficou 🟢 confirmado no ecrã do mod; os bytes 7–8 = TCR continuam ⚠️ hipótese.

---

### 1.13 Tramas `04` de Volt e TC na app original ✅ (smali, 2026-12-22)

Ficheiros: `ControlDevice2Fragment.smali` (TC) e `ControlDevice3Fragment.smali` (Volt), comparados com `ControlDevice1Fragment.sendPower` (WATTS).

**Leitura das notificações em TC** (`ControlDevice2Fragment.showDeviceNotifyData`, todos os `substring` com os índices resolvidos):
- Bytes lidos: 0–2, 3, 4 e 5 (temperatura e nibble °F/°C), **6 → `progress2`, mostrado com "W"**, 9–10, 11–13, 14 e 15.
- ✅ **Byte 6 = limite de watts em TC.** É posto na barra de potência e mostrado com a unidade "W".
- ✅ **Os bytes 7–8 nunca são lidos.** Não há "TCR" em nenhum ponto da app (smali e recursos). ⚠️ Por isso a leitura "TCR × 1 000 000" (Ni 6500, Ti 4000, SS 1100) **não é confirmada pelo código**. Só se apoia nos valores típicos de TCR desses metais.

**Envio em TC**, por duas vias:
1. **`seekSave` → `sendLine` → `postMetalType`**, ao mexer na temperatura ou ao mudar de metal:
   - monta `04 00 00 0M` + temperatura LE (com o nibble `8` para °F) + byte 6 (`progress2`) + **11 bytes a `00`**;
   - ⚠️ **põe os bytes 7–8 (o "TCR") a zero**;
   - mantém o byte 6.
2. **Eco da primeira trama** (`isFirst`): envia `04 00 00 0M` mais os bytes 4…17 **tal como foram recebidos**, mantendo os bytes 6 e 7–8, mas também a resistência, os puffs e as baterias.

**Volt** (`ControlDevice3Fragment`):
- `seekSave` monta `04 00 00 01` + volts×100 em LE + 13 bytes a `00`.
- Também há o mesmo eco da primeira trama.

**CRC**
- ⚠️ Em **TC e Volt**, `Make_CRC` é calculado, mas o resultado é **descartado**: `toString()` sem `move-result` em `postMetalType`, e `Make_CRC` sem `move-result` em `ControlDevice3Fragment.seekSave`. O que é escrito tem **18 bytes, sem CRC**. Parece um bug da app. ❓ Não se sabe se o mod aceita estas tramas sem CRC.
- ✅ O `sendPower` de WATTS acrescenta o CRC: 20 bytes, confirmado no mod.

**Tramas `04` com os valores que o mod tem** (registo §1.12). São só propostas e **não foram enviadas**:

| Modo | Proposta (20 B, CRC-16/MODBUS LE) | App original, `seekSave` (18 B, sem CRC) |
|---|---|---|
| WATTS `02` | `04 00 00 02 32 00 00 00 00 00 00 00 00 00 00 00 00 00 81 26` | com CRC, igual à proposta |
| Volt `01` | `04 00 00 01 2c 01 00 00 00 00 00 00 00 00 00 00 00 00 de b8` | `04 00 00 01 2c 01` + 12×`00` |
| TC Ni `08` | `04 00 00 08 c2 81 32 64 19 00 00 00 00 00 00 00 00 00 85 9d` | `04 00 00 08 c2 81 32 00 00` + 9×`00` (TCR a zero) |
| TC Ti `09` | `04 00 00 09 c2 81 32 a0 0f 00 00 00 00 00 00 00 00 00 4c 24` | `04 00 00 09 c2 81 32 00 00` + 9×`00` (TCR a zero) |
| TC SS `0a` | `04 00 00 0a c2 81 32 4c 04 00 00 00 00 00 00 00 00 00 16 53` | `04 00 00 0a c2 81 32 00 00` + 9×`00` (TCR a zero) |

A proposta mantém o valor principal, o byte 6 e os bytes 7–8 tal como o mod os reportou, e põe a zero os bytes 9–17 (resistência, puffs e baterias são dados de leitura).

**Bypass `0b`:** não existe na app original. A página só o mostra e nunca envia nada para este modo (nem `0200001b`, nem `04 … 0b`).

**Modos `03`–`07`:** não existem no Jackaroo Dual (indicação do utilizador). Ficam escondidos na página.

---

### 1.14 Mudança de modo pela página (só WATTS e Volt, em /dev/) 🟢 (2026-12-22)

- **Tramas permitidas:** `04 00 00 02 | W | 13×00 | CRC` (5–188 W) e `04 00 00 01 | V×100 LE | 12×00 | CRC` (0,50–8,00 V). Para 50 W e 3,00 V dão exatamente `… 81 26` e `… de b8`, que são as tramas pedidas pelo utilizador.
- **TC (`08`/`09`/`0a`) e Bypass (`0b`):** continuam bloqueados em `04`. Só são mostrados.
- **03–07:** deixaram de ser aceites em `04`.
- **Origem do valor:** cada trama usa o último estado que o mod enviou desse modo *nesta ligação*. Se não houver, o botão fica inativo.
- **Quando funciona:** só com o "Modo de testes" ligado e depois de confirmar.
- **Depois de enviar:** a página pede `02000000`.
  - Se o mod estiver no modo pedido, compara o valor e bloqueia se for diferente.
  - Se não estiver, avisa que **o modo não mudou** e lê o valor desse modo com `0200001M`. Bloqueia se o valor for diferente.
  - Se não houver resposta em 4 s, bloqueia.
- 🟢 **Confirmado no mod real pelo utilizador:** `04 00 00 0M …` com CRC **muda o modo ativo**, nos dois sentidos entre WATTS (`02`) e Volt (`01`). Não há um comando próprio de mudança de modo: o `04` grava o valor e ativa o modo.
  - Tramas usadas: `04 00 00 02 32 00×13 81 26` (50 W) e `04 00 00 01 2c 01 00×12 de b8` (3,00 V).
  - ⚠️ Continua por testar com TC (`08`/`09`/`0a`), que fica bloqueado. O Bypass (`0b`) nunca é enviado.
  - ❓ Sem captura hex da resposta `07`/`03` a seguir ao `04`. A página confirma a mudança com `02000000`.

---

### 1.15 Página dev-modos-3: Volt e leituras ao ligar (2026-12-22)

- **Ao ligar:** a página envia `02000000`, `36000027`, `02000012` (WATTS) e `02000011` (Volt), e depois outra vez `02000000`. *(Na dev-modos-6 juntam-se as leituras de TC, §1.17.)*
  - Se o modo ativo depois das leituras não for o mesmo de antes, **bloqueia**.
  - O resultado aparece em Avançado → "Leituras ao ligar", com o byte 3 de cada resposta (`1X` ou `0X`, que continua ❓).
- **Respostas a `0200001M`:** a página trata-as sempre como leitura de parâmetros e não muda o modo ativo no ecrã, mesmo que o byte 3 venha `0M`. Os pedidos com resposta esperada são feitos um de cada vez.
- **Volt (`01`):**
  - `−`/`+` de 0,1 V e barra de 0,50 a 8,00 V (centésimos de V, passo 0,1). Só envia ao largar a barra.
  - Depois de cada envio, lê com `02000011` e bloqueia se o valor for diferente.
  - Mostra os watts estimados (V² / Ω) quando há atomizador e avisa em destaque acima de 188 W. A estimativa não bloqueia.
- **Mudança de modo:** com o "Modo de testes" desligado, muda logo, sem confirmação. Continua a confirmar com `02000000`.
- **TC e Bypass:** só leitura, como antes.

---

### 1.16 Limite de watts em TC e mudança para TC (dev-modos-4) 🟢/🧪 (2026-12-22)

- 🟢 **Byte 6 = limite de watts em TC: confirmado no ecrã do mod.** Em TC SS, 4 cliques no disparo abrem o menu do limite de watts (visto 50 W → 51 W → 50 W).
- ⚠️ **Bytes 7–8 = TCR × 1 000 000 (u16 LE): continua HIPÓTESE.**
  - O TCR não aparece nesse menu do mod.
  - A app original nunca lê estes bytes (§1.13).
  - A hipótese só se apoia nos valores lidos (Ni 6500, Ti 4000, SS 1100), que coincidem com valores típicos de TCR destes metais.
  - *Correção:* numa versão anterior desta secção, os bytes 7–8 apareciam como confirmados. Não estão.
- **Trama TC usada pela página** (`08` Ni, `09` Ti, `0a` SS):
  - `04 00 00 0M`, seguido dos **bytes 4–8 copiados** do último estado que o mod enviou desse modo nesta ligação (temperatura, nibble °F/°C, limite de watts e os bytes 7–8, que são copiados sem alterações);
  - bytes 9–17 a `00`;
  - CRC-16/MODBUS LE no fim.
- **A lista de permitidos só a deixa passar se:**
  - os bytes 7–8 não forem 0 (o "TCR" da hipótese);
  - a temperatura estiver entre 200 e 600 °F ou entre 100 e 315 °C (nibble `8` = °F, `0` = °C; outro nibble → bloqueia);
  - o limite estiver entre 5 e 188 W;
  - os bytes 9–17 forem zero e o CRC for válido.
- **Só com o "Modo de testes" ligado.** Só muda de modo: não há botões para alterar a temperatura nem os watts, e **não há nenhum controlo para os bytes 7–8**.
- **Depois do envio:**
  - `02000000` (ou `0200001M`, se o modo não mudou) e comparação dos bytes 4–8 recebidos com os enviados;
  - se algum mudar, bloqueia e mostra os dois valores.
- **Bypass `0b`:** continua só em leitura e nunca é enviado.
- 🧪 **Ainda não testado no mod real:** se o `04` de TC muda o modo, como faz em WATTS e Volt.

---

### 1.17 Teste no mod real: todos os modos e o erro do `37` (dev-modos-6) 🟢 (2026-12-22)

**Teste do utilizador com a dev-modos-5:**
- 🟢 **WATTS (`02`), Volt (`01`), TC SS (`0a`), TC Ni (`08`) e TC Ti (`09`)** mudam pela página. Em todos, os bytes 4–8 lidos depois do envio são iguais aos enviados.
- 🟢 **`05 00 00 … 61 29`** chega depois de um `04`: o mod recebeu o comando. A página mostra "recebido (05)", mas a confirmação continua a ser a leitura do estado (`02000000` / `0200001M`). Trama completa na tabela abaixo.
- 🔴 **ERRO da página (dev-modos-5 e anteriores).** Com o mod em TC SS, `36000027` devolveu `37 00 00 02 0a 00…`. A página leu o byte 3 (`02`) como modo ativo e assumiu WATTS.
  - ⚠️ **Hipótese:** o byte 4 do `37` é o modo (`0a` = TC SS neste caso). A página só o regista no log.
  - Isto contradiz a app original, que lê o byte 3 (tabela da §1.5). Fica a valer o mod real.

**O que mudou na página (dev-modos-6):**
- **Modo ativo:** vem **só** da resposta `03` a um `02000000` que a página pediu, e das notificações `07`. O `37` nunca muda o modo, e um `03` sem pedido à espera também não.
- **Ao ligar:** os controlos de valor e os botões de modo ficam inativos até chegar a resposta `03` ao `02000000`.
- **Leituras ao ligar:** `02000000`, `36000027` (só registado), `02000012`, `02000011`, `02000018`, `02000019`, `0200001a` e outra vez `02000000`. Se o modo ativo mudar, bloqueia.
- **Bypass:** continua só em leitura. Não há controlos para os bytes 7–8 (TCR = hipótese, §1.16).

**Tramas completas do log real** (20 bytes cada; CRC-16/MODBUS LE verificado pelo utilizador e pela página). Estão nos autotestes ("REAL: …"):

| Trama | Hex |
|---|---|
| `37` (resposta a `36000027`) com o mod em TC SS | `37 00 00 02 0a 00 00 00 00 00 00 00 00 00 00 00 00 00 47 95` |
| `05` depois de um `04` (igual nas 6 vezes) | `05 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 61 29` |
| `03` a `02000000` em TC SS | `03 00 00 0a c2 81 32 4c 04 e7 03 c2 32 01 03 06 00 00 32 9c` |
| `03` a `02000000` em TC Ni | `03 00 00 08 c2 81 32 64 19 e7 03 c2 32 01 03 06 00 00 a1 52` |
| `03` a `02000000` em TC Ti | `03 00 00 09 c2 81 32 a0 0f e7 03 c2 32 01 03 06 00 00 68 eb` |

- **`05`:** tem os bytes 3–17 todos a zero. Não traz o modo nem o valor, por isso não serve para confirmar o que foi gravado.
- **`37`:** fora o byte 3 (`02`) e o byte 4 (`0a`), os bytes 5–17 são zero. Com uma só captura não dá para confirmar se o byte 4 é sempre o modo.
- **Respostas `03` em TC:**
  - o byte 3 é o código do modo (`0a`/`08`/`09`), igual ao das notificações `07` do registo (§1.12);
  - os bytes 4–8 são iguais aos das tramas `04` enviadas (§1.16): temperatura 450 °F, limite 50 W e bytes 7–8 = 1100 / 6500 / 4000;
  - os bytes 9–17 também são iguais aos do registo: 9,99 Ω (sem atomizador), 78 530 puffs e baterias 3/6 e 6/6.

---

### 1.18 dev-modos-6 no mod real e passagem a v1.1 🟢 (2026-12-22)

- 🟢 **A dev-modos-6 passou no mod real** (teste do utilizador). Com o mod em **TC SS**, as leituras ao ligar correram assim:
  - `02000000` → TC SS;
  - os **5 modos foram lidos**: `02000012` WATTS, `02000011` Volt, `02000018` TC Ni, `02000019` TC Ti e `0200001a` TC SS;
  - `02000000` no fim → continua **TC SS**. As leituras de parâmetros **não mudam o modo ativo**.
- Isto confirma também que a página já não se engana com o `37` (§1.17): com o mod em TC SS, mostrou TC SS.
- **v1.1 (estável):** é a dev-modos-6 sem as etiquetas de desenvolvimento, com estas diferenças:
  - os botões de TC também funcionam com o "Modo de testes" desligado, com as mesmas verificações dos bytes 4–8;
  - ao entrar em TC aparece um aviso curto: "Usa o modo do metal da tua coil. Kanthal não funciona em TC.";
  - service worker com rede primeiro para a página e `cache:"reload"` ao instalar.
- **Continua igual:** o Bypass só em leitura e nenhum controlo para os bytes 7–8.

### 1.19 Novo ecrã (dev-a-1) no mod real e passagem a v1.2 🟢 (2026-12-22)

- 🟢 **A dev-a-1 passou no mod real** (teste do utilizador: "tudo funciona"). É o visual da proposta A (mostrador) ligado ao envio real.
- **Só muda a interface.** O Core (protocolo, CRC, lista de comandos permitidos e limites) é copiado byte a byte da v1.1.1, e os 103 autotestes passam.
- **Envio:** o arco, o −/+ e as predefinições usam o mesmo caminho da v1.1.1: um só `04` ao largar, leitura de volta com `0200001M` e bloqueio se o valor vier diferente ou não houver resposta em 4 s.
- **Arrasto:** as notificações do mod não mexem na bolinha. Uma mudança de modo (`07` ou `03` de outro modo), o bloqueio, a ligação perdida ou o `pointercancel` cancelam o arrasto sem enviar.
- **v1.2 (estável):** é a dev-a-1 sem as etiquetas de desenvolvimento, com o número da versão em pequeno no Avançado.
- **Continua igual:** TC com o arco só de leitura, o Bypass só em leitura e nenhum controlo para os bytes 7–8.

---

## 2. O que fica por confirmar no mod real (tudo só de leitura)

Ver também a tabela §1.10.

1. ~~NUS presente~~ 🟢. Falta: presença do bloco `ff 88 88 …` no anúncio (aparece em nRF Connect → *Raw data* do scan).
2. ~~Enviar `02000000` e guardar a resposta~~ 🟢 (§1.9 A).
3. ~~Comparar com a tabela §1.5~~ 🟢. ~~Respostas a `36000027` e `02000012`~~ 🟢 funcionam. Falta só a captura hex da resposta a `02000012`, para saber o byte 3 (`02` ou `12`). Basta "Copiar log" na página.
4. ~~Ver se o mod pede verificação~~ 🟢 não pediu.
5. Com uma só bateria: confirmar `0xAA` no byte 15.
6. Com o som a tocar, esperar que pare sozinho e ver se chega `330000ff` no log.

## 3. Regras que a implementação vai seguir

- Só uso UUIDs e comandos que aparecem neste documento. Não invento nada.
- **Sem disparo remoto e sem firmware/OTA.** Se adaptar o vandy-control, removo ou desativo `0e00004f5441`, `UpdateDetailsActivity`, `UpdateFileActivity`, `DfuService` e o `exported="true"`.
- Lista de comandos permitidos na página:
  - **v1:** `02000000`, `02000011`–`0200001A`, `36000027`, os três `F6…` da verificação e `04 00 00 0M` (M = `02`–`07`, 5–188 W).
  - **v1.0 (versão publicada):** os mesmos, mais `30000000` e `300000ff` (encontrar o mod). Qualquer valor de 5 a 188 W vai num só envio.
  - Tudo o resto é bloqueado.
  - As versões de desenvolvimento estão em `versoes/` (`v1-watts-ok` = primeira página; `v2-passos` = com passos de 10 W). Não são a v1.0.
- Não envio temas sem a tua confirmação do risco e da compatibilidade.
- Não altero os ficheiros originais. O clone fica intacto numa pasta temporária.
