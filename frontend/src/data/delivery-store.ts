import { buildSeedState, DELIVERY_STORAGE_KEY } from './delivery-seed'
import type { DeliveryState } from './delivery-types'

// 土壤送样随行子域的独立持久化：与通用模块表的 nursery-marker:entries 分开，
// 但同样保存在浏览器 localStorage，刷新/重开都在。
let cache: DeliveryState | null = null

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): DeliveryState {
  const fallback = buildSeedState()
  if (typeof window === 'undefined' || !window.localStorage) {
    return clone(fallback)
  }
  const raw = window.localStorage.getItem(DELIVERY_STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(DELIVERY_STORAGE_KEY, JSON.stringify(fallback))
    return clone(fallback)
  }
  try {
    const parsed = JSON.parse(raw) as DeliveryState
    if (!parsed || !parsed.trips || !parsed.waybills || !parsed.samples) {
      throw new Error('送样随行数据结构不完整')
    }
    return parsed
  } catch {
    window.localStorage.setItem(DELIVERY_STORAGE_KEY, JSON.stringify(fallback))
    return clone(fallback)
  }
}

export function loadDeliveryState(): DeliveryState {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function saveDeliveryState(state: DeliveryState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(DELIVERY_STORAGE_KEY, JSON.stringify(state))
  }
}

export function resetDeliveryState(): DeliveryState {
  const state = buildSeedState()
  saveDeliveryState(state)
  return clone(state)
}

export function deliveryStorageKey(): string {
  return DELIVERY_STORAGE_KEY
}
