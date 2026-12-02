<template>
  <section class="panel receive-panel" data-testid="receive-panel">
    <div class="panel-title">
      <div>
        <h3>② 收样核销 · 收样岗手机交付</h3>
        <p class="muted">
          分区收件员用分区送样随行单核收：打开手机上的原文件逐行核销；录入不在单上的管号会被规则拦截并留痕。
        </p>
      </div>
      <div class="phone-tag" data-testid="phone-tag">手机交付 · {{ state.desk.receiver }} 在岗</div>
    </div>

    <div class="desk-banner" data-testid="receive-desk-banner">
      <div class="desk-banner-line">
        <span class="scope-label">接收岗当下实际允许核收的送样</span>
        <strong data-testid="receive-active-trip">
          {{ deskTrip?.name ?? state.desk.currentTripId }}（{{ state.desk.currentTripId }}）
        </strong>
      </div>
      <p class="desk-banner-waybill">
        当前手机原文件 / 纸单：<span class="mono" data-testid="receive-active-waybill">{{ state.desk.currentWaybillId }}</span>
      </p>
      <p class="scope-note">{{ state.desk.allowedNote }}</p>
    </div>

    <div class="lab-inbox" data-testid="lab-inbox">
      <h4>
        实验室补报收件箱
        <span class="count-pill" data-testid="lab-pending-count">{{ pendingReports.length }} 条待同步</span>
      </h4>
      <article
        v-for="report in state.labReports"
        :key="report.id"
        class="lab-report-card"
        :data-testid="`lab-report-${report.id}`"
      >
        <div class="lab-report-head">
          <strong>{{ report.sampleId }} · 退样补报</strong>
          <span class="badge" :class="report.status === '待同步' ? 'badge-danger' : 'badge-ok'"
            :data-testid="`lab-status-${report.id}`"
          >
            {{ report.status }}
          </span>
        </div>
        <p class="small muted">{{ report.id }} · {{ report.from }} · {{ report.reportedAt }}</p>
        <p class="rejection-reason" data-testid="lab-reason">{{ report.reason }}</p>
        <button
          v-if="report.status === '待同步'"
          class="btn"
          type="button"
          :data-testid="`sync-lab-${report.id}`"
          @click="run({ type: 'sync-lab', reportId: report.id })"
        >
          同步退样到随行单
        </button>
      </article>
    </div>

    <div class="wb-switch" data-testid="waybill-switch">
      <span class="muted small">选择手机上的随行文件：</span>
      <button
        v-for="wb in state.waybills"
        :key="wb.id"
        type="button"
        class="chip"
        :class="{ active: selectedWbId === wb.id }"
        :data-testid="`select-waybill-${wb.id}`"
        @click="selectedWbId = wb.id"
      >
        {{ wb.id }} · {{ wb.kind }}（{{ wb.lines.length }} 管）
      </button>
    </div>

    <article
      v-if="selectedWb"
      class="receive-sheet"
      :data-testid="`receive-sheet-${selectedWb.id}`"
    >
      <header class="receive-sheet-head">
        <h4>{{ selectedWb.kind }} {{ selectedWb.id }}</h4>
        <span class="muted small">{{ selectedTrip?.name }}（{{ selectedWb.tripId }}）</span>
        <span class="badge" :class="selectedTrip?.atDesk ? 'badge-ok' : 'badge-warn'" data-testid="sheet-trip-desk">
          {{ selectedTrip?.atDesk ? '车次已到站 · 可核销' : '车次未到站 · 暂不可核销' }}
        </span>
      </header>

      <div class="table-scroll">
        <table class="data-table receive-table">
          <thead>
            <tr><th>分区 / 深度</th><th>样本号 / 管号</th><th>取样人</th><th>核收状态</th><th>核销操作</th></tr>
          </thead>
          <tbody>
            <tr
              v-for="line in selectedWb.lines"
              :key="line.sampleId"
              :data-testid="`receive-line-row-${line.sampleId}`"
            >
              <td>
                {{ line.zone }}<br /><span class="small muted">{{ line.depth }}</span>
              </td>
              <td>
                <strong data-testid="receive-line-sample">{{ line.sampleId }}</strong>
                <br /><span class="mono small">{{ line.tubeNo }}</span>
              </td>
              <td>{{ line.sampler }}</td>
              <td>
                <span class="badge" :class="lineStatusClass(line.lineStatus)" data-testid="receive-line-status">
                  {{ line.lineStatus }}
                </span>
                <span v-if="line.receiptId" class="mono small block" data-testid="receive-line-receipt">
                  {{ line.receiptId }}
                </span>
              </td>
              <td class="row-actions">
                <button
                  v-if="line.lineStatus === '待核收'"
                  class="btn primary"
                  type="button"
                  :data-testid="`receive-line-${line.sampleId}`"
                  @click="run({ type: 'receive-line', waybillId: selectedWb.id, sampleId: line.sampleId })"
                >
                  核收 {{ line.sampleId }}
                </button>
                <button
                  v-else
                  class="link"
                  type="button"
                  :data-testid="`trace-line-${line.sampleId}`"
                  @click="openTrace(line.sampleId)"
                >
                  查看凭据 / 退样原因
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="selectedTrip && !selectedTrip.atDesk" class="gate-box" data-testid="trip-gate">
        <p>
          该车次尚未到站，接收岗当下允许核收的是 {{ state.desk.currentTripId }}
          （{{ state.desk.currentWaybillId }}）。
        </p>
        <button
          class="btn primary"
          type="button"
          data-testid="arrive-supplement"
          @click="arriveSelectedTrip"
        >
          标记补送车已到站并切换核收
        </button>
      </div>
    </article>

    <div class="tube-attempt" data-testid="tube-attempt-box">
      <h4>录入 / 扫描管号核销（含试着接收同车替换管）</h4>
      <div class="tube-input-row">
        <input
          v-model="tubeInput"
          class="tube-input"
          data-testid="tube-number-input"
          placeholder="输入样本号或管号，如 A14B / TUBE-A14B"
          @keyup.enter="attempt"
        />
        <button class="btn primary" type="button" data-testid="attempt-receive-tube" @click="attempt">
          尝试接收
        </button>
      </div>
      <div class="quick-tubes">
        <button class="chip" type="button" data-testid="quick-attempt-A14B" @click="tryTube('A14B')">
          试收同车替换管 A14B
        </button>
        <button class="chip" type="button" data-testid="quick-attempt-A14" @click="tryTube('A14')">
          试收原管 A14
        </button>
        <button class="chip" type="button" data-testid="quick-attempt-B11" @click="tryTube('B11')">
          试收 B11
        </button>
      </div>
      <p class="hint">
        规则：只能核销所选随行单上实际装车的样本。第1车原单冻结为 A14（深度20厘米）与 B11（深度10厘米）；
        A14B 来自另一次取样，不在原单，试收会被拦截并给出归属凭据。
      </p>
    </div>

    <div v-if="state.attempts.length" class="attempt-log" data-testid="attempt-log">
      <h4>核收尝试 / 拦截留痕</h4>
      <article
        v-for="attempt in reversedAttempts"
        :key="attempt.id"
        class="attempt-card"
        :data-testid="`attempt-record-${attempt.id}`"
      >
        <p class="attempt-head">
          <strong>{{ attempt.tubeInput }}</strong>
          →
          <span :class="attempt.result === '拦截' ? 'error-text' : 'ok-text'" data-testid="attempt-result">
            {{ attempt.result }}
          </span>
          <span class="muted small">· {{ attempt.waybillId }} · {{ attempt.at }}</span>
        </p>
        <p class="small">{{ attempt.reason }}</p>
      </article>
    </div>

    <div class="credential-list" data-testid="credential-list">
      <h4>已发放凭据（收样 / 检测准入）</h4>
      <p v-if="!credentials.length" class="muted small">尚未核收任何样本，凭据将在核收成功后出现在这里。</p>
      <article
        v-for="cred in credentials"
        :key="cred.kind + cred.id"
        class="credential-card"
        :data-testid="cred.kind === 'admit' ? `credential-admit-${cred.id}` : `credential-receipt-${cred.id}`"
      >
        <span class="badge" :class="cred.kind === 'admit' ? 'badge-ok' : 'badge-muted'">
          {{ cred.kind === 'admit' ? '检测准入' : '收样凭据' }}
        </span>
        <strong class="mono">{{ cred.id }}</strong>
        <span class="small">{{ cred.text }}</span>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DispatchOutput } from '@/api/soil-delivery-service'
import { deskTrip as findDeskTrip } from '@/domain/soil-delivery'
import type { DeliveryAction, DeliveryState } from '@/data/delivery-types'

const props = defineProps<{
  state: DeliveryState
  run: (action: DeliveryAction) => DispatchOutput
  openTrace: (sampleId: string) => void
}>()

const selectedWbId = ref('WB-20261202-01')
const tubeInput = ref('')

const deskTrip = computed(() => findDeskTrip(props.state))
const selectedWb = computed(() => props.state.waybills.find((wb) => wb.id === selectedWbId.value) ?? null)
const selectedTrip = computed(() =>
  selectedWb.value ? props.state.trips.find((trip) => trip.id === selectedWb.value!.tripId) ?? null : null,
)
const pendingReports = computed(() => props.state.labReports.filter((report) => report.status === '待同步'))
const reversedAttempts = computed(() => [...props.state.attempts].reverse())

const credentials = computed(() => {
  const list: { kind: 'receipt' | 'admit'; id: string; text: string }[] = []
  for (const sample of Object.values(props.state.samples)) {
    if (sample.receipt) {
      list.push({
        kind: 'receipt',
        id: sample.receipt.id,
        text: `${sample.sampleId}（${sample.receipt.zone} ${sample.receipt.depth}）· ${sample.receipt.kind} · 收件员 ${sample.receipt.receiver} · ${sample.receipt.receivedAt}`,
      })
    }
    if (sample.admit) {
      list.push({
        kind: 'admit',
        id: sample.admit.id,
        text: `${sample.sampleId} · ${sample.admit.statement}`,
      })
    }
  }
  return list
})

function lineStatusClass(status: string): string {
  if (status === '已核收') return 'badge-ok'
  if (status === '退样') return 'badge-danger'
  return 'badge-warn'
}

function tryTube(value: string): void {
  tubeInput.value = value
  attempt()
}

function attempt(): void {
  const value = tubeInput.value.trim()
  if (!value || !selectedWb.value) return
  props.run({ type: 'attempt-tube', waybillId: selectedWb.value.id, tubeInput: value })
}

function arriveSelectedTrip(): void {
  if (!selectedTrip.value) return
  const out = props.run({ type: 'arrive-supplement', tripId: selectedTrip.value.id })
  const current = out.state.desk.currentWaybillId
  if (current) selectedWbId.value = current
}
</script>
