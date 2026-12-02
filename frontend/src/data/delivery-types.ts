/**
 * 土壤样本「分区送样随行单 / 手机收样核销」子域类型。
 *
 * 业务主线（S11 场景）：
 * 1. 采样人在手机上导出分区送样随行单，司机随车交付收样岗；
 * 2. 随行单按实际装车冻结样本号与深度（第1车：A14=A区20厘米、B11=B区10厘米）；
 * 3. 实验室补报 A14 退样（检测管不合格），退样要能回到原取样人；
 * 4. A14B 是司机从另一次取样顺路取到的迟到替换管，不在原单上，
 *    不能凭第1车原单核收，只能办理换管并跟下一车（第2车补送）核销后进入检测；
 * 5. B11 凭原单独立如期核收，不因 A14 / A14B 被另行处理而驳回；
 * 6. 迟到替换管办理结果同步到「取样交班待办」，全程保留凭据与复查链路。
 */

export type Tone = 'success' | 'warn' | 'error' | 'info'

export interface DeliveryResult {
  ok: boolean
  tone: Tone
  /** 稳定的业务码，便于界面与验收按规则分支 */
  code?: string
  message: string
}

/** 随行单行的核收状态：行是「实际装车」的冻结快照，状态随核销流转 */
export type LineStatus = '待核收' | '已核收' | '退样'

export interface WaybillLine {
  /** 样本号，如 A14 / B11 / A14B */
  sampleId: string
  /** 分区，如 A区 / B区 */
  zone: string
  /** 采样深度（原样保留实际装车深度），如 20厘米 */
  depth: string
  /** 检测管号 */
  tubeNo: string
  /** 原取样人员 */
  sampler: string
  /** 装车时间 */
  loadedAt: string
  lineStatus: LineStatus
  receiptId?: string
  /** 行备注（如退样原因摘要） */
  note?: string
}

export type WaybillKind = '分区送样随行单' | '补送随行单'

export interface Waybill {
  /** 随行单号，如 WB-20261202-01 */
  id: string
  kind: WaybillKind
  /** 所属送样车次 */
  tripId: string
  title: string
  /** 首次导出时间 */
  exportedAt: string
  /** 导出/下载次数 */
  exportCount: number
  /** 冻结标记：实际装车行不得被改写或追加 */
  frozen: boolean
  lines: WaybillLine[]
  createdAt: string
}

export type TripStatus =
  | '已导出待发车'
  | '已出发'
  | '已到站核收中'
  | '核收完成'
  | '计划待发车'
  | '补送待发车'

export interface DeliveryTrip {
  /** 送样车次号，如 SEND-20261202-01 */
  id: string
  name: string
  seq: number
  /** 覆盖分区范围 */
  zoneScope: string
  vehicle: string
  driver: string
  plannedAt: string
  departedAt?: string
  arrivedAt?: string
  status: TripStatus
  /** 接收岗当下是否允许凭该车次的随行单核收（车已到站/已切换核收） */
  atDesk: boolean
  isSupplement: boolean
}

/** 样本管在交付链路中的阶段 */
export type SampleStage =
  | '原装车在途'
  | '已核收'
  | '已退样'
  | '退样已退回取样人'
  | '替换管待办理'
  | '已办理替换'
  | '补送待核收'
  | '检测准入'

export interface RejectionRecord {
  reportId: string
  reason: string
  reportedAt: string
  syncedAt?: string
}

export interface ReceiptCredential {
  /** 收样凭据号，如 RCV-20261202-01-B11 */
  id: string
  waybillId: string
  tripId: string
  sampleId: string
  receiver: string
  receivedAt: string
  zone: string
  depth: string
  kind: '原车核收' | '补送核收'
}

export interface AdmitCredential {
  /** 检测准入凭据号，如 ADMIT-A14B */
  id: string
  sampleId: string
  tubeNo: string
  receiptId: string
  issuedAt: string
  statement: string
}

export interface DeliverySample {
  sampleId: string
  zone: string
  depth: string
  /** 原取样人员（退样必须回到此人） */
  sampler: string
  tubeNo: string
  tubeQuality: '合格' | '不合格' | '待验'
  /** 来源取样批次（A14B 来自另一次取样） */
  sourceRun: string
  sourceRunName: string
  /** 替换关系：A14B 替换 A14 */
  replacementOf?: string
  /** 当下正式所属送样车次；null 表示尚未编入任何正式随行单（仅临时随车） */
  currentTripId: string | null
  currentWaybillId: string | null
  physicalNote: string
  stage: SampleStage
  rejection?: RejectionRecord
  receipt?: ReceiptCredential
  admit?: AdmitCredential
  returnedToSamplerAt?: string
  handledAt?: string
}

export interface LabReport {
  id: string
  sampleId: string
  kind: '退样补报'
  from: string
  reportedAt: string
  reason: string
  status: '待同步' | '已同步'
  syncedAt?: string
}

export interface ReceiptAttempt {
  id: string
  at: string
  waybillId: string
  tubeInput: string
  matchedSampleId?: string
  result: '拦截' | '放行核收'
  reason: string
}

export type TodoStatus = '待处理' | '进行中' | '已完成'

export interface HandoverTodo {
  id: string
  category: '送样交班' | '退样回交' | '替换管同步' | '核收同步'
  title: string
  sampleId?: string
  /** 交班/退回责任人 */
  assignee: string
  status: TodoStatus
  detail: string
  updatedAt: string
  /** 可在待办上直接执行的动作 */
  action?: 'confirm-return-A14'
}

export interface DeliveryEvent {
  id: string
  at: string
  type: string
  sampleId?: string
  text: string
}

export interface ReceiverDesk {
  /** 收样岗位名称 */
  post: string
  /** 分区收件员 */
  receiver: string
  /** 接收岗当下实际允许核收的车次 */
  currentTripId: string
  /** 对应当前原文件/纸单 */
  currentWaybillId: string
  allowedNote: string
  updatedAt: string
}

export interface DeliveryState {
  version: number
  seededAt: string
  desk: ReceiverDesk
  trips: DeliveryTrip[]
  waybills: Waybill[]
  samples: Record<string, DeliverySample>
  labReports: LabReport[]
  attempts: ReceiptAttempt[]
  todos: HandoverTodo[]
  events: DeliveryEvent[]
}

/** 界面可派发的全部动作 */
export type DeliveryAction =
  | { type: 'record-export'; waybillId: string; format: 'txt' | 'csv' }
  | { type: 'sync-lab'; reportId: string }
  | { type: 'receive-line'; waybillId: string; sampleId: string }
  | { type: 'attempt-tube'; waybillId: string; tubeInput: string }
  | { type: 'confirm-return'; sampleId: string }
  | { type: 'handle-replacement'; sampleId: string }
  | { type: 'prepare-supplement'; sampleId: string }
  | { type: 'arrive-supplement'; tripId: string }
  | { type: 'reset-scenario' }
