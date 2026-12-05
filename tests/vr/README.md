# VR テスト（ヘッドセットなし）

Quest をつながなくても、雨宿りラウンジを本物の VR セッション（`immersive-ar` / `immersive-vr`）で動かして確かめるための道具です。

- Meta の WebXR エミュレーター（IWER）が Quest の代わりになります（頭・コントローラー・ボタン・パススルー）。
- 高画質レイヤーは webxr-layers-polyfill で再現します。
- Mac アプリは、偽の画面（色が変わる四角）を送るモックで代用します。ペアリング・Connect・全ての映し方が通しで動きます。

```bash
cd tests/vr && npm install
```

```bash
node layouts.js
```

```bash
node menu.js
node env.js ultra   # 映し方: mirror / ultra / dual / triple
node connect.js
```

- `layouts.js`：そのまま → ワイド → そのまま → 2画面 → 3画面 と切り替え、毎回のレイヤーの状態を表示してスクリーンショット（`emu_*.png`）を保存します。
- `menu.js`：右コントローラーで画面上の名前タグを指してトリガーを引き、メニューを開いて「文字 大」を選ぶまでを操作し、Mac 側に届いた設定を表示します。
- `env.js`：画面の左に浮かぶ環境バー（パススルー／カフェ／バー）をコントローラーで順に押し、切り替わることを確かめます。ソフトウェア描画のためラウンジ内は数 fps まで落ち、ウルトラワイドや3画面ではフェードが終わらずタイムアウトすることがあります（実機では起きません）。
- `connect.js`：仮の MacBook を置き、Mac の方を見ると画面の上に「× ／ Connect」が出ること、× で閉じて目をそらして戻すと再び出ること、Connect で接続できることを確かめます（`emu_connect_near.png` に近くから見た絵）。

Playwright と Chromium は、マシンに入っているものを使います（`require('playwright')`）。
