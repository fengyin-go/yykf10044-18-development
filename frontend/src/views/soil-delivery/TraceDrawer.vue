<template>
  <Teleport to="body">
    <div
      v-if="sample"
      class="drawer-backdrop"
      data-testid="trace-drawer"
      @click.self="emit('close')"
    >
      <aside class="trace-drawer" role="dialog" aria-label="样本凭据追溯">
        <header class="drawer-head">
          <div>
            <h3>样本凭据追溯 · {{ sample.sampleId }}</h3>
            <p class="muted">{{ sample.zone }} · 深度 {{ sample.depth }} · 取样人 {{ sample.sampler }}</p>
          </div>
          <button class="btn ghost" data-testid="close-trace" type="button" @click="emit('close')">
            关闭
          </button>
        </header>

        <div class="trace-stage-row">
          <span class="badge" :data-testid="`trace-stage-${sample.sampleId}`">{{ sample.stage }}</span>
          <span class="badge" :class="sample.tubeQuality === '合格' ? 'badge-ok' : 'badge-warn'">
            检测管 {{ sample.tubeNo }} · 管况{{ sample.tubeQuality }}
          </span>
        </div>

        <dl class="trace-grid" data-testid="trace-summary">
          <dt>来源取样</dt>
          <dd>{{ sample.sourceRunName }}（{{ sample.sourceRun }}）</dd>
          <dt>替换关系</dt>
          <dd v-if="sample.replacementOf">{{ sample.sampleId }} 替换 {{ sample.replacementOf }}</dd>
          <dd v-else>—</dd>
          <dt>当下送样车次</dt>
          <dd data-testid="trace-current-trip">
            <template v-if="sample.currentTripId">
              {{ tripName(sample.currentTripId) }}（{{ sample.currentTripId }}）
              <br />随行单：{{ sample.currentWaybillId }}
            </template>
            <template v-else>
              尚未编入正式送样随行单（临时随车，不得凭第1车原单核销）
            </template>
          </dd>
          <dt>实物回交</dt>
          <dd v-if="sample.returnedToSamplerAt">
            退样已于 {{ sample.returnedToSamplerAt }} 交回 {{ sample.sampler }}
          </dd>
          <dd v-else>—</dd>
        </dl>

        <section v-if="sample.rejection" class="trace-block trace-rejection" data-testid="trace-rejection">
          <h4>退样记录（换管后仍可复查 A14 当时为何退）</h4>
          <p class="mono small">报告号 {{ sample.rejection.reportId }} · 补报时间 {{ sample.rejection.reportedAt }}
            <template v-if="sample.rejection.syncedAt"> · 同步时间 {{ sample.rejection.syncedAt }}</template>
          </p>
          <p data-testid="rejection-reason" class="rejection-reason">{{ sample.rejection.reason }}</p>
        </section>

        <section v-if="sample.receipt" class="trace-block trace-receipt" data-testid="trace-receipt">
          <h4>收样核销凭据</h4>
          <p data-testid="receipt-credential" class="credential-line">
            {{ sample.receipt.id }} · {{ sample.receipt.kind }} · 收件员 {{ sample.receipt.receiver }} ·
            {{ sample.receipt.receivedAt }}（{{ sample.receipt.zone }} {{ sample.receipt.depth }}）
          </p>
        </section>

        <section v-if="sample.admit" class="trace-block trace-admit" data-testid="trace-admit">
          <h4>检测准入凭据</h4>
          <p data-testid="admit-credential" class="credential-line admit">
            <strong>{{ sample.admit.id }}</strong> · 签发 {{ sample.admit.issuedAt }}
            <br />{{ sample.admit.statement }}
          </p>
        </section>

        <section class="trace-timeline">
          <h4>完整流向时间线</h4>
          <ol class="timeline-list">
            <li
              v-for="event in events"
              :key="event.id"
              class="timeline-item"
              :data-testid="`trace-event-${event.id}`"
            >
              <span class="timeline-time">{{ event.at }}</span>
              <span class="timeline-type">{{ event.type }}</span>
              <span class="timeline-text">{{ event.text }}</span>
            </li>
          </ol>
          <p v-if="!events.length" class="muted">暂无流转事件。</p>
        </section>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { eventsForSample } from '@/domain/soil-delivery'
import type { DeliveryState } from '@/data/delivery-types'

const props = defineProps<{
  state: DeliveryState
  sampleId: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const sample = computed(() => (props.sampleId ? props.state.samples[props.sampleId] ?? null : null))
const events = computed(() => (props.sampleId ? eventsForSample(props.state, props.sampleId) : []))

function tripName(tripId: string): string {
  return props.state.trips.find((trip) => trip.id === tripId)?.name ?? tripId
}
</script>
