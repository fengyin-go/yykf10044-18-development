<template>
  <section class="panel" data-testid="waybill-panel">
    <div class="panel-title">
      <div>
        <h3>① 分区送样随行单 · 采样/司机导出</h3>
        <p class="muted">
          跑采样的人导出送样清单后，带着分区送样随行单交到收样岗；车上用过的随行单保留实际装车的样本号和深度，冻结不改。
        </p>
      </div>
    </div>

    <div class="desk-scope" data-testid="desk-scope">
      <div>
        <span class="scope-label">接收岗当下实际允许核收</span>
        <strong data-testid="desk-allowed-trip">
          {{ deskTrip?.name ?? state.desk.currentTripId }}（{{ state.desk.currentTripId }}）
        </strong>
      </div>
      <div class="scope-waybill">
        对应原文件/纸单：<span class="mono" data-testid="desk-current-waybill">{{ state.desk.currentWaybillId }}</span>
      </div>
      <p class="scope-note">{{ state.desk.allowedNote }}</p>
    </div>

    <article
      v-for="trip in state.trips"
      :key="trip.id"
      class="trip-card"
      :data-testid="`trip-${trip.id}`"
      :data-trip-status="trip.status"
    >
      <header class="trip-head">
        <div class="trip-title">
          <h4>{{ trip.name }}</h4>
          <span class="mono small">{{ trip.id }}</span>
          <span class="badge" :class="trip.atDesk ? 'badge-ok' : 'badge-muted'" data-testid="trip-status">
            {{ trip.status }}
          </span>
        </div>
      </header>
      <dl class="trip-meta">
        <dt>分区范围</dt><dd>{{ trip.zoneScope }}</dd>
        <dt>车辆 / 司机</dt><dd>{{ trip.vehicle }} / {{ trip.driver }}</dd>
        <dt>计划时间</dt><dd>{{ trip.plannedAt }}</dd>
        <dt>发车 / 到站</dt>
        <dd>
          {{ trip.departedAt || '未发车' }}<template v-if="trip.arrivedAt"> ｜ 到站 {{ trip.arrivedAt }}</template>
        </dd>
        <dt>收样岗权限</dt>
        <dd :data-testid="`trip-desk-${trip.id}`">
          {{ trip.atDesk ? '已到站，可凭本车随行单核销' : '未到站，接收岗当下不允许凭本车单核销' }}
        </dd>
      </dl>

      <div
        v-for="wb in waybillsOf(trip.id)"
        :key="wb.id"
        class="waybill-block"
        :data-testid="`waybill-${wb.id}`"
      >
        <div class="waybill-toolbar">
          <div class="waybill-name">
            <strong>{{ wb.kind }}</strong>
            <span class="mono">{{ wb.id }}</span>
            <span class="muted small">累计导出 {{ wb.exportCount }} 次</span>
          </div>
          <div class="waybill-buttons">
            <button
              class="btn primary"
              type="button"
              :data-testid="`export-waybill-txt-${wb.id}`"
              @click="exportFile(wb, 'txt')"
            >
              导出送样清单（下载随行单文件）
            </button>
            <button
              class="btn"
              type="button"
              :data-testid="`export-waybill-csv-${wb.id}`"
              @click="exportFile(wb, 'csv')"
            >
              下载明细 CSV
            </button>
            <button
              class="btn ghost"
              type="button"
              :data-testid="`toggle-paper-${wb.id}`"
              @click="togglePaper(wb.id)"
            >
              {{ isPaperOpen(wb.id) ? '收起纸面单' : '查看纸面随行单' }}
            </button>
          </div>
        </div>

        <div
          v-if="isPaperOpen(wb.id)"
          class="paper-waybill"
          :data-testid="`waybill-paper-${wb.id}`"
        >
          <div class="paper-title">分区送样随行单</div>
          <p class="paper-sub">{{ wb.title }} · {{ wb.kind }} · {{ wb.id }}</p>
          <table class="paper-table">
            <thead>
              <tr>
                <th>分区</th><th>样本号</th><th>采样深度</th><th>检测管号</th>
                <th>取样人员</th><th>装车时间</th><th>核收状态</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="line in wb.lines"
                :key="line.sampleId"
                :data-testid="`manifest-line-${wb.id}-${line.sampleId}`"
              >
                <td>{{ line.zone }}</td>
                <td><strong>{{ line.sampleId }}</strong></td>
                <td data-testid="manifest-depth">{{ line.depth }}</td>
                <td class="mono">{{ line.tubeNo }}</td>
                <td>{{ line.sampler }}</td>
                <td class="small">{{ line.loadedAt }}</td>
                <td>
                  <span class="badge" :class="lineStatusClass(line.lineStatus)">{{ line.lineStatus }}</span>
                  <span v-if="line.receiptId" class="mono small block">{{ line.receiptId }}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p class="paper-foot" data-testid="paper-freeze">
            装车冻结：本单保留实际装车的样本号和深度 ——
            {{ wb.lines.map((line) => `${line.sampleId} ${line.depth}`).join('、') }}。
            未列入本单的管号（如另一次取样的替换管 A14B）不得凭本单核销。
          </p>
        </div>
      </div>

      <div
        v-if="!waybillsOf(trip.id).length && trip.isSupplement"
        class="supplement-cta"
        data-testid="supplement-cta"
      >
        <p>
          第2车（下一车）补送单尚未生成。A14B 是司机从另一次取样顺路取到的刚补采替换管，
          现临时随第1车携带但不在原单上。请先办理迟到替换管，再把 A14B 编入下一车补送。
        </p>
        <div class="cta-row">
          <button
            class="btn"
            type="button"
            data-testid="handle-replacement-A14B-trip"
            @click="run({ type: 'handle-replacement', sampleId: 'A14B' })"
          >
            办理迟到替换管 A14B（同步交班）
          </button>
          <button
            class="btn primary"
            type="button"
            data-testid="prepare-supplement-A14B-trip"
            @click="run({ type: 'prepare-supplement', sampleId: 'A14B' })"
          >
            将 A14B 跟下一车补送 · 生成补送随行单
          </button>
        </div>
      </div>
    </article>

    <section class="evidence-board" data-testid="evidence-board">
      <h3>样本流向与凭据（每管都有明确去向）</h3>
      <div class="evidence-grid">
        <article
          v-for="sample in sampleList"
          :key="sample.sampleId"
          class="evidence-card"
          :data-testid="`sample-evidence-${sample.sampleId}`"
        >
          <header class="evidence-head">
            <strong class="evidence-id">{{ sample.sampleId }}</strong>
            <span class="zone-tag">{{ sample.zone }} · {{ sample.depth }}</span>
            <span class="badge" :class="stageClass(sample.stage)" data-testid="evidence-stage">
              {{ sample.stage }}
            </span>
          </header>
          <dl class="evidence-dl">
            <dt>取样人员</dt><dd>{{ sample.sampler }}</dd>
            <dt>来源取样</dt>
            <dd>
              {{ sample.sourceRunName }}（<span class="mono">{{ sample.sourceRun }}</span>）
              <template v-if="sample.replacementOf"> · 替换 {{ sample.replacementOf }}</template>
            </dd>
            <dt>当下送样</dt>
            <dd data-testid="evidence-trip">
              <template v-if="sample.currentTripId">
                {{ tripName(sample.currentTripId) }}（<span class="mono">{{ sample.currentTripId }}</span>）
                ／ <span class="mono">{{ sample.currentWaybillId }}</span>
              </template>
              <template v-else>
                <span class="warn-text">未编入正式送样单，临时随车；不得凭第1车原单核销</span>
              </template>
            </dd>
            <dt>检测管</dt><dd class="mono">{{ sample.tubeNo }} · 管况{{ sample.tubeQuality }}</dd>
            <dt>退样</dt>
            <dd v-if="sample.rejection" data-testid="evidence-rejection" class="rejection-text">
              {{ sample.rejection.reportId }}：{{ sample.rejection.reason }}
            </dd>
            <dd v-else>—</dd>
            <dt>收样凭据</dt>
            <dd v-if="sample.receipt" class="mono small" data-testid="evidence-receipt">
              {{ sample.receipt.id }} · {{ sample.receipt.receivedAt }} · {{ sample.receipt.receiver }}
            </dd>
            <dd v-else>—</dd>
            <dt>检测准入</dt>
            <dd data-testid="evidence-admit">
              <span v-if="sample.admit" class="admit-text">
                <strong>{{ sample.admit.id }}</strong>：实际合格管，可进入检测
              </span>
              <span v-else class="muted">尚未取得检测准入凭据</span>
            </dd>
          </dl>
          <div class="evidence-actions">
            <button class="link" type="button" :data-testid="`trace-${sample.sampleId}`" @click="openTrace(sample.sampleId)">
              查看完整流向 / 复查退样原因
            </button>
            <template v-if="sample.sampleId === 'A14B' && !sample.currentWaybillId">
              <button
                class="link"
                type="button"
                data-testid="handle-replacement-A14B-evidence"
                @click="run({ type: 'handle-replacement', sampleId: 'A14B' })"
              >
                办理替换
              </button>
              <button
                class="link primary-link"
                type="button"
                data-testid="prepare-supplement-A14B-evidence"
                @click="run({ type: 'prepare-supplement', sampleId: 'A14B' })"
              >
                编入下一车补送
              </button>
            </template>
          </div>
        </article>
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import { downloadWaybillFile, type DispatchOutput } from '@/api/soil-delivery-service'
import type { DeliveryAction, DeliveryState, Waybill } from '@/data/delivery-types'
import { deskTrip as findDeskTrip } from '@/domain/soil-delivery'

const props = defineProps<{
  state: DeliveryState
  run: (action: DeliveryAction) => DispatchOutput
  openTrace: (sampleId: string) => void
}>()

const paperOpen = reactive<Record<string, boolean>>({ 'WB-20261202-01': true })

const deskTrip = computed(() => findDeskTrip(props.state))
const sampleList = computed(() => ['A14', 'B11', 'A14B'].map((id) => props.state.samples[id]).filter(Boolean))

function waybillsOf(tripId: string): Waybill[] {
  return props.state.waybills.filter((wb) => wb.tripId === tripId)
}

function tripName(tripId: string): string {
  return props.state.trips.find((trip) => trip.id === tripId)?.name ?? tripId
}

function togglePaper(wbId: string): void {
  paperOpen[wbId] = !isPaperOpen(wbId)
}

function isPaperOpen(wbId: string): boolean {
  // 新生成的随行单默认展开纸面单，方便直接核对；用户可手动收起
  return paperOpen[wbId] !== false
}

function exportFile(wb: Waybill, format: 'txt' | 'csv'): void {
  const out = props.run({ type: 'record-export', waybillId: wb.id, format })
  const fresh = out.state.waybills.find((item) => item.id === wb.id) ?? wb
  downloadWaybillFile(out.state, fresh, format)
}

function lineStatusClass(status: string): string {
  if (status === '已核收') return 'badge-ok'
  if (status === '退样') return 'badge-danger'
  return 'badge-warn'
}

function stageClass(stage: string): string {
  if (stage === '检测准入' || stage === '已核收' || stage === '退样已退回取样人') return 'badge-ok'
  if (stage === '已退样') return 'badge-danger'
  if (stage.includes('待')) return 'badge-warn'
  return 'badge-muted'
}
</script>
