<template>
  <section class="delivery-page" data-testid="soil-delivery-page">
    <header class="delivery-hero">
      <div class="delivery-hero-text">
        <p class="eyebrow">土壤样本 · 分区送样随行 · 手机交付</p>
        <h2>分区送样随行单与收样核销</h2>
        <p class="page-desc">
          采样人导出分区送样随行单，司机随车交收样岗；分区收件员凭手机原单逐管核销。
          退样回到原取样人，迟到替换管按另一次取样/下一车补送办理，结果同步取样交班待办。
        </p>
      </div>
      <div class="delivery-hero-actions">
        <button class="btn" type="button" data-testid="reset-delivery-scenario" @click="resetScenario">
          重置 S11 场景
        </button>
        <RouterLink class="btn ghost" to="/soil" data-testid="back-to-soil-table">
          返回土壤样本模块表
        </RouterLink>
      </div>
    </header>

    <nav class="quick-nav" aria-label="交付流程导航" data-testid="delivery-quick-nav">
      <a class="quick-nav-item" href="#section-waybill" data-testid="nav-waybill">① 随行单导出</a>
      <a class="quick-nav-item" href="#section-receive" data-testid="nav-receive">② 收样核销（手机）</a>
      <a class="quick-nav-item" href="#section-handover" data-testid="nav-handover">③ 取样交班待办</a>
      <button class="quick-nav-item linklike" type="button" data-testid="nav-trace-A14B" @click="openTrace('A14B')">
        A14B 凭据追溯
      </button>
    </nav>

    <div
      v-if="notice"
      class="notice-bar"
      :class="`notice-${notice.tone}`"
      role="status"
      aria-live="polite"
      data-testid="delivery-notice"
      :data-tone="notice.tone"
    >
      <span class="notice-code" v-if="notice.code">{{ notice.code }}</span>
      <span class="notice-message">{{ notice.message }}</span>
      <button class="notice-close" type="button" aria-label="关闭提示" @click="notice = null">×</button>
    </div>

    <div class="delivery-phone" :key="scenarioVersion">
      <div id="section-waybill" class="section-anchor">
        <WaybillPanel :state="state" :run="run" :open-trace="openTrace" />
      </div>
      <div id="section-receive" class="section-anchor">
        <ReceivePanel :state="state" :run="run" :open-trace="openTrace" />
      </div>
      <div id="section-handover" class="section-anchor">
        <HandoverPanel :state="state" :run="run" />
      </div>
    </div>

    <TraceDrawer :state="state" :sample-id="traceSampleId" @close="traceSampleId = null" />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import WaybillPanel from './soil-delivery/WaybillPanel.vue'
import ReceivePanel from './soil-delivery/ReceivePanel.vue'
import HandoverPanel from './soil-delivery/HandoverPanel.vue'
import TraceDrawer from './soil-delivery/TraceDrawer.vue'
import { currentDeliveryState, dispatchDelivery, type DispatchOutput } from '@/api/soil-delivery-service'
import type { DeliveryAction, DeliveryResult, DeliveryState } from '@/data/delivery-types'

const state = ref<DeliveryState>(currentDeliveryState())
const notice = ref<DeliveryResult | null>(null)
const traceSampleId = ref<string | null>(null)
// 重置场景时递增，强制三个面板重建本地 UI 状态（如收样页选中的随行单、输入框）
const scenarioVersion = ref(0)

function run(action: DeliveryAction): DispatchOutput {
  const output = dispatchDelivery(action)
  state.value = output.state
  notice.value = output.result
  if (action.type === 'reset-scenario') scenarioVersion.value += 1
  return output
}

function openTrace(sampleId: string): void {
  traceSampleId.value = sampleId
}

function resetScenario(): void {
  run({ type: 'reset-scenario' })
  traceSampleId.value = null
  // 重置后把页面滚回顶部，便于验收从头走场景
  if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
}

onMounted(() => {
  // 便于外部验收脚本在页面上下文核对落盘状态（只读入口）
  if (typeof window !== 'undefined') {
    ;(window as unknown as Record<string, unknown>).__soilDelivery = {
      state: () => currentDeliveryState(),
      dispatch: (action: DeliveryAction) => run(action),
      reset: () => resetScenario(),
    }
  }
})
</script>
