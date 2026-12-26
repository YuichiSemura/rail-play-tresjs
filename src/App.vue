<template>
  <v-app>
    <v-main>
      <!-- サイドバー表示切替ボタン（スマホでは、画面の下のつまみで開閉する） -->
      <v-btn class="sidebar-toggle-btn" icon color="primary" @click="sidebarOpen = !sidebarOpen">
        <v-icon>{{ sidebarOpen ? "mdi-close" : "mdi-menu" }}</v-icon>
      </v-btn>

      <RailPlayGame v-model:sidebar-open="sidebarOpen" />
    </v-main>
  </v-app>
</template>

<script setup lang="ts">
import { ref } from "vue";
import RailPlayGame from "./components/RailPlayGame.vue";

const sidebarOpen = ref(true);
</script>

<style>
/* Vuetify 4 で廃止された v3 のリセット（全要素の margin / padding を 0）を、リセット用レイヤーに補う */
@layer vuetify-core.reset {
  * {
    margin: 0;
    padding: 0;
  }
}
</style>

<style scoped>
.sidebar-toggle-btn {
  position: fixed;
  top: 12px;
  left: 12px;
  z-index: 50; /* サイドバー本体より低く、シーンより高く */
  background: rgba(25, 118, 210, 0.9) !important;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
}

@media (max-width: 767.98px) {
  .sidebar-toggle-btn {
    display: none;
  }
}
</style>
