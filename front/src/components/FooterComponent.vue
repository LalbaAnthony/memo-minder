<template>
  <footer class="relative bottom-0 w-full">
    <p class="text-center text-gray-light text-sm p-4">{{ VITE_APP_NAME }} - {{ VITE_APP_VERSION }}<br>Made by
      <a :href="VITE_APP_AUTHOR_URL" target="_blank" class="text-gray-light underline">{{ VITE_APP_AUTHOR_NAME }}</a> with &#10084;
    </p>
  </footer>
</template>

<script setup>
import { VITE_APP_NAME } from '@/config';
import { VITE_APP_VERSION } from '@/config';
import { VITE_APP_AUTHOR_NAME, VITE_APP_AUTHOR_URL } from '@/config';
</script>