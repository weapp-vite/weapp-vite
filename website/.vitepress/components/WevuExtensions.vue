<script setup lang="ts">
import { withBase } from 'vitepress'
import { computed, ref } from 'vue'
import ExtensionVisual from './wevu/ExtensionVisual.vue'

const props = defineProps<{ demo?: 'echarts' | 'pixijs' | 'a2ui' | 'bloub' }>()
const entries = [
  { name: 'echarts', title: '数据图表', hint: '按需加载', label: '切换访问量数据', choices: ['本周', '上周'] },
  { name: 'pixijs', title: '交互画布', hint: '2D / 3D', label: '拖动角色或使用方向键', choices: [] },
  { name: 'a2ui', title: '协议驱动界面', hint: '实验', label: '更新订单状态', choices: ['等待发货', '运输中', '已签收'] },
  { name: 'bloub', title: '动态头像', hint: '18 种角色', label: '切换头像状态', choices: ['待机', '思考', '回复'] },
] as const

const active = computed(() => entries.find(entry => entry.name === props.demo))
const selected = ref<number>()
const origin = { x: 154, y: 88 }
const point = ref(origin)
</script>

<template>
  <section v-if="active" class="demo" :aria-label="active.label">
    <ExtensionVisual v-model:point="point" :name="active.name" :selection="selected" />
    <div class="controls">
      <span>{{ active.label }}</span>
      <button v-if="active.name === 'pixijs'" type="button" @click="point = origin">
        复位
      </button>
      <div v-else role="group" :aria-label="active.label">
        <button v-for="(choice, index) in active.choices" :key="choice" type="button" :aria-pressed="(selected ?? 0) === index" @click="selected = index">
          {{ choice }}
        </button>
      </div>
    </div>
  </section>
  <nav v-else class="gallery" aria-label="Wevu 扩展包示例">
    <a v-for="entry in entries" :key="entry.name" :href="withBase(`/packages/wevu-${entry.name}.html`)">
      <ExtensionVisual :name="entry.name" compact :selection="entry.name === 'a2ui' ? 1 : 0" />
      <div class="caption">
        <div>
          <strong>{{ entry.title }}</strong>
          <small>@wevu/{{ entry.name }}</small>
        </div>
        <span class="hint">{{ entry.hint }}</span>
        <span aria-hidden="true">→</span>
      </div>
    </a>
  </nav>
</template>

<style scoped>
.gallery,
.demo {
  margin: 20px 0 28px;
}

.demo {
  display: flex;
  flex-direction: column;
}

.gallery {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.demo,
.gallery a {
  overflow: hidden;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
}

.gallery > a:any-link {
  color: var(--vp-c-brand-1);
  text-decoration: none;
  transition: transform 160ms, border-color 160ms;
}

.gallery a:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-3px);
}

.caption,
.controls {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 16px;
  line-height: 1.5;
}

.caption div {
  margin-right: auto;
}

.caption strong {
  font-size: 17px;
  color: var(--vp-c-text-1);
}

.caption small {
  display: block;
  margin-top: 3px;
  font: 13px var(--vp-font-family-mono);
  color: var(--vp-c-text-2);
}

.hint {
  font-size: 12px;
  color: var(--vp-c-text-2);
}

.controls {
  flex-wrap: wrap;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 600;
}

.controls div {
  display: flex;
  gap: 2px;
  padding: 3px;
  background: var(--vp-c-bg-alt);
  border-radius: 10px;
}

.controls button {
  padding: 6px 12px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  border-radius: 8px;
}

.controls > button,
.controls button[aria-pressed='true'] {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.controls button:focus-visible,
.gallery a:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .gallery {
    gap: 10px;
  }

  .caption {
    gap: 2px;
    padding: 10px;
  }

  .caption strong {
    font-size: 14px;
  }

  .caption small {
    font-size: 11px;
  }

  .hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gallery a:hover {
    transform: none;
  }
}
</style>
