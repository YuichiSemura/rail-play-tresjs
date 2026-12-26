import { createApp } from "vue";
import { createPinia } from "pinia";
// vuetify/styles はコンポーネントより先に読み込む（CSS レイヤーの宣言順が逆転するとリセットが勝ってしまう）
import "vuetify/styles";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";
import "@mdi/font/css/materialdesignicons.css";
import "./styles/ui.css";

import App from "./App.vue";

const vuetify = createVuetify({
  components,
  directives,
  // 入力部品の下に残るメッセージ用の余白をなくし、高さを揃える
  defaults: {
    VTextField: { density: "compact", variant: "outlined", hideDetails: true },
    VSwitch: { density: "compact", hideDetails: true },
    VSlider: { density: "compact", hideDetails: true },
    // 開いたときに見出しの高さが変わらないようにする
    VExpansionPanels: { static: true },
  },
  theme: {
    defaultTheme: "light",
  },
});

const app = createApp(App);
app.use(createPinia());
app.use(vuetify);
app.mount("#app");
