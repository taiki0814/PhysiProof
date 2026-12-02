# Foope — ランニング陣取りゲーム

Hono (Backend), Vite/React (Frontend), Zod (Shared), and D1 Database を組み合わせた、運動強度証明（Proof of Exercise）プラットフォームです。

## 📄 各種資料・プロモーション素材
本プロジェクトの紹介、説明用資料として以下のファイルを同梱しています：
- **[1枚説明ビラ (A4チラシ風 HTML)](./flyer.html)**: 画面イメージや特徴を1枚にまとめた印刷用パンフレット。
- **[機能説明スライド (Marp形式)](./presentation.md)**: プレゼンテーションや講義、レビュー等で使えるスライド原稿。
- **[MIT ライセンス](./LICENSE)**: 本プロジェクトのライセンス定義。

---

## Googleアカウントでログイン

ログイン画面にはID・パスワードに加えてGoogleログインを追加できます。既存ユーザーはID・パスワードでログインし、プロフィール設定からGoogleを連携すると同じアカウントを利用できます。初めて利用する場合は、Google認証後に表示名と年齢を入力します。

有効化にはGoogle Auth PlatformでWebアプリケーション用のOAuthクライアントを作成し、承認済みJavaScript生成元に `https://physiproof-frontend.pages.dev` を設定します。ローカルで確認する場合は `http://localhost:5173` と `http://127.0.0.1:5173` も登録します。認証には基本プロフィール・メール・OpenIDの範囲を利用します。

Workerの `GOOGLE_CLIENT_ID` に発行済みの `〜.apps.googleusercontent.com` を設定するとボタンを表示します。本番は `packages/backend/wrangler.toml` の `[vars]`、ローカルは同じディレクトリの `.dev.vars` に設定できます。クライアントIDは公開識別子です。この方式でクライアントシークレットを設定する必要はありません。設定前は従来のログイン方法を利用できます。

認証情報はサーバーでGoogleの署名・発行元・宛先・期限・一度限りのnonceを検証し、Googleの識別子を明示的に連携したfoopeユーザーに紐付けます。Google認証情報をローカルストレージへ保存せず、検証後は既存と同じfoopeのセッションを発行します。

Android0.3.3以降ではCredential ManagerのGoogleアカウント選択でログイン・連携します。8桁コードの転記やfoopeからのメール受信は不要です。Google自体の本人確認が求められる場合は画面の案内に従います。ログアウト時にはCredential Managerの状態も解除し、端末のGoogleアカウントは削除しません。

Android用OAuthクライアントは既存Webクライアントと同じGoogleプロジェクトに作成し、アプリのパッケージ名・配布署名証明書SHA1に紐付けます。公開IDを `GOOGLE_ANDROID_CLIENT_ID` に設定します。サーバーはWebクライアント宛ての署名済みID tokenだけを受け付け、追加の発行対象は設定したAndroidクライアントに限定します。ネイティブ対応には新APKへの上書き更新が必要です。

古いAndroid APKではシステムブラウザー経由の受け渡しを継続します。先にアプリに表示する8桁コードを控え、ブラウザーで本人が許可します。このコードはメールには送信しません。5分・一度限りの受け渡しと、開始したアプリだけが持つ確認情報でセッションを発行します。Google認証情報やfoopeのセッションをURLへ含めません。

## Android試作版

Android 8以降に直接インストールできるAPKを用意しています。現在のWeb画面を共用し、GPS・実測歩数・計測中通知・Android 14以降のHealth Connectは端末側で動作します。Google Playへの公開、有料サービスや決済情報の登録は行いません。

[インストール、更新、アイコン差し替え、実機チェック](packages/mobile-native/android/README.md)を参照してください。Webの画面やサーバーは通常のデプロイで反映されます。アイコン・権限・端末計測コードを変更した場合は、同じ署名鍵で作成した新しいAPKを配布します。

## 🚀 起動手順

### 1. 依存関係のインストール
プロジェクトのルートディレクトリで実行します。
```bash
npm install
```

### 2. データベースの初期化
通常は、次の一括起動でローカルDBの未適用マイグレーションも自動適用します（既存データは維持します）。

```bash
npm run dev
```

APIと画面の両方が起動したら、次のURLを使います。

- 管理画面: http://127.0.0.1:5173/admin?tab=uniform-templates
- ユーザー画面: http://127.0.0.1:5173/dashboard

管理画面にはローカルの管理者ログインが必要です。本番と画面コードは共通ですが、ローカルD1/KVとアカウント・ログイン状態は本番と別です。本番の素材やユーザーは自動コピーしません。起動時に本番APIへ接続せず、Ctrl+Cで起動した両サーバーを停止します。ポート使用中は既存プロセスを終了させずに案内を出します。

`/qa/uniform-studio.html` はメモリ内の合成データで部品を試す専用ページであり、通常の管理画面ではありません。

以下は、DB更新とサーバー起動を個別に行う場合の手順です。

ローカル環境で D1 データベースをセットアップし、マイグレーションを適用します。
```bash
# packages/backend に移動
cd packages/backend
# マイグレーションの適用
npx wrangler d1 migrations apply DB --local
```

### 3. 開発サーバーの起動
バックエンドとフロントエンドの両方のサーバーを同時に起動します。
```bash
# ターミナル 1: Backend (Hono)
npm run dev:backend

# ターミナル 2: Frontend (Vite)
npm run dev:frontend
```

## 🛠️ 使用技術一覧 (Technology Stack)

本プロジェクトは、フロントエンドからバックエンドまで一貫した型安全を確保し、高度なチート防止アルゴリズムとAIによる推論予測を組み合わせた構成となっています。

### 🏗️ コア・アーキテクチャ
- **ワークスペース**: `npm workspaces` モノレポ構成
- **型定義とスキーマバリデーション**: `shared` に置かれた `Zod` スキーマを「唯一の真実（SSOT）」として参照。

### 📡 バックエンド (API / DB)
- **Webフレームワーク**: `Hono` (超軽量・高速フレームワーク)
- **データベース**: `Cloudflare D1` (エッジ配置のSQLite互換データベース)
- **ホスティング/ランタイム**: `Cloudflare Workers` (サーバーレス・エッジコンピューティング環境)
- **リクエストバリデーション**: `@hono/zod-validator`

### 💻 フロントエンド (Web App / PWA)
- **ライブラリ/言語**: `React 18` + `TypeScript`
- **ビルドツール**: `Vite`
- **幾何計算 (GIS)**: `@turf/area`, `@turf/difference`, `@turf/union`, `@turf/helpers` (領土の削り取り・マージなどの空間演算)
- **状態管理/通信**: `Hono RPC` (バックエンド API の型定義を読み込み、完全型安全にクライアント通信)
- **スタイリング**: `Vanilla CSS` (HSLに基づくスタイリッシュなダークモード)

### 🛡️ 運動証明（Anti-Cheat）＆ セキュリティ
- **物理センサー整合性検証**: 線形加速度データを用いた「端末投げチート」の排除。
- **移動相関検証**: GPSの移動ベクトルと物理歩数（Step Counter）の連動検証による「乗り物移動チート」の排除。
- **端末真正性保証**: `Google Play Integrity API` (エミュレータ・改ざん端末の排除)。
- **リプレイ攻撃対策**: Nonce 一時テーブルによる重複送信の排除。

### 🔄 CI/CD & 自動デプロイ
- **プラットフォーム**: `GitHub Actions`
- **挙動**: `main`ブランチへのプッシュをトリガーに、ビルド・型チェックの後に `Cloudflare Workers` / `Pages` へ自動デプロイが実行されます。

### ✨ AI (身体推論)
- **推論モデル**: `Gemini 1.5 Flash` (食事と運動実績データからの身体遷移予測)
- **耐障害性**: AI使用制限時または障害時に、ハリス・ベネディクトの方程式に基づく物理計算モデルへの自動フォールバック。

### 🚀 バックグラウンド位置追跡技術
- **Web Audio API (Keep-Alive)**: 1.5秒ごとの無音オーディオ信号再生により、別アプリ使用中やスリープ中でもブラウザのJavaScriptサスペンドを回避。
- **Screen Wake Lock API**: 計測中の画面の自動スリープ（ロック）を防止。

## ⚙️ 環境変数の設定ガイド

### Gemini API キー
AI による目標達成予測機能を利用するには、Gemini API キーの設定が必要です。

1. [Google AI Studio](https://aistudio.google.com/) で API キーを取得します。
2. `packages/backend/wrangler.toml` の `[vars]` セクションにキーを記述します。
   ```toml
   [vars]
   GEMINI_API_KEY = "あなたのAPIキー"
   ```
3. 本番環境（Cloudflare Workers）にデプロイする場合は、以下のコマンドを使用します：
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```

## 🏗 データベース・スキーマ
本プロジェクトでは以下のテーブルが D1 上に構築されます：

- **Users**: ユーザー基本情報、現在の体重、目標体重。
- **Territories**: 運動によって獲得可能な領土データ。
- **ExerciseLogs**: プッシュアップ、ランニングなどの運動記録。
- **Meals**: 摂取カロリーと食事の記録。
- **PushupMeasurements**: 加速度センサーログを含む詳細な運動証明データ。

## 🛠 開発ワークフロー (Constitution)
本プロジェクトは **Zod を単一の真実の情報源 (SSOT)** としています。
1. `shared` で Zod スキーマを定義。
2. `backend` で D1 マイグレーションと API を実装。
3. `frontend` で Hono RPC を介して型安全に通信。

型の整合性を保つため、スキーマ変更時は必ず `npm run typecheck` を実行してください。

---

## 📖 技術解説 (Technical Documentation)
プロジェクトのアーキテクチャ、独自アルゴリズム、AI 連携の詳細については [README_TECH.md](./README_TECH.md) を参照してください。

ユニフォーム編集・管理者の服本体／柄／エンブレム追加・R2接続については [ユニフォーム工房ガイド](./docs/uniform-studio.md) を参照してください。

Androidのバックグラウンド計測・対戦通知・途中終了・途中参加承認は [機能と運用の説明](./docs/android-background-and-battle-operations.md) を参照してください。
