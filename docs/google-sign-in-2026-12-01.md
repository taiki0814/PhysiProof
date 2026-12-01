# foope Googleログイン更新（2026-12-01）

Android0.3.3（versionCode7）では、GoogleボタンからAndroid Credential Managerのアカウント選択を開く。foope用のメールコードや8桁コードの転記は不要。Google側の通常の本人確認は省略しない。WebのGoogleログインとID・パスワードは継続する。

## アカウントと設定

- 新規Googleユーザーは表示名・年齢を確認して作成。既存IDアカウントとの連携は本人がID・パスワードでログインし、プロフィール設定で明示的に行う。同じメールアドレスだけでは結合しない。
- Googleプロジェクトは既存の `foope-auth-20261119`。AndroidのパッケージIDは互換性維持のため `com.physiproof.runner`。配布用証明書SHA1は `01:3C:9F:AA:7B:67:38:34:98:15:10:AD:C1:DA:77:56:F5:D5:B6:61`。
- Android OAuth公開IDは `610074930398-khbj2tscv70akpbbm4k0g47sib1t206c.apps.googleusercontent.com`。バックエンドの `GOOGLE_ANDROID_CLIENT_ID` に設定済み。秘密鍵やクライアントシークレットをアプリに埋め込まない。
- Googleの署名・発行元・Web/serverクライアント宛先・期限・nonceをサーバー検証。追加で許すauthorized presenter（azp）は設定したAndroidクライアントのみ。チャレンジは一度限り。既存ユーザー・データを使うセッションを発行する。
- ネイティブの認証情報はメモリとHTTPS本文で渡し、URLやログ・ローカルストレージに保存しない。FoopeAppブリッジは固定origin・メインフレームだけに公開。キャンセル・画面遷移・破棄後の古い応答は無視する。
- 明示ログアウトではCredential Managerの状態も解除する。端末のGoogleアカウント自体は削除しない。

旧APKはブラウザー経由の承認を継続する。先にアプリの8桁コードを表示し、本人がブラウザーへ進む。このコードはメールには送信されない。受け渡しは5分・一度限りで、開始端末のproofも検証する。

## 配布と更新

配布用APKは `output/android/foope-0.3.3.apk`、手順は同ディレクトリの `インストール手順-0.3.3.txt`。前回と同じ秘密鍵で再署名し、v2/v3署名を検証済み。APK SHA256は `ca828b64562beeeaeb2db774046075ab45e4858fc71f0fa0c43f8335d2bdbb66`。秘密鍵・署名設定・APKはGitへ追加していない。

新機能にはAPKの上書き更新が必要。既存アプリを削除しない。Google Play開発者サービス、対応WebView、ネットワーク接続が必要。CIのdebug署名は配布署名と異なるので、Googleログインの実機確認には再署名した配布APKを使う。

課金・カード登録・Google Play登録・iPhone開発は行っていない。

## 検証結果と残る確認

| 確認 | 結果 |
| --- | --- |
| 本番Webで実Googleログイン | 既存の連携済みアカウントでダッシュボードまで到達。更新後もセッションを維持 |
| Web/API CI | [46558873237](https://github.com/taiki0814/PhysiProof/actions/runs/46558873237)：1138テスト、起動10、型・ビルド、実Worker/KV68、R2互換68、実API91が成功 |
| Android CI | [46557939873](https://github.com/taiki0814/PhysiProof/actions/runs/46557939873)：Android8/15エミュレーター、JVM27、実WebViewのorigin・キャンセル・遷移境界等に成功 |
| UI | 実コンポーネントと合成ブリッジによる開始・中止・再試行・古い応答/重複無視。320/390pxのボタン表示を確認 |
| 本番反映 | [46558873314](https://github.com/taiki0814/PhysiProof/actions/runs/46558873314)成功。現在の本番バンドルにnative Google操作を確認 |
| 実AndroidでのGoogle認証全経路 | **未確認**。エミュレーターのGoogle providerは合成データであり、実Googleアカウントの認証成功を意味しない |

実機では上書き更新後、Googleボタン→アカウント選択→同じfoopeユーザーでログイン完了を確認する。キャンセル後の再試行、ログアウト後の別アカウント選択、IDアカウントのプロフィールからの明示連携も確認する。認証エラーを診断する場合もtokenやパスワードを共有しない。

## 根拠

- [Credential ManagerのGoogleログイン実装](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation)
- [CredentialManager Java API](https://developer.android.com/reference/androidx/credentials/CredentialManager)
- [Google OpenID Connectのaud・azp・nonce](https://developers.google.com/identity/openid-connect/openid-connect)

実装コミット：Android `0e435e8`、Web/API `969e01a`。
