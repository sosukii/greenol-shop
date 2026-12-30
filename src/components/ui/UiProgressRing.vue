<script setup lang="ts">
/** Круг, который заполняется один раз за `duration` миллисекунд */
defineProps<{ duration: number; size?: number }>()

const classes = {
  root: '-rotate-90',
  track: 'stroke-slate-200',
  bar: 'ring-bar stroke-brand-600',
}
</script>

<template>
  <svg :class="classes.root" :width="size ?? 44" :height="size ?? 44" viewBox="0 0 44 44" fill="none" stroke-width="4" aria-hidden="true">
    <circle :class="classes.track" cx="22" cy="22" r="18" />
    <circle :class="classes.bar" cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="100" stroke-linecap="round" :style="{ animationDuration: `${duration}ms` }" />
  </svg>
</template>

<style scoped>
.ring-bar {
  animation: ring-fill linear forwards;
}
@keyframes ring-fill {
  from { stroke-dashoffset: 100; }
  to { stroke-dashoffset: 0; }
}
</style>
