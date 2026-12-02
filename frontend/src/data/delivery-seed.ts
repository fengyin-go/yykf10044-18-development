import type { DeliveryState } from './delivery-types'

/**
 * S11 验收场景的初始数据（首次打开土壤送样随行页时播种）。
 * 所有关键事实与任务叙述逐字对齐：
 * - 一车两区，手机导出随行单后已出发；
 * - 原单实际装车：A14（A区，深度20厘米，取样人林晓）、B11（B区，深度10厘米，取样人陈磊）；
 * - 实验室补报 A14 退样，但初始「待同步」；
 * - A14B 是司机顺路从另一次取样 RUN-20261202-03 取到的刚补采替换管，不在原单；
 * - 收样岗正拿原纸单 WB-20261202-01 准备核收 B11 与同车替换管。
 */
export const DELIVERY_STORAGE_KEY = 'nursery-marker:soil-delivery:v1'

export function buildSeedState(): DeliveryState {
  return {
    version: 1,
    seededAt: '2026-12-02 11:00:00',
    desk: {
      post: '土壤收样岗 · 分区收件台',
      receiver: '周敏',
      currentTripId: 'SEND-20261202-01',
      currentWaybillId: 'WB-20261202-01',
      allowedNote:
        '接收岗当下只允许凭第1车原纸单/手机原文件 WB-20261202-01 核收 A区+B区 实际装车样本；未列入原单的管号（A14B）一律不得凭本单核销。',
      updatedAt: '2026-12-02 11:00:00',
    },
    trips: [
      {
        id: 'SEND-20261202-01',
        name: '第1车 · A/B两区联送',
        seq: 1,
        zoneScope: 'A区 + B区',
        vehicle: '农运-07',
        driver: '赵启明',
        plannedAt: '2026-12-02 09:00',
        departedAt: '2026-12-02 09:12',
        arrivedAt: '2026-12-02 11:02',
        status: '已到站核收中',
        atDesk: true,
        isSupplement: false,
      },
      {
        id: 'SEND-20261202-02',
        name: '第2车 · 下一车补送',
        seq: 2,
        zoneScope: 'A区补采替换（A14B）',
        vehicle: '农运-07（顺接下一车）',
        driver: '赵启明',
        plannedAt: '2026-12-02 14:00',
        status: '计划待发车',
        atDesk: false,
        isSupplement: true,
      },
    ],
    waybills: [
      {
        id: 'WB-20261202-01',
        kind: '分区送样随行单',
        tripId: 'SEND-20261202-01',
        title: 'A/B两区土壤样本分区送样随行单',
        exportedAt: '2026-12-02 09:05:00',
        exportCount: 1,
        frozen: true,
        createdAt: '2026-12-02 09:05:00',
        lines: [
          {
            sampleId: 'A14',
            zone: 'A区',
            depth: '20厘米',
            tubeNo: 'TUBE-A14',
            sampler: '林晓',
            loadedAt: '2026-12-02 09:00:00',
            lineStatus: '待核收',
          },
          {
            sampleId: 'B11',
            zone: 'B区',
            depth: '10厘米',
            tubeNo: 'TUBE-B11',
            sampler: '陈磊',
            loadedAt: '2026-12-02 09:02:00',
            lineStatus: '待核收',
          },
        ],
      },
    ],
    samples: {
      A14: {
        sampleId: 'A14',
        zone: 'A区',
        depth: '20厘米',
        sampler: '林晓（A区取样员）',
        tubeNo: 'TUBE-A14',
        tubeQuality: '不合格',
        sourceRun: 'RUN-20261202-01',
        sourceRunName: 'A区常规取样批次',
        currentTripId: 'SEND-20261202-01',
        currentWaybillId: 'WB-20261202-01',
        physicalNote: '第1车实际装车原管，随车原单记录在案。',
        stage: '原装车在途',
      },
      B11: {
        sampleId: 'B11',
        zone: 'B区',
        depth: '10厘米',
        sampler: '陈磊（B区取样员）',
        tubeNo: 'TUBE-B11',
        tubeQuality: '合格',
        sourceRun: 'RUN-20261202-02',
        sourceRunName: 'B区常规取样批次',
        currentTripId: 'SEND-20261202-01',
        currentWaybillId: 'WB-20261202-01',
        physicalNote: '第1车实际装车，收件岗正持原纸单准备核收。',
        stage: '原装车在途',
      },
      A14B: {
        sampleId: 'A14B',
        zone: 'A区',
        depth: '20厘米',
        sampler: '林晓（A区取样员 · 补采）',
        tubeNo: 'TUBE-A14B',
        tubeQuality: '合格',
        sourceRun: 'RUN-20261202-03',
        sourceRunName: '另一次取样 · A区刚补采批次',
        replacementOf: 'A14',
        currentTripId: null,
        currentWaybillId: null,
        physicalNote:
          'A14 被退时司机顺路取到的刚补采替换管，来自另一次取样 RUN-20261202-03；已在第1车上但不在 WB-20261202-01 原单内，尚未编入正式送样随行单。',
        stage: '替换管待办理',
      },
    },
    labReports: [
      {
        id: 'LAB-RET-20261202-A14',
        sampleId: 'A14',
        kind: '退样补报',
        from: '实验室土壤检测组',
        reportedAt: '2026-12-02 10:40:00',
        reason:
          '原检测管 TUBE-A14 开箱时发现管体裂纹，土样转运中受潮污染，pH 与有机质项目无法检测，判定 A14 原管退样；需以实际合格的补采管 A14B 替换。',
        status: '待同步',
      },
    ],
    attempts: [],
    todos: [
      {
        id: 'HD-01-SEND',
        category: '送样交班',
        title: '第1车 A/B 两区送样已导出随行单并发车',
        sampleId: 'A14、B11',
        assignee: '取样交班岗：林晓、陈磊 → 司机赵启明',
        status: '已完成',
        detail:
          '手机导出分区送样随行单 WB-20261202-01，司机下载分区文件并随车携带原纸单；实际装车 A14（A区 20厘米，林晓）与 B11（B区 10厘米，陈磊），第1车 SEND-20261202-01 已于 09:12 出发、11:02 到站。',
        updatedAt: '2026-12-02 11:02:00',
      },
    ],
    events: [
      {
        id: 'EVT-001',
        at: '2026-12-02 09:00:00',
        type: '装车',
        sampleId: 'A14',
        text: 'A14（A区，深度20厘米，取样人林晓，管号 TUBE-A14）装入第1车 农运-07。',
      },
      {
        id: 'EVT-002',
        at: '2026-12-02 09:02:00',
        type: '装车',
        sampleId: 'B11',
        text: 'B11（B区，深度10厘米，取样人陈磊，管号 TUBE-B11）装入第1车 农运-07。',
      },
      {
        id: 'EVT-003',
        at: '2026-12-02 09:05:00',
        type: '导出随行单',
        sampleId: 'A14、B11',
        text: '采样人在手机导出分区送样随行单 WB-20261202-01（冻结 A14/20厘米、B11/10厘米），司机下载分区文件。',
      },
      {
        id: 'EVT-004',
        at: '2026-12-02 09:12:00',
        type: '发车',
        text: '第1车 SEND-20261202-01 携带原纸单与两车样本出发，司机赵启明。',
      },
      {
        id: 'EVT-005',
        at: '2026-12-02 10:20:00',
        type: '替换管取到',
        sampleId: 'A14B',
        text: 'A14 退样消息传出后，司机顺路从另一次取样 RUN-20261202-03 取到刚补采的合格替换管 A14B（A区 20厘米，林晓补采，TUBE-A14B 完好）。',
      },
      {
        id: 'EVT-006',
        at: '2026-12-02 10:40:00',
        type: '实验室退样补报',
        sampleId: 'A14',
        text: '实验室补报 A14 退样（LAB-RET-20261202-A14：检测管裂纹、样本污染），该补报在初始时刻尚未同步到收样手机。',
      },
      {
        id: 'EVT-007',
        at: '2026-12-02 11:02:00',
        type: '到站',
        text: '第1车抵达土壤收样岗，分区收件员周敏持原纸单 WB-20261202-01 准备核收 B11 与车上替换管。',
      },
    ],
  }
}
