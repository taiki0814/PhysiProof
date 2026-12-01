# foope Android試作アプリ

実測歩数を取得するAndroid用ホスト。既存の`app/`内のKotlin試作とは分離した`runner`モジュールをビルドする。既存試作は削除していない。iOS版は含まない。

## ビルド・試す

- JDK17、Android SDK35、Gradle8.11.1、AGP8.9.2。Android8(API26)以上、WebView107以降、歩数カウンター搭載の実機が必要。古いWebViewでは更新案内を表示する。OSの対応だけではWeb画面の動作を保証しない。
- GitHub Actionsの **Build Android Runner** が単体テスト、APKビルド、署名検証、Android 8/15エミュレーターでの起動テストを実行する。古いエンジンでは更新案内を検証し、未対応ブリッジ試験は明示的にスキップする。成功したAPI35のArtifactsから **Foope-Android-debug** をダウンロード。保持30日。Google Play登録・課金・決済情報の登録は行わない。
- Android Studioではこの`android`フォルダーを開き、`runner`を選択。SDKの導入・ライセンス同意は開発者自身で行う。Gradle導入済みなら次のコマンド。

```powershell
gradle -p packages/mobile-native/android :runner:testDebugUnitTest :runner:assembleDebug
```

出力は`runner/build/outputs/apk/debug/runner-debug.apk`。debug署名は試験用でありストア公開用ではない。CIごとにdebug署名鍵が異なる場合、別ビルドを上書きできないことがある。既存アプリを削除すると端末内データが失われるので、安易に削除せずデータを確認する。

起動すると本番foopeのログイン画面を表示する。認証情報は画面へ入力し、チャットに送らない。ランニング開始時に正確な位置情報・身体活動の許可を端末で選択。通知許可も推奨。位置統計への同意はアプリ権限とは別で、初期OFFのまま歩数計測できる。

### インストールと更新

1. 配布された `foope-0.3.3.apk`（versionCode 7）をAndroid端末へ転送し、ファイルアプリ等から開く。必要な場合は、そのファイルアプリだけ「不明なアプリのインストール」を端末で許可する。インストール後はこの許可を戻せる。端末の警告確認は本人が行う。
2. foopeを開き、従来のID・パスワード、または下のGoogleログインを選択する。既存アカウント・DBはWebと共通。Chromeとはログイン状態が別。
3. 対応したWeb画面のGoogleボタンから、Android Credential Managerの標準アカウント選択を開く。Googleの認証画面をWebView内で開かず、8桁コードの手入力も不要。新規ユーザーの表示名・年齢入力はWeb版と同じ。古いAPK・Web画面用には、Chrome等で8桁コードを承認してアプリへ戻る従来の経路も残す。
4. 更新時は同じ署名鍵・同じパッケージIDで `versionCode` を増やしたAPKを上書きする。表示名はfoope、互換性維持のためパッケージIDは `com.physiproof.runner` を継続する。

CIのdebug APKはビルドごとに署名が変わる場合がある。継続して使う配布用APKは、次のコマンドで手元の一定の署名鍵へ署名し直す。JDK 17以上があればAndroid SDKの追加導入なしで実行でき、Google公式の固定バージョン・ハッシュの署名ライブラリだけ取得する。

```powershell
npm run android:package -- C:/path/to/foope-android-debug.apk
```

出力はプロジェクト内 `output/android/foope-0.3.3.apk` とSHA-256ファイル（スクリプトはrunnerのversionNameを使用）。更新用の秘密鍵と設定は `.android-local/foope-pilot.keystore` / `.android-local/signing.json` に作成する。Gitへは含めない。両ファイルを安全な場所へバックアップし、他人に公開しない。紛失時は同じアプリとして上書き更新できないため、スクリプトは片方だけ欠けた鍵を勝手に作り直さない。試作版はdebugビルドであり、ストア公開前にリリース設定と配布方針を別途整える。

### ネイティブGoogleログイン（0.3.3以降）

`runner`は安定版 `androidx.credentials:credentials:1.6.0`、`credentials-play-services-auth:1.6.0`、`com.google.android.libraries.identity.googleid:googleid:1.2.1` を固定して使用する。Credentials両AARの公開メタデータはminCompileSdk 35 / min AGP 8.6.0であり、既存のcompileSdk 35 / AGP 8.9.2 / minSdk 26 / targetSdk 35を維持する。実装は[公式Googleボタンフロー](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation)の `GetSignInWithGoogleOption` とJavaの `getCredentialAsync` を使用。安定版の根拠は[AndroidXリリース一覧](https://developer.android.com/jetpack/androidx/releases/credentials)・[Google IDリリース一覧](https://developers.google.com/identity/android-credential-manager/releases)。この変更では有料サービス・Google Play登録・決済情報の登録を行わない。

信頼済みorigin `https://physiproof-frontend.pages.dev` のmain frameだけが `FoopeApp.postMessage(JSON.stringify(...))` を使用できる。すべての要求に `id` と `command` が必要。IDは1〜128文字のASCII英数字または `_.:-`（UUID可）。要求全体は最大8192文字。応答は同じIDの `{id,data:{...}}` または `{id,error:"利用者向けの固定メッセージ"}`。不正なID・解析不能な要求では空のIDで汎用エラーを返す。iframe・外部originには応答しない。

| command | 追加の入力 | 成功時のdata |
| --- | --- | --- |
| `capabilities` | なし | `{google_sign_in:true}` |
| `google_signin` | `client_id`, `nonce` | `{credential:"Google ID token"}` |
| `cancel_google_signin` | `request_id`: 元のgoogle_signinメッセージのID | `{cancelled:true}`。一致する保留中要求がなければfalse |
| `google_signout` | なし | `{cleared:true}` |
| `signin`（従来） | `request_id`: サーバー発行の引き継ぎUUID | `{opened:true}` |
| `website`（従来） | なし | `{opened:true}` |

`client_id` は公開Web client ID `610074930398-pni2jpj7els7qnf5c7n560cmre9o25tp.apps.googleusercontent.com` と完全一致する必要がある。`nonce` はサーバーチャレンジで発行した64文字の小文字16進文字列をそのまま渡す。ネイティブで生成・ハッシュ・置換しない。`CustomCredential` のGoogle型を確認して `GoogleIdTokenCredential.createFrom` で取り出し、空または8000文字を超えるID tokenは返さない。応答はフロントの12000文字上限内に収まる。JWTの真正性・audience・nonce・期限とチャレンジの一度限りの消費はサーバー側で検証する。

同時に保持するGoogle操作は1件。有効な新規sign-inは以前の選択をキャンセルし、元のIDへ中止エラーを返す。明示キャンセルも一致する元IDだけを対象とし、GoogleのキャンセルUIを閉じた場合も固定の中止メッセージを返す。sign-outは選択を中止し、`clearCredentialStateAsync` の成功を待つ。clear実行中の新しいGoogle操作は汎用エラー。`cancel_google_signin` ではclearを中止しない。sign-outは端末のGoogleアカウント削除・OAuth権限撤回・Web/サーバーセッション失効を行わない。

ページの読み込み開始（同一URLの再読み込みを含む）・履歴URL変更（SPA遷移を含む）・接続エラー・Activity破棄では保留中操作を中止する。別世代・完了済み・キャンセル済みの遅延コールバックを無視し、応答直前にも現在のURL・originを確認する。nonce、要求、ID token、SDKの詳細エラーはログ・URL・Intent・ファイルに保存しない。

フロントのボタン・ブリッジヘルパー、サーバー設定と検証、Google CloudのAndroid OAuthクライアント作成は親タスクの担当。Androidクライアントには `com.physiproof.runner` と実際に配布する署名証明書のSHA-1を同じGoogleプロジェクトで登録する必要がある。CIの一時debug署名と配布用署名を取り違えない。ネイティブ変更では秘密鍵・署名設定を操作しない。OAuth登録後、親タスクで最終CI結果と既存鍵による再署名を確認する。

### アイコンと今後の変更

- 仮のアダプティブアイコンは `runner/src/main/res/drawable/ic_launcher_foreground.xml`、背景色は `res/values/styles.xml`。PNG等への差し替えも可能。アイコン差し替え後はAPKを再ビルドして更新する。
- Web画面・ゲーム処理・管理機能は現在の本番サイトを読み込むため、通常のWeb/サーバーデプロイで更新できる。APIは古いAPKとの互換性も確認する。
- GPS、歩数、権限、ネイティブ連携やアプリ自体のアイコン・名称の変更は新しいAPKが必要。オフライン利用、iOS版、Google Play公開はこの試作に含めない。

## 構成と安全策

- 信頼するWebViewトップレベルoriginは`https://physiproof-frontend.pages.dev`のみ。AndroidX WebKitのorigin制限付きメッセージ通信、main-frameチェックを使用。汎用`addJavascriptInterface`は使わない。
- ファイル/コンテンツURL読込・HTTP混在を許可せず、TLSエラーは中止。他サイトへ認証トークンを渡さない。ファイル選択は利用者の明示操作。
- 開始時のみ既存ログインのopaque tokenを渡し、セッションID/token/GPSはサービスのメモリーで保持。ログ出力・オフラインキュー・別サービスへの転送なし。
- `TYPE_STEP_COUNTER`を走行開始後から差分計測。location型foreground service、計測中通知、通知の「中止」を提供。GPSと歩数を通常は約20秒、コースまたは宝箱を選択した走行では約4秒ごとに本人の走行APIへ送信し、通信失敗時は停止・放棄し、後送しない。計測中の定期heartbeatは端末サービスが担当し、Webと二重送信しない。
- 従来のアプリ用ログイン（fallback）では、32バイトのランダムな確認情報を開始したWebViewのメモリーだけに保持し、サーバーにはSHA-256を保存する。ブラウザーには公開リクエストIDだけを渡し、ログイン済みの本人が8桁コードを入力して明示的に承認。5分で失効し、1回だけ引き換えられる。承認したセッションの失効・パスワード変更時も引き換えできない。戻りURL `foope://auth/return` に認証情報は含まず、URLを開いただけではログインしない。
- 読み込み進捗、通信エラー時の再試行、システムバー・キーボード用余白を用意。信頼済み画面以外のHTTPSリンクは本人のタップで外部ブラウザーへ開き、アプリのネイティブ権限を与えない。
- ネット接続がない起動・停止サービス・プロセス終了を、保存済み経路だけで実測走行として復活させない。
- 実測走行の各送信には、その時点でインターネット接続が検証済みのデフォルトネットワークを使う。Wi-Fiとモバイル回線を切り替えても、検証済みのデフォルト回線が引き続き利用できれば計測を続ける。検証済みの回線が途切れたことを検出したら計測を中止し、再接続後もその走行の計測や送信を再開しない。
- バックグラウンド動作はOS/メーカーの制限に依存する。メモリー/プロセスを失った場合の歩数復元は行わない。
- 画面消灯中の短いオンライン送信間隔を維持するため、計測通知のある走行中だけ60秒期限のpartial wake lockを更新する。終了・中止・失敗・サービス破棄時に解放。省電力制御の無効化は要求しない。GPSとCPU利用で電池を消費するため、実機で消費量も確認する。[Androidの実装指針](https://developer.android.com/develop/background-work/background-tasks/awake/wakelock/best-practices)を参照。

## 自動テスト

- `:runner:testDebugUnitTest` は、検証済みの回線間での切り替えと、切断・検証解除後の再接続を区別する。切断後の送信再開を防ぎ、終了応答が最初の結果で一度だけ確定することをシミュレーションで確認する。
- `:runner:connectedDebugAndroidTest` の `AppLaunchTest` は本番の未ログイン画面を表示する。`BridgeLifecycleTest` は起動後のWebViewリクエストをインメモリのHTMLで応答し、実際のブリッジのフレーム制限、歩数センサーのない端末での応答、ブラウザーへのIntentと復帰、権限結果を待つ開始処理の中止を確認する。
- 権限テストはJavaのパッケージ内メソッド `armRunPermission` に結果記録用コールバックを渡して保留状態をシミュレーションする。権限の許可・走行サービス起動・計測データ送信は伴わない。ブラウザーへのHTTPS Intentはテスト内で捕捉する。
- `GoogleAuthFlowTest` は完全一致client ID、nonceの型・文字・長さ、相関IDの上限、8000文字のtoken上限、キャンセルID照合、キャンセル中の同期コールバック、古い世代の応答、破棄、sign-outと選択の競合をJVM上の偽providerで確認する。
- `BridgeLifecycleTest` のGoogleケースは、パッケージ内の `setGoogleCredentialProvider` で偽providerを注入し、実際のFoopeAppでcapability、入力エラー、応答形式、一致する要求だけの中止、sign-out、同一originの新規文書・SPA遷移・破棄、iframe拒否を確認する。`GoogleCredentialProviderTest` は合成JWTだけでGoogle型抽出と異なる型・欠損Bundleの拒否を確認する。どちらも実Googleアカウント・Google UI・外部認証通信を使わない。実行は既存の `:runner:connectedDebugAndroidTest` に含まれる。
- ローカルAndroid SDKがない環境では、JDK17/JUnitで純Javaの全単体テストを確認できる。Androidの依存解決・APKのコンパイルとエミュレーター試験はGitHub Actionsで別途確認する。

## 必須の実機確認（自動テスト/ビルドだけでは確認できない）

1. 権限未許可/拒否/概算位置のみ/身体活動拒否時に、勝手に実測開始されない。
2. 同意OFFで100〜200歩を手数え比較。開始前の端末累計が混入せず、計測終了後の本日/累計に反映。
3. 静止して振る場合、移動確認歩数が増えない。GPSの悪い屋内では精度不足表示となり、不正と断定しない。
4. 屋外歩行/走行、低速、急カーブ、停止再開を比較。既存の距離/領域/チーム帰属/終了処理を確認。
5. 画面消灯・他アプリへ移動して2〜5分後、通知と計測が続き、復帰時にサービス内経路と実測が更新される。終了ボタン連打で失敗扱いにならない。
6. 機内モード/圏外で停止し、復帰しても途切れた間の歩数が後送されない。通知の中止、ログアウト、強制終了から古い計測が復活しない。
7. 位置統計の同意ONは、利用者自身の明示操作で行う。次の走行からのみ粗い公共エリアを記録。撤回で削除。現在地を公開する機能ではない。
8. API26/29/33/35の実端末で通知、権限、キーボード、ファイルアップロード、画面端の余白を確認。エミュレーターに実センサーがなくても距離換算で代用しない。

ステップ実機試験はリリース時点で未実施。ビルド成功と実端末での測定精度を混同しない。

Googleの実機認証も未検証。OAuth登録と最終APK再署名後に、Android 8/14/15でアカウント選択・複数アカウント・キャンセル・アカウント未登録/再認証・Google Play services未対応・通信失敗・nonce不一致/期限切れのサーバー拒否・ページ移動/破棄直後の応答抑止・ログアウト後の再選択を確認する。ログアウト後も端末のGoogleアカウントが残ること、従来のブラウザー引き継ぎ・走行・Health Connectが維持されることも確認する。

詳細・保存期限・不正抑止の限界は[機能仕様](../../../docs/measured-steps-and-place-trends.md)。

## 外部連携（0.2.0以降）

Android14以降ではホームの「走行距離・外部連携」からHealth Connectのランニング距離を読み取れる。本人が同意・権限許可・同期を操作する。READ_EXERCISE/READ_DISTANCEのみ、Health Connectへの書き込み・経路/心拍/歩数の読み取り・バックグラウンド同期なし。Android8〜13の既存走行はそのまま使えるが外部取り込みは未対応。

外部記録は本人だけの直近30日の参考距離。アプリ計測・チーム・対戦・領域・周回・称号とは別。解除時にサーバー保存分を削除でき、OS権限は端末設定で撤回する。時計側の提供元アプリが運動と同じ提供元の距離を共有している必要がある。実機での読み取り検証は別途必要。[仕様・実機チェック](../../../docs/external-running-display.md)。

参考：[Androidの歩数センサー](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion)、[安全なWebView通信](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges)。
