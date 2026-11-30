<template>
  <div class="space-y-4">
    <!-- Map Container -->
    <div class="relative w-full overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800 p-2">
      <!-- Tooltip Overlay -->
      <div 
        v-if="hoveredCountry" 
        class="absolute top-3 left-3 z-10 pointer-events-none bg-slate-900/90 text-white backdrop-blur-md px-3 py-1.5 rounded-xl shadow-lg border border-white/10 text-xs font-sans animate-in fade-in duration-150"
      >
        <span class="font-bold">{{ hoveredCountry.name }}</span>
        <span class="opacity-60 ml-2">({{ hoveredCountry.code }}):</span>
        <span class="font-extrabold text-primary ml-1">{{ hoveredCountry.count }} views</span>
        <span class="opacity-40 text-[10px] ml-1">({{ getShare(hoveredCountry.count) }}%)</span>
      </div>

      <!-- SVG Map -->
      <svg
        viewBox="0 0 2000 1001"
        class="w-full h-auto max-h-[380px] select-none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <!-- Ocean Background -->
        <rect width="2000" height="1001" fill="transparent" />

        <!-- Country Polygons -->
        <g class="country-paths cursor-pointer">
          <path
            v-for="country in worldCountries"
            :key="country.id"
            :d="country.d"
            :fill="getCountryFill(country.id)"
            class="transition-colors duration-200 stroke-slate-200 dark:stroke-slate-800"
            stroke-width="0.75"
            @mouseenter="onHover(country)"
            @mouseleave="onLeave"
          />
        </g>
      </svg>
    </div>

    <!-- Legend and Ranking -->
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pt-2">
      <!-- Gradient Scale Legend -->
      <div class="flex items-center gap-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
        <span>0</span>
        <div class="flex h-2.5 rounded-full overflow-hidden w-28 border border-slate-200 dark:border-slate-700">
          <div class="flex-1 bg-slate-200 dark:bg-slate-800"></div>
          <div class="flex-1 bg-indigo-300"></div>
          <div class="flex-1 bg-indigo-500"></div>
          <div class="flex-1 bg-indigo-700"></div>
          <div class="flex-1 bg-indigo-900"></div>
        </div>
        <span>{{ maxViews }} views</span>
      </div>

      <!-- Top Visitor Origins Tags -->
      <div class="flex flex-wrap items-center gap-2">
        <span 
          v-for="item in topCountries" 
          :key="item.code" 
          class="badge badge-sm font-mono text-[10px] font-bold px-2 py-1 gap-1.5"
          :class="item.count > 0 ? 'bg-indigo-500/10 text-indigo-500 border border-indigo-500/20' : 'badge-ghost'"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-primary"></span>
          <span>{{ item.name }}:</span>
          <span class="font-extrabold">{{ item.count }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from "vue";
import { WORLD_COUNTRIES } from "./world-paths.js";

const props = defineProps<{
  data: Record<string, number>;
  totalViews: number;
}>();

const worldCountries = WORLD_COUNTRIES;

const hoveredCountry = ref<{ code: string; name: string; count: number } | null>(null);

const maxViews = computed(() => {
  const vals = Object.values(props.data || {});
  if (vals.length === 0) return 1;
  return Math.max(...vals, 1);
});

const getCountryFill = (code: string) => {
  const count = props.data?.[code] || 0;
  if (!count) {
    return "var(--map-empty-fill, #e2e8f0)";
  }
  const ratio = Math.min(count / maxViews.value, 1);
  if (ratio > 0.75) return "#3730a3"; // deep indigo
  if (ratio > 0.5) return "#4f46e5";
  if (ratio > 0.25) return "#6366f1";
  return "#818cf8";
};

const getShare = (count: number) => {
  if (!props.totalViews) return 0;
  return Math.round((count / props.totalViews) * 100);
};

const onHover = (country: { id: string; name: string }) => {
  hoveredCountry.value = {
    code: country.id,
    name: country.name,
    count: props.data?.[country.id] || 0,
  };
};

const onLeave = () => {
  hoveredCountry.value = null;
};

const topCountries = computed(() => {
  const list = Object.entries(props.data || {}).map(([code, count]) => {
    const match = WORLD_COUNTRIES.find(c => c.id.toUpperCase() === code.toUpperCase());
    return {
      code,
      name: match ? match.name : code,
      count
    };
  });
  list.sort((a, b) => b.count - a.count);
  return list.slice(0, 5);
});
</script>

<style scoped>
:root {
  --map-empty-fill: #e2e8f0;
}
:global(.dark) :root, :global([data-theme="dark"]) {
  --map-empty-fill: #1e293b;
}

.country-paths path:hover {
  filter: brightness(1.15);
  stroke: #ffffff;
  stroke-width: 1.5px;
}
</style>
