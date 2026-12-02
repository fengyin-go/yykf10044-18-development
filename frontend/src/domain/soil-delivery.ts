import type {
  AdmitCredential,
  DeliveryAction,
  DeliveryEvent,
  DeliveryResult,
  DeliveryState,
  HandoverTodo,
  ReceiptCredential,
  Waybill,
  WaybillLine,
} from '@/data/delivery-types'

/** 本地时间戳（YYYY-MM-DD HH:mm:ss），与场景日期 2026-12-02 同口径 */
export function nowStamp(date: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(
    date.getHours(),
  )}:${p(date.getMinutes())}:${p(date.getSeconds())}`
}

export function getWaybill(state: DeliveryState, waybillId: string): Waybill | undefined {
  return state.waybills.find((item) => item.id === waybillId)
}

export function getTrip(state: DeliveryState, tripId: string) {
  return state.trips.find((item) => item.id === tripId)
}

export function deskTrip(state: DeliveryState) {
  return getTrip(state, state.desk.currentTripId)
}

export function eventsForSample(state: DeliveryState, sampleId: string): DeliveryEvent[] {
  return state.events.filter(
    (event) => event.sampleId === sampleId || event.text.includes(sampleId),
  )
}

function addEvent(
  state: DeliveryState,
  text: string,
  sampleId?: string,
  type = '流转',
): DeliveryEvent {
  const event: DeliveryEvent = {
    id: `EVT-${String(state.events.length + 1).padStart(3, '0')}`,
    at: nowStamp(),
    type,
    sampleId,
    text,
  }
  state.events.push(event)
  return event
}

function upsertTodo(state: DeliveryState, todo: HandoverTodo): void {
  const index = state.todos.findIndex((item) => item.id === todo.id)
  if (index >= 0) {
    state.todos[index] = todo
  } else {
    state.todos.push(todo)
  }
}

function fail(message: string, code = 'RULE_VIOLATION'): DeliveryResult {
  return { ok: false, tone: 'error', code, message }
}

function info(message: string): DeliveryResult {
  return { ok: true, tone: 'info', message }
}

/** 把实验室退样补报落到样本、原单行为与交班待办（幂等同步） */
function applyRejection(
  state: DeliveryState,
  reportId: string,
  options?: { conflict?: boolean; waybillId?: string },
): void {
  const report = state.labReports.find((item) => item.id === reportId)
  if (!report) return
  const at = nowStamp()
  if (report.status === '待同步') {
    report.status = '已同步'
    report.syncedAt = at
  }
  const sample = state.samples[report.sampleId]
  if (sample) {
    sample.rejection = {
      reportId: report.id,
      reason: report.reason,
      reportedAt: report.reportedAt,
      syncedAt: report.syncedAt,
    }
    sample.stage = '已退样'
    sample.tubeQuality = '不合格'
  }
  for (const wb of state.waybills) {
    for (const line of wb.lines) {
      if (line.sampleId === report.sampleId && line.lineStatus === '待核收') {
        line.lineStatus = '退样'
        line.note = `实验室退样：${report.reason}`
      }
    }
  }
  addEvent(
    state,
    options?.conflict
      ? `收件方核收 ${report.sampleId} 与实验室退样补报 ${report.id} 同时提交，按规则以实验室退样为准：原检测管不合格，不得进入检测；原装车记录与退样原因保留。`
      : `实验室退样补报 ${report.id} 已同步到随行单：${report.sampleId}（${sample?.zone ?? ''} ${
          sample?.depth ?? ''
        }）原检测管判退，原因：${report.reason}`,
    report.sampleId,
    '退样同步',
  )
  upsertTodo(state, {
    id: 'HD-02-RET-A14',
    category: '退样回交',
    title: `A14 退样退回原取样人${sample?.sampler ?? ''}`,
    sampleId: report.sampleId,
    assignee: sample?.sampler ?? '原取样人员',
    status: '待处理',
    detail: `实验室退样 ${report.id}：${report.reason}。退样必须回到原来的取样人员（${
      sample?.sampler ?? '原取样人'
    }，${sample?.zone ?? ''} ${sample?.depth ?? ''}）；合格替换管 A14B 另走换管补送，不覆盖本退样记录。`,
    updatedAt: at,
    action: 'confirm-return-A14',
  })
}

/** 录入/扫描一个管号，尝试凭当前随行单接收（A14B 不在原单时在此被拦截） */
export function attemptTube(
  state: DeliveryState,
  waybillId: string,
  tubeInput: string,
): DeliveryResult {
  const wb = getWaybill(state, waybillId)
  if (!wb) return fail(`找不到随行单 ${waybillId}`)
  const raw = tubeInput.trim()
  if (!raw) return fail('请输入要核收的样本号或检测管号，例如 A14B')
  const key = raw.toUpperCase().replace(/\s+/g, '')

  const line = wb.lines.find(
    (item) =>
      item.sampleId.toUpperCase() === key || item.tubeNo.toUpperCase() === key,
  )
  if (line) {
    return receiveLine(state, waybillId, line.sampleId)
  }

  const sample = Object.values(state.samples).find(
    (item) =>
      item.sampleId.toUpperCase() === key || item.tubeNo.toUpperCase() === key,
  )
  const at = nowStamp()
  const attemptId = `ATT-${state.attempts.length + 1}-${Math.floor(Date.now() % 100000)}`

  let reason: string
  let message: string
  if (sample) {
    const ownedTrip = getTrip(state, sample.currentTripId ?? '')
    if (sample.replacementOf) {
      if (sample.currentWaybillId && sample.currentWaybillId !== wb.id) {
        reason = `${sample.sampleId} 已正式归属「${ownedTrip?.name ?? sample.currentTripId}」（${sample.currentWaybillId}），不属于当前 ${wb.id}，应切换到对应补送随行单核收。`
      } else if (!sample.currentTripId) {
        const manifest = wb.lines
          .map((item) => `${item.sampleId}（${item.depth}）`)
          .join('、')
        reason = `${sample.sampleId} 是替换 ${sample.replacementOf} 的迟到替换管，取自另一次取样 ${sample.sourceRun}（${sample.sourceRunName}），只是司机顺路临时带上第1车；${wb.id} 是已冻结的原单，实际装车清单仅含 ${manifest}，没有 ${sample.sampleId}。接收岗当下只允许凭 ${state.desk.currentWaybillId}（第1车原单）核收，不能用原单核销 ${sample.sampleId}；须先办理换管，再把 ${sample.sampleId} 编入第2车补送随行单，补送车到站后凭补送单核收。`
      } else {
        reason = `${sample.sampleId} 不在 ${wb.id} 的装车清单内，其当前归属为 ${sample.currentWaybillId}。`
      }
      message = `拦截：${reason} 业务规则要求只能采用实际合格且归属正确送样车次的检测管进入检测。`
    } else if (sample.sampleId === 'A14') {
      reason = `A14 是原单 ${state.desk.currentWaybillId} 的装车管且已有实验室退样记录，原检测管不合格，不能在 ${wb.id} 上重复接收；A14 的原装车记录与退样原因保持不变，退样转回原取样人。`
      message = `拦截：${reason}`
    } else {
      reason = `${sample.sampleId} 未列入 ${wb.id} 的实际装车清单，不能凭本单核销。`
      message = `拦截：${reason}`
    }
  } else {
    reason = `管号「${raw}」未在任何分区送样随行单或样本登记中找到，无法核收。`
    message = `拦截：${reason}`
  }

  state.attempts.push({
    id: attemptId,
    at,
    waybillId,
    tubeInput: raw,
    matchedSampleId: sample?.sampleId,
    result: '拦截',
    reason,
  })
  addEvent(
    state,
    `收样岗尝试凭 ${wb.id} 接收「${raw}」→ 拦截：${reason}`,
    sample?.sampleId,
    '核收拦截',
  )
  return { ok: false, tone: 'error', code: 'TUBE_NOT_ON_MANIFEST', message }
}

/** 凭随行单核收某一行（B11 正常实收；A14 与退样同时提交时退样优先） */
export function receiveLine(
  state: DeliveryState,
  waybillId: string,
  sampleId: string,
): DeliveryResult {
  const wb = getWaybill(state, waybillId)
  if (!wb) return fail(`找不到随行单 ${waybillId}`)
  const trip = getTrip(state, wb.tripId)
  if (!trip) return fail(`随行单 ${wb.id} 缺少所属送样车次 ${wb.tripId}`)
  const line = wb.lines.find((item) => item.sampleId === sampleId)
  if (!line) {
    return attemptTube(state, waybillId, sampleId)
  }

  if (line.lineStatus === '已核收') {
    return info(
      `样本 ${sampleId} 已凭 ${wb.id} 核收，收样凭据 ${line.receiptId ?? '—'}，无需重复核销。`,
    )
  }
  if (line.lineStatus === '退样') {
    const sample = state.samples[sampleId]
    return {
      ok: false,
      tone: 'warn',
      code: 'ALREADY_REJECTED',
      message: `样本 ${sampleId} 在 ${wb.id} 上已登记实验室退样${
        sample?.rejection ? `，原因：${sample.rejection.reason}` : ''
      }；原装车记录保留，原管不能再次核收进入检测。`,
    }
  }

  if (!trip.atDesk) {
    const current = deskTrip(state)
    return {
      ok: false,
      tone: 'error',
      code: 'TRIP_NOT_AT_DESK',
      message: `接收岗当下实际允许核收的是「${current?.name ?? state.desk.currentTripId}」（${state.desk.currentWaybillId}）；${trip.name} 的 ${wb.id} 尚未到站，不能核销 ${sampleId}。请先标记补送车到站、切换当前核收车次。`,
    }
  }

  // 旧 A14 退样与收件方提交同时到达：退样优先，只放行实际合格的替换管链路
  const report = state.labReports.find(
    (item) => item.sampleId === sampleId && item.kind === '退样补报',
  )
  if (report) {
    applyRejection(state, report.id, { conflict: true, waybillId: wb.id })
    const sample = state.samples[sampleId]
    return {
      ok: false,
      tone: 'warn',
      code: 'LAB_REJECTION_WINS',
      message:
        `A14 核收提交与实验室退样补报同时到达，按规则以实验室退样为准：原检测管 TUBE-A14 不合格，A14 不得核收进入检测。` +
        `原单 ${wb.id} 上的实际装车记录（A14 / ${line.depth}，取样人 ${line.sampler}）原样保留，退样原因（${report.reason}）已写入追溯，换管后仍可复查；` +
        `退样已生成「退回原取样人 ${sample?.sampler ?? line.sampler}」的取样交班待办。合格替换管 A14B 须经补送单单独核收。`,
    }
  }

  // —— 正常核收（B11 以及补送单上的 A14B）——
  const at = nowStamp()
  const receiver = state.desk.receiver
  const receiptId = `RCV-${wb.id.replace('WB-', '')}-${sampleId}`
  const receipt: ReceiptCredential = {
    id: receiptId,
    waybillId: wb.id,
    tripId: wb.tripId,
    sampleId,
    receiver,
    receivedAt: at,
    zone: line.zone,
    depth: line.depth,
    kind: wb.kind === '补送随行单' ? '补送核收' : '原车核收',
  }
  line.lineStatus = '已核收'
  line.receiptId = receiptId
  const sample = state.samples[sampleId]
  if (sample) {
    sample.receipt = receipt
    sample.currentTripId = wb.tripId
    sample.currentWaybillId = wb.id
  }
  addEvent(
    state,
    `分区收件员 ${receiver} 凭 ${wb.id} 核收 ${sampleId}（${line.zone} ${line.depth}，取样人 ${line.sampler}），发放收样凭据 ${receiptId}。`,
    sampleId,
    '核收',
  )

  if (wb.kind === '补送随行单' && sample?.replacementOf) {
    const admitId = `ADMIT-${sampleId}`
    const admit: AdmitCredential = {
      id: admitId,
      sampleId,
      tubeNo: line.tubeNo,
      receiptId,
      issuedAt: at,
      statement: `A14B 是替换 ${sample.replacementOf} 的实际合格检测管（${line.tubeNo} 管体完好），已凭第2车补送随行单 ${wb.id} 核收（凭据 ${receiptId}），当前所属送样车次 ${wb.tripId}，准许进入土壤检测；原 ${sample.replacementOf} 退样与装车档案保留可复查。`,
    }
    sample.admit = admit
    sample.stage = '检测准入'
    sample.tubeQuality = '合格'
    upsertTodo(state, {
      id: 'HD-03-REPL-A14B',
      category: '替换管同步',
      title: `迟到替换管 A14B 已核收并取得检测准入`,
      sampleId: 'A14B',
      assignee: '取样交班岗 / 原取样人林晓',
      status: '已完成',
      detail: `迟到替换管 A14B（替换 A14，来源另一次取样 ${sample.sourceRun}）已随第2车补送 ${wb.id} 由 ${receiver} 核收，收样凭据 ${receiptId}、检测准入凭据 ${admitId}；办理结果已同步到取样交班待办。`,
      updatedAt: at,
    })
    addEvent(
      state,
      `A14B 取得检测准入凭据 ${admitId}：实际合格检测管，当前送样 ${wb.tripId} / ${wb.id}，可进入检测。`,
      'A14B',
      '检测准入',
    )
    return {
      ok: true,
      tone: 'success',
      code: 'ADMITTED',
      message:
        `补送核收成功：A14B（A区 20厘米）凭第2车补送随行单 ${wb.id} 由 ${receiver} 核收，收样凭据 ${receiptId}，并取得检测准入凭据 ${admitId}。` +
        `A14B 当前明确属于送样车次 ${wb.tripId}；它是实际合格的替换管，可进入检测。原 A14 的原装车与退样记录不受影响、仍可复查。`,
    }
  }

  if (sampleId === 'B11') {
    if (sample) sample.stage = '已核收'
    upsertTodo(state, {
      id: 'HD-04-RCV-B11',
      category: '核收同步',
      title: 'B11 凭第1车原单如期实收',
      sampleId: 'B11',
      assignee: 'B区取样员陈磊 / 分区收件员周敏',
      status: '已完成',
      detail: `B11（B区，深度10厘米，管号 TUBE-B11）与原单 WB-20261202-01 一致，已于 ${at} 由周敏核收，凭据 ${receiptId}。B11 核收独立成立，不因 A14 退样或 A14B 被另行处理而驳回。`,
      updatedAt: at,
    })
    return {
      ok: true,
      tone: 'success',
      code: 'RECEIVED',
      message:
        `B11 核收成功：B区 B11（深度 10厘米，取样人陈磊）与原随行单 ${wb.id} 记录一致，已如期实收，收样凭据 ${receiptId}。` +
        `B11 继续独立核收，不因 A14 退样或 A14B 换管/补送被另行处理而驳回。`,
    }
  }

  if (sample) sample.stage = '已核收'
  return {
    ok: true,
    tone: 'success',
    code: 'RECEIVED',
    message: `样本 ${sampleId}（${line.zone} ${line.depth}）已凭 ${wb.id} 核收，收样凭据 ${receiptId}。`,
  }
}

export function syncLabReport(state: DeliveryState, reportId: string): DeliveryResult {
  const report = state.labReports.find((item) => item.id === reportId)
  if (!report) return fail(`找不到实验室补报 ${reportId}`)
  if (report.status === '已同步') {
    return info(`退样补报 ${report.id} 已经同步到随行单，无需重复同步。`)
  }
  applyRejection(state, report.id)
  return {
    ok: true,
    tone: 'warn',
    code: 'LAB_REPORT_SYNCED',
    message: `已同步实验室补报 ${report.id}：A14 原检测管判退（${report.reason}）。原单 WB-20261202-01 上 A14/20厘米 的实际装车记录保持不变；退样回交原取样人林晓的交班待办 HD-02-RET-A14 已生成。`,
  }
}

export function confirmReturnToSampler(
  state: DeliveryState,
  sampleId: string,
): DeliveryResult {
  const sample = state.samples[sampleId]
  if (!sample) return fail(`找不到样本 ${sampleId}`)
  if (!sample.rejection) {
    return fail(`样本 ${sampleId} 还没有退样记录，不能办理退样退回。`)
  }
  if (sample.returnedToSamplerAt) {
    return info(`A14 退样已于 ${sample.returnedToSamplerAt} 交回原取样人 ${sample.sampler}。`)
  }
  const at = nowStamp()
  sample.returnedToSamplerAt = at
  sample.stage = '退样已退回取样人'
  const todo = state.todos.find((item) => item.id === 'HD-02-RET-A14')
  if (todo) {
    todo.status = '已完成'
    todo.updatedAt = at
    todo.detail += ` 已于 ${at} 由取样交班岗确认：退样实物交回原取样人 ${sample.sampler}，闭环。`
  }
  addEvent(
    state,
    `A14 退样已交回原来的取样人员 ${sample.sampler}（${sample.zone} ${sample.depth}），交班待办 HD-02-RET-A14 完成。`,
    sampleId,
    '退样回交',
  )
  return {
    ok: true,
    tone: 'success',
    code: 'RETURNED_TO_SAMPLER',
    message: `A14 退样已回到原取样人员 ${sample.sampler}，取样交班待办已同步标记完成；A14 的原装车记录、退样原因与回交时间均保留可查。`,
  }
}

export function handleLateReplacement(
  state: DeliveryState,
  sampleId: string,
): DeliveryResult {
  const sample = state.samples[sampleId]
  if (!sample) return fail(`找不到替换管 ${sampleId}`)
  if (!sample.replacementOf) {
    return fail(`样本 ${sampleId} 不是替换管，无需办理迟到替换手续。`)
  }
  if (sample.handledAt) {
    return info(`迟到替换管 ${sampleId} 已于 ${sample.handledAt} 办理，办理结果已同步取样交班待办。`)
  }
  const at = nowStamp()
  sample.handledAt = at
  if (sample.stage === '替换管待办理') sample.stage = '已办理替换'
  upsertTodo(state, {
    id: 'HD-03-REPL-A14B',
    category: '替换管同步',
    title: `迟到替换管 ${sampleId} 办理结果同步`,
    sampleId,
    assignee: `取样交班岗 / ${sample.sampler}`,
    status: '进行中',
    detail: `已确认 ${sampleId}（${sample.tubeNo}，管况${sample.tubeQuality}）是替换 ${sample.replacementOf} 的实际合格补采管，来自另一次取样 ${sample.sourceRun}（${sample.sourceRunName}）。${
      sample.currentWaybillId
        ? `已编入 ${sample.currentTripId} / ${sample.currentWaybillId} 跟下一车补送。`
        : '办理结果已同步；待编入第2车补送随行单并到站核收。'
    }`,
    updatedAt: at,
  })
  addEvent(
    state,
    `办理迟到替换管 ${sampleId}：确认为 ${sample.replacementOf} 的合格替换管，来源另一次取样 ${sample.sourceRun}，办理结果同步取样交班待办 HD-03-REPL-A14B。`,
    sampleId,
    '替换办理',
  )
  return {
    ok: true,
    tone: 'success',
    code: 'REPLACEMENT_HANDLED',
    message: `迟到替换管 A14B 办理完成，结果已同步到「取样交班待办」：A14B 是 A14 的实际合格检测管，来自另一次取样 ${sample.sourceRun}；它仍不在第1车原单上，下一步需编入第2车补送随行单。`,
  }
}

export function prepareSupplement(
  state: DeliveryState,
  sampleId: string,
): DeliveryResult {
  const sample = state.samples[sampleId]
  if (!sample) return fail(`找不到样本 ${sampleId}`)
  const trip2 = state.trips.find((item) => item.id === 'SEND-20261202-02')
  if (!trip2) return fail('第2车补送车次未登记，无法准备补送随行单')
  const existing = state.waybills.find((wb) => wb.tripId === trip2.id)
  if (existing && existing.lines.some((line) => line.sampleId === sampleId)) {
    return info(
      `${sampleId} 已编入第2车补送随行单 ${existing.id}（${trip2.name}）；补送车到站后即可在收样手机上核收。`,
    )
  }

  const at = nowStamp()
  let wb = existing
  if (!wb) {
    wb = {
      id: 'WB-20261202-02',
      kind: '补送随行单',
      tripId: trip2.id,
      title: 'A14 换管 · 第2车下一车补送分区随行单',
      exportedAt: '',
      exportCount: 0,
      frozen: true,
      createdAt: at,
      lines: [],
    }
    state.waybills.push(wb)
  }
  const line: WaybillLine = {
    sampleId: sample.sampleId,
    zone: sample.zone,
    depth: sample.depth,
    tubeNo: sample.tubeNo,
    sampler: sample.sampler,
    loadedAt: '2026-12-02 10:20:00',
    lineStatus: '待核收',
    note: sample.replacementOf ? `替换 ${sample.replacementOf}（原管实验室退样）` : undefined,
  }
  wb.lines.push(line)
  trip2.status = '补送待发车'
  sample.currentTripId = trip2.id
  sample.currentWaybillId = wb.id
  sample.stage = '补送待核收'

  upsertTodo(state, {
    id: 'HD-03-REPL-A14B',
    category: '替换管同步',
    title: `迟到替换管 A14B 已编入下一车补送`,
    sampleId: 'A14B',
    assignee: '取样交班岗 / 司机赵启明 / 收件员周敏',
    status: '进行中',
    detail: `A14B（替换 A14，来源 RUN-20261202-03）已编入第2车 SEND-20261202-02 补送随行单 ${wb.id}（A区 20厘米），等待补送车到站后由收样岗凭单核销并发放检测准入凭据。`,
    updatedAt: at,
  })
  addEvent(
    state,
    `将 ${sampleId} 编入第2车（下一车）补送：生成补送随行单 ${wb.id}，当前所属送样车次 ${trip2.id}；接收岗当下允许核收的仍是第1车 WB-20261202-01。`,
    sampleId,
    '补送编组',
  )
  return {
    ok: true,
    tone: 'success',
    code: 'SUPPLEMENT_PREPARED',
    message:
      `A14B 已准备跟下一车补送：当前明确归属送样车次「${trip2.name}」（${trip2.id}）与补送随行单 ${wb.id}（A区 20厘米），司机可下载补送分区文件。` +
      `查明接收岗当下实际允许核收的仍是第1车原单 WB-20261202-01；请在补送车到站后切换到 ${wb.id} 核收 A14B，届时才发放检测准入凭据。`,
  }
}

export function markSupplementArrived(
  state: DeliveryState,
  tripId: string,
): DeliveryResult {
  const trip = getTrip(state, tripId)
  if (!trip) return fail(`找不到送样车次 ${tripId}`)
  const wb = state.waybills.find((item) => item.tripId === trip.id)
  if (!wb) {
    return fail(`车次 ${trip.id} 还没有随行单，请先把 A14B 编入补送随行单。`)
  }
  const at = nowStamp()
  trip.atDesk = true
  trip.status = '已到站核收中'
  trip.arrivedAt = at
  state.desk.currentTripId = trip.id
  state.desk.currentWaybillId = wb.id
  state.desk.allowedNote = `接收岗当下允许凭补送随行单 ${wb.id} 核收「${trip.name}」上的样本（A14B）；第1车 WB-20261202-01 已完成其核收范围。`
  state.desk.updatedAt = at
  addEvent(
    state,
    `第2车补送 ${trip.id} 到站，接收岗当前核收车次切换为 ${trip.name}（${wb.id}）。`,
    'A14B',
    '到站切换',
  )
  return {
    ok: true,
    tone: 'success',
    code: 'TRIP_ARRIVED',
    message: `补送车已到站：接收岗当下实际允许核收的送样已切换为「${trip.name}」（${trip.id}）/ ${wb.id}。现在可在手机上凭补送单核收 A14B 并取得检测准入凭据。`,
  }
}

export function recordExport(
  state: DeliveryState,
  waybillId: string,
  format: 'txt' | 'csv',
): DeliveryResult {
  const wb = getWaybill(state, waybillId)
  if (!wb) return fail(`找不到随行单 ${waybillId}`)
  wb.exportCount += 1
  if (!wb.exportedAt) wb.exportedAt = nowStamp()
  addEvent(
    state,
    `导出${format === 'txt' ? '分区随行单文件' : '随行单明细 CSV'} ${wb.id}（第 ${wb.exportCount} 次下载），内容为实际装车样本号与深度。`,
    wb.lines.map((line) => line.sampleId).join('、'),
    '导出',
  )
  return {
    ok: true,
    tone: 'info',
    code: 'EXPORTED',
    message: `随行单 ${wb.id} 已导出（第 ${wb.exportCount} 次）：${wb.lines
      .map((line) => `${line.sampleId} ${line.depth}`)
      .join('、')}，与车上实际装车一致。`,
  }
}

/** 动作分发：返回结果并就地修改传入的 state 草稿（由 service 负责克隆/落盘） */
export function applyDeliveryAction(
  state: DeliveryState,
  action: DeliveryAction,
): DeliveryResult {
  switch (action.type) {
    case 'record-export':
      return recordExport(state, action.waybillId, action.format)
    case 'sync-lab':
      return syncLabReport(state, action.reportId)
    case 'receive-line':
      return receiveLine(state, action.waybillId, action.sampleId)
    case 'attempt-tube':
      return attemptTube(state, action.waybillId, action.tubeInput)
    case 'confirm-return':
      return confirmReturnToSampler(state, action.sampleId)
    case 'handle-replacement':
      return handleLateReplacement(state, action.sampleId)
    case 'prepare-supplement':
      return prepareSupplement(state, action.sampleId)
    case 'arrive-supplement':
      return markSupplementArrived(state, action.tripId)
    case 'reset-scenario':
      return info('场景已重置为 S11 初始状态。')
    default:
      return fail('未登记的送样随行动作')
  }
}

// —— 导出文件内容构建（司机下载的分区文件 / 手机原文件留档） ——

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function waybillText(state: DeliveryState, wb: Waybill): string {
  const trip = getTrip(state, wb.tripId)
  const receiver = state.desk.receiver
  const separator = '------------------------------------------------------------'
  const lines: string[] = [
    '分区送样随行单（手机交付 · 收样核销凭证）',
    `单号：${wb.id}`,
    `单据类型：${wb.kind}`,
    `送样车次：${wb.tripId}${trip ? ` ${trip.name}` : ''}`,
    `分区范围：${trip?.zoneScope ?? ''}`,
    `车辆 / 司机：${trip?.vehicle ?? ''} / ${trip?.driver ?? ''}`,
    `生成时间：${wb.createdAt}`,
    `首次导出：${wb.exportedAt || '尚未导出'}（累计导出 ${wb.exportCount} 次）`,
    `收样岗位：${state.desk.post}（分区收件员 ${receiver}）`,
    separator,
    '分区｜样本号｜采样深度｜检测管号｜取样人员｜装车时间｜核收状态',
    ...wb.lines.map((line: WaybillLine) =>
      [
        line.zone,
        line.sampleId,
        line.depth,
        line.tubeNo,
        line.sampler,
        line.loadedAt,
        line.lineStatus + (line.receiptId ? `(${line.receiptId})` : ''),
      ].join('｜'),
    ),
    separator,
    '装车冻结声明：本单按实际装车冻结，保留实际装车的样本号和深度；',
    '未列入本单的管号（例如来自另一次取样的迟到替换管 A14B）不得凭本单核销。',
  ]
  const replacementLine = wb.lines.find((line) => line.note)
  if (replacementLine?.note) {
    lines.push(`换管说明：${replacementLine.sampleId} —— ${replacementLine.note}`)
  }
  const rejected = wb.lines.find((line) => line.lineStatus === '退样')
  if (rejected) {
    const sample = state.samples[rejected.sampleId]
    if (sample?.rejection) {
      lines.push(
        `退样复查：${rejected.sampleId} 退样报告 ${sample.rejection.reportId}：${sample.rejection.reason}`,
      )
    }
  }
  return `﻿${lines.join('\n')}\n`
}

export function waybillCsv(wb: Waybill): string {
  const header = ['随行单号', '送样车次', '分区', '样本号', '采样深度', '检测管号', '取样人员', '装车时间', '核收状态', '凭据号', '备注']
  const rows = wb.lines.map((line) => [
    wb.id,
    wb.tripId,
    line.zone,
    line.sampleId,
    line.depth,
    line.tubeNo,
    line.sampler,
    line.loadedAt,
    line.lineStatus,
    line.receiptId ?? '',
    line.note ?? '',
  ])
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')}\n`
}

export function waybillFileName(wb: Waybill, format: 'txt' | 'csv'): string {
  return `分区送样随行单_${wb.id}.${format === 'txt' ? 'txt' : 'csv'}`
}
