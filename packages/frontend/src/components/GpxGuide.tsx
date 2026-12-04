export default function GpxGuide(){
  return <details className="pp-gpx-guide"><summary>走行ルートファイル（GPX）とは？・取り出し方</summary>
    <p>GPX（ジーピーエックス）は、走った道筋を緯度・経度や時刻で記録したファイルです。例えば「5km走った道筋」を別のアプリの地図にも表示できます。写真・スクリーンショットとは違います。</p>
    <ol><li>記録したアプリで、自分のランニング記録の「エクスポート」「書き出し」を開きます。</li><li>形式を「GPX」にして、スマートフォンやPCへ保存します。</li><li>この画面で、末尾が「.gpx」のファイルを選びます。</li></ol>
    <p>RunkeeperではWebの設定 → アカウント設定 → データのエクスポートから期間を選び、走行ごとのGPXを取り出せます。<a href="https://help.runkeeper.com/en/hc/how-to-export-your-runkeeper-data" target="_blank" rel="noopener noreferrer">Runkeeper公式の手順</a></p>
    <p>対応するのは直近30日の完了した走行・1走行2MB以下・位置と時刻があるGPXです。距離一覧のCSV、JSON、Health ConnectのバックアップZIPは、このルート取り込みには使えません。外部ルートは地図の参考表示のみで、ゲーム得点や距離成績には加算しません。</p>
  </details>;
}
