# 外部ランニング連携（表示専用・アプリ別カラー/CSV対応、2026-12-03）

## 利用箇所と対象
- ホームの「走行距離・外部連携」。foope計測の生涯個人距離は青、外部の直近30日分の総計は紫。Nike Run Clubはオレンジ、Runkeeperは水色、Garminは青、Samsung Healthは緑など、アプリ別カード・履歴にも固定色とアプリ名を表示する。取得方法もHealth Connect/CSVで明記し、色だけで区別させない。
- カードに直近30日の距離・件数を表示し、押すと履歴をそのアプリへ絞る。同じ提供元アプリのCSVとHealth Connectは同じカードにまとめ、取得方法を併記。未知の提供元はpackage名付き「その他のアプリ」とし、架空のアプリ名を推測しない。
- Health Connectの読取はAndroid 14(API34)以降の対応foopeアプリ。Web・PWAでもRunkeeperのCSVを取り込み、本人の保存済み記録を表示・削除できる。今回ネイティブコードは変更しておらずAPKの追加更新は不要。
- 時計からのBluetooth直読ではない。提供元アプリがHealth Connectへ運動と距離を共有し、利用者が許可している必要がある。全機種への対応・リアルタイム同期・正確性は保証しない。

## 同意・同期・削除
1. 本人が保存・表示の説明にチェックし「同意して外部連携を有効にする」。この段階ではOSの読み取り権限を要求しない。CSVだけのユーザーも同じ保存への同意が必要。
2. 「Health Connectを同期」を押したときだけforegroundで読み取る。未許可ならOSの許可画面を本人に提示する。拒否しても通常機能とCSV取り込みは使える。起動時やステップ計測開始時に健康記録を取得しない。自動バックグラウンド同期なし。
3. 完了済みのrunning/treadmill運動を直近30日から取得。手入力の運動は除外。同じ提供元・運動時間内のDistanceRecordをHealth Connectで集計。距離がない運動は除外し、歩数や歩行の全日距離から推定しない。提供元側の距離記録や運動分類自体の誤差・改変を防ぐ機能ではない。
4. Health ConnectとCSVを合わせて最大500ランニング、Health Connectの運動一覧20ページまで。部分失敗・上限超過・期限切れでは既存分を入れ替えない。Health Connect同期ではHealth Connect分だけ、CSV保存ではCSV分だけを置換し、もう一方を維持する。Health Connectの複数端末の内容は足し合わせない。
5. 「外部連携を解除・記録を削除」は本人のサーバー保存分を削除し同意OFFにする。提供元の記録は消さない。OS権限の撤回は「端末の権限設定」から本人が行う。OS権限だけの撤回は過去に保存したサーバー記録の削除ではないことを説明する。

## 保存・公開と不変条件
- 本人限定、管理者・フレンド・チームにも公開しない。保護APIはopaque sessionで本人を決定しprivate/no-store。URLやbodyのuser_idで切替不能。
- 保存項目は提供元package、記録ID、開始/終了時刻、距離と同期状態。GPS経路・現在地・心拍・睡眠・歩数・デバイス固有IDは外部連携から読み取らない。ログ・永続端末キャッシュにも健康記録を出さない。
- 外部記録は独立したexternal_running_links/recordsテーブル。running_sessions/steps/territories/battle/course/reward/missionへ書き込まない。個人のアプリ累計・チーム貢献・ランキング・距離称号も変更しない。
- 時間が重なる外部運動は距離の長い方を代表にする保守的な表示。重複しない短い運動まで除外される可能性はあるため除外件数を表示。アプリ計測と外部は常に別集計。
- 30日を過ぎる記録は即時表示対象外。既存5分cronでサーバーから削除（実行遅延はあり得る）。アカウント削除はFK cascade。リンク状態は解除後もrevisionのため残るが健康記録は残さない。
- 同期/解除はrevision+操作nonceの同一D1 batch。古い同期・競合・解除後再送は拒否。認証変更を跨いだnative応答は送信しない。途中書込失敗は全体rollback。

## Runkeeper CSVの取り込み
- Runkeeper公式のExport Dataで出力したCSVを本人が選ぶ。[公式出力手順](https://help.runkeeper.com/en/hc/how-to-export-your-runkeeper-data)。RunkeeperからHealth Connectへの書き出しは現在の公式案内では未対応なので、直接接続したような表示はしない。[同期方向](https://help.runkeeper.com/en/hc/health-connect-how-to-connect-and-use-with-runkeeper)
- 2MB・見出しを除き1万行・採用500件まで。Date/Type/Distance/Durationを認識し、UTF-8/BOM・引用符・フィールド内改行を扱う。日時はYYYY-MM-DD HH:mm:ssまたはISO時差付き、時間はHH:mm:ssまたはmm:ss。距離の単位と日時のUTC時差を選択し、見出し/日時に明示された単位/時差を優先する。曖昧な日付を自動推測せずエラーにする。
- 完了したRunning/Run/Treadmill Running等の直近30日だけ採用し、歩行・期間外・未完了を除外する。手入力や改変されたファイルの真正性は保証しない。ゲーム得点としての適格性は与えない。
- ファイルは端末内で解析し、日時・距離・source_id・記録ID以外を送らない。Notes/経路等を保存しない。同一の開始/終了/距離から安定したSHA-256 IDを作り、ファイル内重複を除外。保存前に件数・距離・日時の例・除外件数・置換の説明を表示する。0件なら保存不可。
- 新APIは`PUT /api/running/external/import`、`{provider:'runkeeper_csv',revision,records}`。ファイル用sourceは`file.runkeeper`のみ。`/sync`からこのsourceを偽装する入力は拒否。どちらの操作もrevision更新のSQL内で合計500件を確認し、同じトランザクションで対象提供元だけを削除・挿入する。既存テーブルを使い、移行は不要。
- UIのアカウント世代・認証tokenを要求ごとに固定し、ファイル解析/読み取り中のアカウント変更や古い応答を反映しない。保存用同意チェックもアカウント変更時にリセットする。
- アプリ別の距離・件数も、時刻の重なる記録を除外した後の代表記録から集計する。重複だけの提供元は0件となるため、除外件数と説明を併記する。

## Nike等の対応範囲
アプリ名の認識と色分けは直接API接続の意味ではない。各アプリがHealth Connectに完了したランニングと同じ提供元の距離を書き出している場合に既存の読取機能で取得する。NRCのパートナー一覧や書き出し可否は地域・端末・版で実機確認が必要。[Nike公式](https://www.nike.com/help/a/connect-nrc-partner-apps-devices/app)。外部記録を他ユーザーへ公開する仕様や各社APIアカウントの新規作成は今回行わない。

## 検証と実機で残る確認
- 実SQL/本物のテスト用opaque sessionで認証・所有者分離・容量・入力・差替え/再送/競合/解除/rollback/保持期限と既存ゲームデータ不変を検証。画面確認は明示したメモリー内架空データであり実測ではない。
- CIのAndroid SDK35ビルドとJava単体テストはコンパイル可能性の証拠であり実機連携の証拠ではない。
- 必須実機確認：Android14/15でOS説明画面・許可/部分拒否/拒否/権限取消、時計のランニングと同一提供元距離、手入力/歩行/距離なしの除外、重複、再同期時の修正/削除、ネット切断、ログアウト中の読取完了、端末設定遷移、解除後サーバー削除。Android8〜13では既存走行を保ち外部取込だけ未対応表示。
- Google Playでの公開時には健康データ利用の申告・プライバシーポリシーなどの審査対応が別途必要。ストア公開・新アカウント・課金・健康権限の代理許可は実施しない。

公式仕様：[Android14のHealth Connect](https://developer.android.com/health-and-fitness/health-connect/get-started)、[運動と関連データ](https://developer.android.com/health-and-fitness/health-connect/experiences/workouts)、[Framework aggregate API](https://developer.android.com/reference/android/health/connect/HealthConnectManager#aggregate(android.health.connect.AggregateRecordsRequest%3CT%3E,java.util.concurrent.Executor,android.os.OutcomeReceiver%3Candroid.health.connect.AggregateRecordsResponse%3CT%3E,android.health.connect.HealthConnectException%3E))。

## 2026-12-03 アプリ別カラー/CSVの検証結果
- 67ファイル・1346テスト、起動10テスト、型検査・製品ビルドが成功。CSVの引用符/改行・単位・日時・時差・重複・容量・期間・不正値、実SQLiteで提供元別置換/合計500件/同意/競合/rollback/非公開/ゲーム成績不変を確認。
- 実workerd/D1/KVの122項目でCSV保存とHealth Connectの共存、本人分離、再送拒否、同意撤回後の全削除を確認。使い捨てDBと架空記録だけを使用した。
- 架空データの実UIでアプリ別カード/履歴フィルター、CSV選択→重複/歩行除外→5.3kmの保存→再同期してもCSV維持、同意なしの保存拒否を操作。320/390pxで横はみ出しなし。第三者アプリの実記録や実機での共有を確認したという意味ではない。
- 実装62094e6、テスト型定義修正8cdac79。最終CI47025634434と本番反映47025634609が成功。本番の公開JSでもアプリ名・水色・CSV画面の配信を確認。今回ネイティブコードは変更しておらず、アプリを開き直して読み込む。
