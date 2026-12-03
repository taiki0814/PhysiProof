# Android Googleログイン：実機の選択後エラー調査（2026-12-03）

## 報告と確認結果

実機でGoogleアカウントを選んだ後、「アプリで操作を完了できませんでした。もう一度お試しください。」と表示された。この文章はWebViewブリッジの汎用エラーであり、Google SDKの失敗、認証結果の拒否等を区別できなかった。

- 公開APIのWebクライアントIDと`GoogleAuthFlow.CLIENT_ID`は一致。
- Google CloudのAndroid OAuthクライアントは`com.physiproof.runner`、SHA-1は`01:3C:9F:AA:7B:67:38:34:98:15:10:AD:C1:DA:77:56:F5:D5:B6:61`。
- 配布済み`foope-0.3.4.apk`をapksigで検証し、実ファイルの証明書SHA-1が上記と一致。端末に実際にインストールされた別ファイルの証明書まで確認できたわけではない。
- Google Cloudは外部・テスト中、テストユーザー0名。基本identity scopesだけの場合はテストユーザー制限の例外があるため、これを原因だと断定して公開設定やスコープを変更していない。[Google公式の例外説明](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)
- `MutableContextWrapper`は現行AndroidX公式が推奨する使用法。推測で削除しない。[公式API](https://developer.android.com/reference/androidx/credentials/CredentialManager)

実端末のSDK例外・GMSバージョン・インストールAPK名は未取得。この報告の直接原因はまだ確定していない。

## 0.3.5（versionCode 9）の修正

認証結果の受け口が`TYPE_GOOGLE_ID_TOKEN_CREDENTIAL`だけだったため、Googleが定義するボタン用`TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL`も受け付ける。どちらも`CustomCredential`を要求し、Google公式SDKの`GoogleIdTokenCredential.createFrom`で読み取る。任意のBundleキーや生の文字列からトークンを取り出す変更は行わない。[Googleの型定義](https://developers.google.com/identity/android-credential-manager/android/reference/com/google/android/libraries/identity/googleid/GoogleIdTokenCredential)

新しいブリッジではエラーを固定コードへ変換する。例外本文、アカウント名、メール、認証トークン、スタックトレースを表示・ログ保存しない。Web側も固定コードだけを許可し、未知の値やprototype名等は従来の汎用エラーにする。取り消しは自動再試行せず、以前の要求から遅れて届いた応答も無視する。

| 表示 | 意味・確認先 |
| --- | --- |
| G01 | 認証情報なし。端末のGoogleアカウント・Play開発者サービス |
| G02 | Credential Providerが利用できない。Play開発者サービス等 |
| G03 | 端末環境がCredential Managerに未対応 |
| G04 | 認証処理が中断された |
| G05 | SDKが既知の開発者設定エラーを返した。配布署名・OAuth登録を再照合 |
| G06 | Googleの認証結果をSDKで読み取れない |
| G07 | その他のSDK失敗。端末情報と実機の追加調査が必要 |

Googleが返す詳細テキストにこれら以外の情報があっても、そのまま公開しない。G07は特定の原因を意味しない。

バックエンドのGoogle署名・issuer・audience・authorized party・nonce・一度限りのchallenge検証を維持する。ユーザーのメールによる自動アカウント統合や、Googleアカウントの追加権限・課金・公開範囲変更は行っていない。

## 検証と実機での確認

Webの合成ブリッジ44テスト、型検査、製品ビルドが成功。Androidでは標準型・ボタン用型の読み取り、無関係な型や壊れたBundleの拒否、固定エラーへの変換と古い要求の失敗無視を試験する。Googleアカウントによる実際の認証成功を合成データの試験で証明したとは扱わない。

0.3.5のAPKを旧版を削除せず上書きし、Googleログインを再試行する。失敗が続く場合はG01〜G07、機種、Androidバージョンを確認する。Googleのパスワード・IDトークンをチャットに送る必要はない。旧0.3.4では新しい固定コードを返せないため、Webだけの更新では診断表示は増えない。

最終CI：Android `47015308979`、Web/runtime `47015308978`、本番反映 `47015309234`が成功。Web全1325テスト・起動10テスト、実Worker/KV71・旧R2互換71・API112項目に成功。AndroidはJVM35件、API35は26件すべて成功、API26は15件成功・古いWebView等の11件スキップ。標準型とSiWG型の公式SDKパーサーによる読み取り・固定エラー変換の両方を実行済み。

配布ファイル：`output/android/foope-0.3.5.apk`。v2/v3署名を検証し既存証明書と一致。APK SHA-256は`da8c56c5228eff27950bd3e8723f6ee6fbbf9f025c00dbd3403af077fcc80635`。更新手順は同フォルダーの`インストール手順-0.3.5.txt`。
