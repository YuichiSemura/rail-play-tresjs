import { createApp } from "vue";
import { createPinia } from "pinia";
// vuetify/styles はコンポーネントより先に読み込む（CSS レイヤーの宣言順が逆転するとリセットが勝ってしまう）
import "vuetify/styles";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";
import "@mdi/font/css/materialdesignicons.css";

import App from "./App.vue";

const vuetify = createVuetify({
  components,
  directives,
  theme: {
    defaultTheme: "light",
  },
});

const app = createApp(App);
app.use(createPinia());
app.use(vuetify);
app.mount("#app");
