<template>
  <v-dialog v-model="model" max-width="800px">
    <v-card>
      <v-card-title>
        <v-icon class="mr-2">mdi-help-circle</v-icon>
        遊び方ガイド
      </v-card-title>
      <v-card-text>
        <!-- アプリ名タイトル -->
        <div class="panel-heading mb-2 d-flex align-center">
          <v-icon class="mr-2" size="18">mdi-train</v-icon>
          レールあそびアプリ
        </div>
        <v-expansion-panels flat variant="accordion">
          <!-- 基本操作 -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-mouse</v-icon>
              基本操作
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <ul>
                <li><strong>視点移動:</strong> マウスドラッグで画面を回転できます</li>
                <li><strong>ズーム:</strong> マウスホイールで拡大・縮小できます</li>
                <li><strong>パン:</strong> 右クリック＋ドラッグで画面を平行移動できます</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- レール配置 -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-train-variant</v-icon>
              レール配置
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <h4 class="mb-2">基本レール</h4>
              <ul class="mb-3">
                <li><strong>直線レール:</strong> まっすぐなレールを配置。選択中に長さを 1 / 1/2 / 1/4 から選べます</li>
                <li>
                  <strong>間に挿入:</strong>
                  直線ツールで「間に挿入」を選ぶと、つなぎ目に直線レールを入れ、片側の線路をその長さだけずらします。ループを閉じる前に、端どうしの距離を手前のレールで調整できます
                </li>
                <li><strong>カーブレール:</strong> 左右に曲がるレールを配置。1本で45°曲がります</li>
                <li><strong>スロープ:</strong> 上り・下りの坂道レールを配置</li>
              </ul>
              <h4 class="mb-2">高度なレール</h4>
              <ul class="mb-3">
                <li><strong>曲線スロープ（上り）:</strong> カーブしながら上るレール</li>
                <li><strong>曲線スロープ（下り）:</strong> カーブしながら下るレール</li>
              </ul>
              <h4 class="mb-2">駅・踏切</h4>
              <ul class="mb-3">
                <li>
                  駅・踏切ツールを選び、明るい色になった直線レール（長さ1）をクリックすると、駅・踏切に変わります。もう一度クリックすると直線に戻ります
                </li>
                <li>
                  複線では、隣の線路にぶつからない形に自動で変わります。駅は片方ずつ変わり、ホームは外側だけになります。踏切はぴったり並んだ線路がまとめて1つの踏切になります
                </li>
                <li>
                  線路の途中でも、周回が完成した後でも変えられます。1/2・1/4 の直線、坂、カーブ、分岐は変えられません
                </li>
              </ul>
              <h4 class="mb-2">分岐レール</h4>
              <ul class="mb-3">
                <li>
                  <strong>分岐（片開き）:</strong>
                  直線と左右どちらかのカーブに分かれるレール（カーブの向きはカーソルのある側）
                </li>
                <li><strong>分岐（Y字）:</strong> 左右のカーブに分かれるレール</li>
                <li>
                  <strong>分岐（単線・複線）:</strong>
                  直線と、複線の間隔だけ横にずれた平行な線路に分かれるレール（ずれる向きはカーソルのある側）。分かれた先には普通の直線などをつなぎます
                </li>
                <li>
                  <strong>複線外側カーブ:</strong>
                  カーブツールで「複線外側」を選ぶと置けます。複線の外側にこのカーブ、内側に通常のカーブを置くと、間隔を保ったまま曲がります
                </li>
                <li>
                  <strong>Uターン:</strong>
                  複線の端につなぐと、ループを回って隣の線路へ折り返すレール。複線の両端に置くと、往復する周回になります
                </li>
                <li>
                  <strong>分かれる / 合流する:</strong>
                  分岐ツール選択中に切り替え。「合流する」ではつなぐ端に向かって2本が1本にまとまる向きで置きます。並んだ2本の端は、「合流する」か、「分かれる」でも2本の間にカーソルを置くと、1本にまとめられます
                </li>
                <li>分かれた先の両方から、続けてレールを置けます</li>
                <li>待避線（並んだ2本の線路）は、Y字分岐どうし・単線・複線分岐どうしで作るとぴったり閉じます</li>
              </ul>
              <h4 class="mb-2">配置のルール</h4>
              <ul>
                <li>最初のレールのみクリック位置と向きで配置</li>
                <li>2本目以降はカーソルに近い、つながっていない端に自動接続（両端どちらからでも延ばせます）</li>
                <li>床下や制限高度を超える場所には配置不可</li>
                <li>すべての端がつながる（行き止まりがなくなる）と、周回完成として自動で運転モードに切り替わり</li>
                <li>
                  線路の途中の直線レール（駅・踏切も）を削除すると、レールの少ない側がずれて間が詰まります（輪の中では隙間が空きます）
                </li>
                <li>直線以外は、取り除いても線路が2つに分かれないときだけ削除できます</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- キーボードショートカット -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-keyboard</v-icon>
              キーボードショートカット
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <h4 class="mb-2">レールの種類と置き方</h4>
              <ul class="mb-3">
                <li><strong>S:</strong> 直線。選択中にもう一度押すと、長さが 1 → 1/2 → 1/4 と変わります</li>
                <li><strong>C:</strong> カーブ。選択中にもう一度押すと、通常 ⇔ 複線外側 が切り替わります</li>
                <li><strong>Ctrl（単独で押して離す）:</strong> 直線 ⇔ スロープ、カーブ ⇔ 曲線スロープ</li>
                <li><strong>Shift（単独で押して離す）:</strong> カーブの通常 ⇔ 複線外側、曲線スロープの上り ⇔ 下り</li>
                <li><strong>I:</strong> 直線の「端につなぐ」⇔「間に挿入」</li>
              </ul>
              <h4 class="mb-2">元に戻す・やり直す</h4>
              <ul class="mb-3">
                <li><strong>Ctrl + Z:</strong> 元に戻す</li>
                <li><strong>Ctrl + Shift + Z / Ctrl + Y:</strong> やり直す</li>
                <li class="text-medium-emphasis">※ Mac では Ctrl の代わりに Cmd も使えます</li>
              </ul>
              <h4 class="mb-2">向き・削除・選択解除</h4>
              <ul>
                <li><strong>D:</strong> 削除ツールを選択</li>
                <li><strong>R:</strong> 配置方向を45°（時計回り）回転</li>
                <li><strong>Shift + R:</strong> 配置方向を90°（反時計回り）回転</li>
                <li><strong>E:</strong> 配置方向を45°（反時計回り）回転</li>
                <li><strong>Shift + E:</strong> 配置方向を90°（時計回り）回転</li>
                <li><strong>Q:</strong> 配置方向をリセット（初期向きに戻す）</li>
                <li><strong>ESC:</strong> ツールの選択を解除してカメラ操作に集中</li>
                <li class="text-medium-emphasis">※ 配置モード中のみ有効です。タイトルなどの入力中は反応しません</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- 景観 -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-home-city</v-icon>
              景観
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <h4 class="mb-2">景観アイテム</h4>
              <ul class="mb-3">
                <li>
                  <strong>ビル:</strong>
                  オフィス・マンション・商店・タワーから選んで配置（高さと色はおまかせ）。夕方と夜は窓や看板が光ります
                </li>
                <li><strong>木:</strong> 自然な風景を作るための樹木を配置</li>
                <li><strong>街灯:</strong> 腕の向きを R/E キーで選んで配置。夕方と夜は足元を照らします</li>
                <li>
                  <strong>観覧車:</strong> 正面の向きを R/E
                  キーで選んで配置。ゆっくり回り、夕方と夜は色を変えながら光ります
                </li>
              </ul>
              <h4 class="mb-2">橋脚（スマートスナップ機能）</h4>
              <ul class="mb-3">
                <li><strong>自動候補表示:</strong> 橋脚ツール選択時、配置可能な位置が半透明で表示</li>
                <li><strong>スマートスナップ:</strong> クリック位置に最も近い線路接続点に自動配置</li>
                <li><strong>正確な角度:</strong> 曲線スロープでも線路に垂直な正しい角度で配置</li>
                <li><strong>高さ自動調整:</strong> 線路の高さに応じて橋脚の高さを自動設定</li>
              </ul>
              <h4 class="mb-2">操作方法</h4>
              <ul>
                <li>クリックで配置、配置済みアイテムをクリックで削除</li>
                <li>配置方向の回転は R/E キーで行えます（レール初回配置や景観の向き調整）。</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- 電車・カメラ操作 -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-train</v-icon>
              電車・カメラ操作
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <h4 class="mb-2">運転モード</h4>
              <ul class="mb-3">
                <li>
                  <strong>運転モード:</strong>
                  周回コースが完成すると自動で切り替わります。「走らせる」で発車し、「停止」でなめらかに止まります
                </li>
                <li>
                  <strong>逆向き:</strong>
                  「逆向きにする」を押すと、止まってから反対向きに走ります（最後尾だった車両が先頭になります）
                </li>
                <li><strong>速度調整:</strong> スライダーで電車の速度を0.1倍〜8.0倍に調整</li>
                <li>
                  <strong>昼・夕方・夜:</strong>
                  景色の時間帯を選べます。夕方と夜は、電車の窓・前照灯・尾灯、ビルの窓や看板、駅、街灯、観覧車が光ります（配置とカスタムの間は昼になります）。夜の動きが重いときは、「光のにじみ」をオフにしてください
                </li>
                <li><strong>3両編成:</strong> 両端が先頭車の3両で走行</li>
                <li><strong>スロープ走行:</strong> 坂道では滑らかな高度変化で走行</li>
                <li>
                  <strong>分岐の切り替え:</strong>
                  分岐レールをクリックすると進む向きが切り替わります（灰色の側には進みません）
                </li>
                <li>
                  <strong>駅のとまれ・すすめ:</strong>
                  ホームの上のボタンを押すと切り替わります。「とまれ」の駅に来た列車は、「すすめ」にするまで止まります。ホームのない、間の線路の列車は止まりません
                </li>
                <li><strong>踏切:</strong> 列車が近づくと赤色灯が点滅して遮断機が下り、通り過ぎると上がります</li>
                <li><strong>合流:</strong> 分かれた先の側から入ってきた電車は、向きに関係なくそのまま合流します</li>
              </ul>
              <h4 class="mb-2">列車を持ち上げて移動</h4>
              <ul class="mb-3">
                <li>
                  止まっている列車をドラッグすると、線路の好きな場所に置き直せます。選んでいる列車をクリックするか「持ち上げて移動」を押して、次に線路をクリックしても置けます
                </li>
                <li>スマホでは、持ち上げた後に線路を指でなぞり、離した所に置きます</li>
                <li>
                  <strong>R / 「向きを反対に」:</strong> 置く向きを反対にします。<strong>ESC / 「やめる」:</strong>
                  元の場所に戻します
                </li>
                <li>線路の外や、ほかの列車に近すぎる場所で離すと、元の場所に戻ります。置いた後は止まったままです</li>
              </ul>
              <h4 class="mb-2">複数の列車</h4>
              <ul class="mb-3">
                <li>「列車を足す」を押して線路をクリックすると、列車が増えます（線路の長さに応じて最大6編成）</li>
                <li>
                  速度・停止・逆向き・カメラ・色は、選んでいる列車（矢印の付いた列車）が対象です。列車のボタンか、3D
                  の列車をクリックして選びます
                </li>
                <li>
                  前に列車がいると手前で止まり、空くと自動で走り出します。分岐レールは1編成ずつ通り、先に近づいた列車が優先です
                </li>
                <li>向かい合って止まったら、どちらかを逆向きにするか、止めてから持ち上げてください</li>
              </ul>
              <h4 class="mb-2">カメラモード</h4>
              <ul class="mb-3">
                <li><strong>自由視点（Orbit）:</strong> マウスで自由に視点を回転・移動</li>
                <li><strong>先頭カメラ（Front）:</strong> 電車の先頭に追従、ドラッグで視線微調整</li>
                <li>
                  <strong>車両注視（Follow）:</strong>
                  先頭車両を斜め前の上から追いかける。ドラッグで角度、ホイール（ピンチ）で距離を変えられる
                </li>
              </ul>
              <h4 class="mb-2">カメラモードの特徴</h4>
              <ul class="mb-3">
                <li><strong>自由視点:</strong> 固定視点から全体を俯瞰、レール配置の確認に最適</li>
                <li><strong>先頭カメラ:</strong> 運転士視点で臨場感ある体験、カーブでは自動的に内側を向く</li>
                <li><strong>車両注視:</strong> 変えた角度と距離を保ったまま、カーブでは列車と一緒に回り込む</li>
              </ul>
              <h4 class="mb-2">電車カスタマイズモード</h4>
              <ul>
                <li><strong>色変更:</strong> 車体・屋根・窓・車輪の色をそれぞれ調整</li>
                <li><strong>プリセット:</strong> デフォルト・赤・緑・黄・紫・白の定番カラーリング</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- プリセット -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-palette</v-icon>
              プリセットレイアウト
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <ul>
                <li><strong>オーバル:</strong> 直線＋左カーブで構成される楕円形コース</li>
                <li><strong>S字:</strong> 左右カーブを組み合わせた複雑な周回コース（景観付き）</li>
                <li><strong>スロープ:</strong> 上り・下りスロープと駅・踏切を含む立体コース</li>
                <li><strong>曲線スロープ:</strong> 曲線スロープを含む高度な3D立体レイアウト</li>
                <li>
                  <strong>夜景の街:</strong>
                  曲線スロープを広げた線路と、ビル街・街灯・観覧車（運転モードの「夜」がおすすめ）
                </li>
              </ul>
              <p class="text-medium-emphasis mt-2">※ プリセット選択時は既存のレール・建物がすべて削除されます</p>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <!-- データ管理 -->
          <v-expansion-panel>
            <v-expansion-panel-title>
              <v-icon class="mr-2">mdi-content-save</v-icon>
              データ管理
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <h4 class="mb-2">自動保存</h4>
              <ul class="mb-3">
                <li><strong>自動保存:</strong> レール・建物・列車の変更を1.5秒後に自動保存</li>
                <li><strong>列車:</strong> 色・車両数・速度・場所を保存（復元すると止まった状態になります）</li>
                <li><strong>ページ読み込み時:</strong> 前回のデータを自動で復元</li>
              </ul>
              <h4 class="mb-2">手動保存（2スロット対応）</h4>
              <ul class="mb-3">
                <li><strong>保存1/保存2:</strong> 異なるレイアウトを2つまで手動保存</li>
                <li><strong>保存情報表示:</strong> 保存日時、タイトル、アイテム数を確認可能</li>
                <li><strong>上書き確認:</strong> 既存データがある場合は確認ダイアログで安全に保存</li>
              </ul>
              <h4 class="mb-2">データの安全性</h4>
              <ul>
                <li>すべてのデータはブラウザのローカルストレージに保存</li>
                <li>外部サーバーへの送信は一切なし、プライバシー安全</li>
                <li>ブラウザのデータ削除時のみデータが失われます</li>
              </ul>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn color="primary" text @click="model = false"> 閉じる </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();

const model = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v),
});
</script>
