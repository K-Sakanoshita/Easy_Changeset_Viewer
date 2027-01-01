# Easy_Changeset_Viewer
* OpenStreetMapの編集履歴をWeb上で簡単に見るアプリ
* https://k-sakanoshita.github.io/Easy_Changeset_Viewer/

## 詳細地図を画像で保存する

1. チェンジセットの詳細を開き、地図を移動・拡大縮小して保存したい範囲を表示します。
2. 地図右上の「Screenshot」を押すと、表示中の地図と編集箇所を `changeset-detail.png` としてダウンロードし、クリップボードにもコピーします。クリップボードへのコピーには対応ブラウザーと権限が必要です。コピーできなかった場合も、PNGのダウンロードは行われ、コピーに失敗したことを画面に表示します。

画像の上部には「Easy Changeset Viewer」と、編集者名、期間が入ります。編集者名は水色で強調し、画像の幅に合わせてタイトルを折り返します。

* 「this detail」またはチェンジセット番号を指定したURLから開くと、チェンジセットの作成日時と終了日時を選択中のタイムゾーンで表示します。編集中の場合は終了日時が `open` になります。
* 「all detail」では、選択した編集者名と検索期間を表示します。
* チェンジセットの情報を取得できない場合は、編集者名と期間の代わりにチェンジセット番号を表示します。

画像には地図の出典と、右下の凡例が入ります。新規作成は黄緑（Created）、変更はピンク（Modified）です。

## 編集をアニメーションで再生・保存する

1. 「this detail」または「all detail」で詳細データを取得します。
2. 詳細地図の右上にある「Animation」を押すと、ウェイや建物の輪郭を順に描き、点は円を拡大・縮小して表示します。地図は対象の地物へ移動し、大きさに合わせてズームします。
3. PCでは **Shift** を押している間、スマートフォンでは地図をタップしてから **2秒間**、4倍速で再生できます。「Stop」を押すと通常の詳細表示に戻ります。

* 再生中は、地理院の「全国最新写真（シームレス）」が取得できる地点では写真を、それ以外ではOpenStreetMap標準地図を表示します。「this detail」で削除直前の形状を取得できた地物は、赤で描いてからフェードアウトします。
* 「Save」を押すと、取得済みの編集データと再生機能が入った単一のHTMLをダウンロードできます。ファイルを開くと自動再生し、サイトと同じ4倍速操作が使えます。ヘッダーには「Screenshot」と同じ編集者名と期間を表示します。
* 保存HTMLでは、地理院の航空写真が取得できる場所は写真を、それ以外は単色背景を使います。編集データはファイルに含まれ、航空写真の表示にはインターネット接続が必要です。

## 詳細地図でタグの変化を確認する

地物をクリックすると、既に取得したデータで比較できるタグの変化を表示します。新規地物ではタグを追加として表示します。同じチェンジセット内に複数の版がある場合は、取得した最初と最後の版を比較します。既存地物の編集前のタグが取得済みデータに含まれていない場合は、その旨を表示します。タグの表示に追加のAPIリクエストは発生しません。

## 外部連携用URLパラメータ

* `autorun=1`: ページを開いた後、「view」を押さずにチェンジセット一覧を自動取得します。 URLの末尾に `#ズーム/緯度/経度` を指定すると、最初からその位置の地図タイルを読み込み、表示範囲のチェンジセットを取得します。
* `changeset=チェンジセット番号`: 指定したチェンジセットの詳細を直接表示します。
  * 詳細データの取得中はローディング表示を出します。
  * 取得後は対象範囲に合わせて緯度・経度とズームレベルを自動調整します。
  * 詳細表示中はURLの`changeset`と画面状態を同期し、「Close」でURLから削除します。
* `changeset`と`autorun=1`を同時に指定した場合は、`changeset`を優先します。
* `bbox=west,south,east,north`: WGS84の十進度で指定します。有効な `changeset` があれば詳細表示を優先し、次に `bbox`、最後に既存の地図ハッシュを使います。自動検索では指定された `bbox` をそのまま使います。反経線をまたぐ指定はこの形式では受け付けません。
* `autorun=1` の上限は、東西・南北ともに0.5度、期間は31日、OSM APIへの要求は10回です。上限に達した場合は範囲や期間の調整を案内します。
* `from=YYYY-MM-DD&to=YYYY-MM-DD`: 日本時間の開始日00:00から終了日23:59:59までを検索期間に設定します。
* `sttime` と `edtime` は秒単位で、`timezn` は `%2B09%3A00` のようにURLエンコードしたUTCオフセットです。有効な組は `from/to` より優先します。従来URLの端末ローカル時刻による解釈を維持します。UTCのUnix時刻を渡す場合は `timebasis=utc` を指定してください。秒を省略して入力した場合、終了分の59秒まで含みます。
* URLパラメータはページ初期化後も保持されます。

使用例:

* `https://k-sakanoshita.github.io/Easy_Changeset_Viewer/?autorun=1`
* `https://k-sakanoshita.github.io/Easy_Changeset_Viewer/?autorun=1#15/34.69/135.50`
* `https://k-sakanoshita.github.io/Easy_Changeset_Viewer/?changeset=123456789`
* `https://k-sakanoshita.github.io/Easy_Changeset_Viewer/?autorun=1&bbox=135.45,34.65,135.55,34.75&from=2026-12-25&to=2026-12-26`

## Explore area

ズーム5以上で地図の中心が日本の範囲内にあるとき、通常地図と詳細地図のメニューから、次の地図を別タブで開けます。

* [OSM What's New Japan](https://whatsnew.openacrossbase.net/) に `lat`・`lon`・`zoom` を渡し、最近の更新を表示します。完了した検索が日本時間の丸一日単位の範囲で、直近365日かつ昨日までの集計期間に収まる場合は `from/to` も渡します。
* [建物カバー率マップ](https://armd-02.github.io/osm-building-completeness/mesh-coverage.html) に `#zoom/lat/lon` を渡します。
* [少し昔の地図を見てみよう](https://timemap.openacrossbase.net/) に `#zoom/lat/lon` を渡します。MapLibreへのリンクはLeafletとのズーム尺度の差を補正します。
* 詳細地図から開くときは、操作した後の詳細地図の表示範囲を `bbox` で渡します。

表示判定の [簡略化した境界データ](data/japan-area.geojson) は、[OSM What’s New Japan の都道府県境界](https://github.com/armd-02/osm-whatsnew-japan/blob/main/data/prefectures.min.geojson) を統合したものです。© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL）。

## Overpass APIの接続先

* 詳細データの取得には、通常 `https://armd-01.sakura.ne.jp/api/interpreter` を使用します。
* 「this detail」では、国内サーバーの取得結果が空、または対象地物が欠けているかチェンジセットで編集した版より古い場合、同じクエリを `https://overpass-api.de/api/interpreter` に再送します。両方から取得できた地物は、新しい版を採用します。
* 「all detail」では、国内サーバーの取得結果が空、またはデータ基準時刻（`timestamp_osm_base`）が対象期間内の関連するチェンジセットの終了時刻に届いていない場合、`https://overpass-api.de/api/interpreter` に同じクエリを再送します。終了時刻の判定には、一覧にある同じマッパーの閉じたチェンジセットを使います。実際の検索期間はFrom・Toで指定した範囲です。
* 再問い合わせに失敗した場合や結果が空の場合、国内サーバーから取得できたデータがあれば、そのデータを使います。
* 詳細データの読み込み中は、スピナーの右に接続中のAPI名とホスト名を表示します。

# Change Log
2021/05/02
* 任意の期間と場所のチェンジセットを取得して地図上に表示する機能のみ作成
* APIから返答される結果は100件（繰り返せば取得可能なので今後対応予定）

2022/01/02
* 検索上限(100件)を撤廃。サーバーの負担を掛けないようにしてくださいね
* マッパーの編集量を表示（チェンジセット数 * チェンジセット内のカウント）
* 表示をカラフルに変更（マッパー毎に色を変更するが数が多いと重複します）

2022/01/05
* スマホでも使えるようにインターフェイス回りを改装

2023/08/13
* チェンジセットのフィルター機能を追加
* チェンジセットの表示方式を丸から四角へ変更（視覚的に分かりやすく）
* チェンジセットのコメントをポップアップ内に表示する
* カラーパレットの見直し（視覚的に分かりやすく）

2023/08/20
* 指定したユーザーを表示/非表示する機能を追加
* コメントリストを表示する機能を追加

2023/09/02
* 画面より広い編集範囲のチェンジセットは非表示に変更
* 内部コードのリファクタリングを実施
* 色をダークへと変更
* パーマネントリンク機能を追加（「link」ボタンを押すと取得できる）
* API取得中の進捗をコメント欄に表示

2023/09/24
* タイルサーバのURLを修正（https://github.com/K-Sakanoshita/Easy_Changeset_Viewer/pull/4）
* 地図座標の経度が-180〜180度の間に収まるよう値を超えた時の処理を追加
* Start と End の改行を調整

2023/10/22
* XSS脆弱性の指摘を頂いたので修正(JavaScript込みのusername、commentを無害化)
* 西経で経度計算を間違える処理を修正(画面内外の判定ロジックのミス)
* ズームレベル19以上で地図が表示されなくなるバグの修正

2023/10/29
* ズームレベルを細かく変更出来るよう変更

2025/03/29
* チェンジセットの詳細をポリゴン表示する機能を追加
* カラーパレットを追加し、よりわかりやすく

2025/03/30
* 指定期間＆ユーザーのチェンジセットを全て表示する機能を追加

2025/05/08
* 編集履歴が表示されない不具合を改善（タイムゾーン修正）

2026/07/25
* API失敗時に操作不能になる問題を修正
* ユーザー名にアポストロフィなどが含まれる場合の不具合を修正
* 91人目の色が未定義になる問題を修正
* 日時文字列のブラウザ依存を解消
* タイムゾーンおよび100件超取得時の日時計算を修正

2026/08/14
* Detail処理中にスピナーを表示するよう修正
* ドラッグハンドルを追加

2026/08/17
* 外部連携用の`autorun`・`changeset`パラメータを追加
* チェンジセット詳細の自動位置調整、URL同期、ローディング表示に対応

2026/08/29
* 日時指定をブラウザ標準の入力欄へ変更し、開始・終了日時の入力チェックに対応
* 日時指定メニューのレイアウトとスマートフォン表示を改善
* 未使用の日時ピッカー・ウィンドウ操作ライブラリを削除
* 詳細地図のタイルレイヤーとDOM初期化処理を安定化

2026/09/16
* 終了時刻が分精度で指定された場合、その分の59秒まで取得して最後の1分の編集を漏れないように修正（issue #7）
* 終了日時が開始日時より前になる入力を検出し、クエリ実行を拒否してコメント欄にメッセージを表示（issue #8）

2026/09/17
* [all detail] のOverpassクエリを対象ユーザーの表示中チェンジセットの合同範囲に制限し、描画範囲外のチェンジセットがレンダリングされないよう修正（issue #9）

2026/11/07
* Overpass APIの接続先を `https://armd-01.sakura.ne.jp/api/interpreter` に変更
* [all detail] の結果が空、またはAPIのデータ基準時刻が検索終了日時より古い場合、本家Overpass APIへ再問い合わせする処理を追加

2026/11/09
* Overpassクエリを `data` パラメータとして送信し、[this detail] で400エラーになる問題を修正
* タイル選択メニューを地図の右上から右下へ移動し、日時入力欄との重なりを解消

2026/12/19
* 詳細地図に「Screenshot」ボタンを追加し、表示中の範囲をPNG画像で保存できるようにしました。
* 保存画像で編集箇所のマーカーが背景地図からずれる問題を修正しました。
* 保存画像の上部にアプリ名、編集者名、期間を追加し、画像幅に合わせて折り返すようにしました。
* 詳細地図の描画方法を変更し、小数のズームレベルや地図移動後に、保存画像の編集箇所が背景地図からずれる問題を修正しました。

2026/12/28
* 詳細地図に「Animation」を追加し、編集箇所を順に再生できるようにしました。
* 「Save」でアニメーションを単一のHTMLファイルとして保存し、ブラウザーで再生できるようにしました。

2026/12/29
* 「this detail」でも、国内サーバーの詳細データが不足している場合に本家Overpass APIへ再問い合わせするようにしました。

2026/12/30
* 「Screenshot」で、PNGのダウンロードと同時に同じ画像をクリップボードへコピーできるようにしました。

## Related maps and shared URLs

`?bbox=135.49,34.68,135.51,34.70#14/34.69/135.50` fits a WGS84 west/south/east/north
rectangle ahead of the hash and searches within that rectangle. Panning or zooming uses the current map.
A valid `?changeset=ID` opens that edit directly. `autorun=1` requires a valid area no more than
0.5° across each axis, a period of at most 31 days, and stops after ten API pages. Zoom in or narrow the period if the limit is reached.
For linked UTC epoch seconds, pass `sttime=...`, `edtime=...`, `timezn=%2B09%3A00`
and `timebasis=utc`. Existing links without `timebasis` retain their browser-local decoding.
Whole days in JST within the collection window can be carried to What’s New Japan. Links to the
three Japan-focused services are available on the search and detail maps.
[Shared specification](https://github.com/armd-02/osm-whatsnew-japan/issues/7)
