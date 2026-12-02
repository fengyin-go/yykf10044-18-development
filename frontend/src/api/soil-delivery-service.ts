import { resetRows, saveRows, listRows } from '@/data/local-store'
import { loadDeliveryState, resetDeliveryState, saveDeliveryState } from '@/data/delivery-store'
import {
  applyDeliveryAction,
  waybillCsv,
  waybillFileName,
  waybillText,
} from '@/domain/soil-delivery'
import { downloadTextFile } from './file-download'
import type { EntryRow } from '@/data/types'
import type {
  DeliveryAction,
  DeliveryResult,
  DeliveryState,
  Waybill,
} from '@/data/delivery-types'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export interface DispatchOutput {
  result: DeliveryResult
  state: DeliveryState
}

export function currentDeliveryState(): DeliveryState {
  return loadDeliveryState()
}

/**
 * 统一入口：克隆当前状态 → 领域规则就地流转 → 落盘 → 回写通用土壤样本表。
 * 界面只调用本函数，不直接改数据。
 */
export function dispatchDelivery(action: DeliveryAction): DispatchOutput {
  if (action.type === 'reset-scenario') {
    const state = resetDeliveryState()
    // 通用「土壤样本」模块表一并回到 S11 场景种子，保证两条视图口径一致
    resetRows('soil')
    return {
      result: { ok: true, tone: 'info', message: '送样随行场景与土壤样本表已重置为 S11 初始状态。' },
      state: clone(state),
    }
  }

  const draft = clone(loadDeliveryState())
  const result = applyDeliveryAction(draft, action)
  saveDeliveryState(draft)
  reconcileSoilEntries(draft)
  return { result, state: clone(draft) }
}

/**
 * 把送样链路的关键结果回写到共享的土壤样本模块表（按登记编号=样本号匹配），
 * 让 /soil 模块表格与新的手机交付页口径一致、可互相印证。
 */
function reconcileSoilEntries(state: DeliveryState): void {
  const rows = listRows('soil')
  let touched = false
  const next: EntryRow[] = rows.map((row) => {
    const sampleId = String(row['登记编号'] ?? '').trim()
    const sample = state.samples[sampleId]
    if (!sample) return row
    touched = true
    const updated: EntryRow = { ...row, 送样状态: sample.stage }
    if (sample.stage === '已核收' || sample.stage === '检测准入') {
      updated.status = '已确认'
      updated.pending = false
      updated.abnormal = false
    } else if (sample.stage === '已退样' || sample.stage === '退样已退回取样人') {
      updated.abnormal = true
      updated.pending = true
    }
    if (sample.receipt) updated['收样凭据'] = sample.receipt.id
    if (sample.admit) updated['检测准入凭据'] = sample.admit.id
    return updated
  })
  if (touched) saveRows('soil', next)
}

/** 下载某张随行单的手机文件（txt 纸面单 / csv 明细）。调用前建议先 dispatch record-export。 */
export function downloadWaybillFile(
  state: DeliveryState,
  waybill: Waybill,
  format: 'txt' | 'csv',
): void {
  const content = format === 'txt' ? waybillText(state, waybill) : waybillCsv(waybill)
  const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'
  downloadTextFile(waybillFileName(waybill, format), content, mime)
}
