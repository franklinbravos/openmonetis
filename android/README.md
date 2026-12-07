# OpenMonetis para Android

App Android **único** do OpenMonetis: abre a interface completa da sua instância (WebView) e, no mesmo app, captura as notificações dos apps de banco e envia como pré-lançamentos para a **Caixa de entrada** (`/inbox`). Substitui o par PWA + [OpenMonetis Companion](https://github.com/felipegcoutinho/openmonetis-companion), de onde vem o código de captura.

- **Login único:** você entra com e-mail/senha ou Google na própria interface. O app cria o token da inbox sozinho a partir da sessão (`POST /api/auth/device/provision`), sem colar token.
- **Google:** o Google bloqueia login dentro de WebView, então o app abre o fluxo numa Custom Tab (Chrome) e recebe a sessão de volta por deep link, protegido por PKCE (`/auth/native/google` → `/auth/google/callback` → `openmonetis://auth/google` → `/auth/native/exchange`).
- **Captura:** `NotificationListenerService` lê as notificações dos apps que você marcar em **Apps monitorados** e que batam com as palavras-gatilho. Valor e estabelecimento são extraídos por regex.
- **Offline e reenvio:** as capturas ficam numa fila local (Room) e o WorkManager envia em lotes de até 50 para `POST /api/inbox/batch` quando houver rede, tentando de novo com espera crescente (backoff exponencial). Se o token for revogado, os itens continuam na fila e um token novo é criado na próxima vez que você abrir o app logado.
- **Anexos e câmera:** os campos de arquivo da interface abrem o seletor do Android, com a câmera como opção para fotos.
- **Downloads:** exportações (PDF, CSV, inclusive arquivos gerados no navegador) vão para a pasta Downloads.

## Requisitos

- Android 12 ou superior.
- Instância do OpenMonetis acessível pelo celular (HTTPS público). `http://` só é aceito para `localhost`, `10.0.2.2` e rede local, durante o desenvolvimento.
- Para o login com Google: `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` configurados no servidor (o mesmo cliente Web do login no navegador; não é preciso cadastrar nada novo no Google Cloud) e `APP_SECRET` definido.

## Compilar

Precisa de JDK 17 e do Android SDK (plataforma 35). Com o Android Studio instalado, basta abrir a pasta `android/`.

Pela linha de comando:

```bash
cd android
echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties   # caminho do seu SDK
export JAVA_HOME=/opt/homebrew/opt/openjdk@17                  # ou o JDK 17 da sua máquina
./gradlew assembleDebug
```

O APK sai em `android/app/build/outputs/apk/debug/app-debug.apk`.

Para já deixar a URL do seu servidor preenchida no primeiro acesso:

```bash
./gradlew assembleDebug -Popenmonetis.serverUrl=https://financas.seudominio.com
```

A versão do app (`versionName`/`versionCode`) é lida do `package.json` da raiz, a mesma do OpenMonetis web.

### APK de release (assinado)

```bash
./gradlew assembleRelease \
  -Pandroid.injected.signing.store.file=/caminho/keystore.jks \
  -Pandroid.injected.signing.store.password=*** \
  -Pandroid.injected.signing.key.alias=openmonetis \
  -Pandroid.injected.signing.key.password=***
```

Guarde o keystore: atualizações só instalam por cima quando assinadas com a mesma chave.

## Instalar

1. Copie o APK para o celular (ou `adb install -r app/build/outputs/apk/debug/app-debug.apk`).
2. Abra o arquivo e permita "instalar apps desconhecidos" para o app que abriu o APK, se o Android pedir.
3. Abra o **OpenMonetis**, informe a URL do servidor e entre na sua conta.
4. Aceite o convite para **capturar notificações**: libere o acesso a notificações do Android e marque seus bancos em **Apps monitorados**.
5. As compras e os Pix notificados aparecem em **Pré-lançamentos** para revisar.

O app tem o pacote `br.com.openmonetis.app` e pode ficar instalado junto do antigo Companion (`br.com.openmonetis.companion`). Depois de conferir que a captura funciona, desinstale o Companion para não enviar as notificações duas vezes.

A tela de captura também abre pelo atalho do ícone (toque longo → **Captura**), por `openmonetis://capture` e pelo botão **Abrir captura de notificações** em Ajustes → Companion, dentro do app.

## Atualizar

Instale o APK novo por cima do antigo (mesma assinatura). Mudanças na interface web chegam sem atualizar o app, porque a tela é carregada do servidor; só mudanças na captura ou no shell nativo pedem APK novo.

## Limitações conhecidas

- **Android 15 e conteúdo sensível:** o sistema esconde de apps de terceiros o texto de notificações que ele julga conter códigos (por exemplo "cartão final 1234"). Essas notificações chegam como "Sensitive notification content hidden" e não são capturadas. O mesmo vale para o antigo Companion.
- Os links do seu domínio (App Links `https://`) ainda abrem no navegador, não no app: exigiria publicar `/.well-known/assetlinks.json` com a impressão digital da sua chave.
- Distribuição pela Play Store não está pronta: o acesso a notificações e a permissão `QUERY_ALL_PACKAGES` passam por revisão do Google.

## Estrutura

```text
android/app/src/main/java/br/com/openmonetis/companion/
├── ui/MainActivity.kt          # host do WebView, deep links, seletor de arquivos
├── web/                        # WebView, ponte JS, login Google nativo, provisionamento do token
├── service/                    # NotificationListenerService, SyncWorker, BootReceiver
├── domain/parser/              # extração de valor e estabelecimento
├── data/                       # Room (fila offline) e Retrofit (API da inbox)
└── ui/screens/                 # telas nativas de captura (status, apps, gatilhos, logs)
```

O pacote Kotlin continua `br.com.openmonetis.companion` (herdado do Companion). O identificador do app instalado é `br.com.openmonetis.app`.

Ícones: `pnpm run icons:generate` na raiz gera os ícones do app junto dos ícones web (`ICONS_ONLY=android` gera só os do Android).
