# 苗木标记本

育苗技术员在田间离线标记苗木生长、虫害观测和土壤样本，回到网络后核对本机留存记录。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 样地登记 | `plot` | 样地 | 样地编号、地理位置、面积亩数 |
| 苗木标记 | `seedling` | 苗木 | 苗木编号、树种名称、种植日期 |
| 生长记录 | `growth` | 生长记录 | 记录日期、株高变化、胸径变化 |
| 虫害观测 | `pest` | 虫害观测 | 观测日期、虫害种类、危害等级 |
| 土壤样本 | `soil` | 土壤样本 | 采样日期、采样深度、酸碱度pH |
| 现场拍照 | `photo` | 现场拍照 | 拍摄日期、拍摄对象、照片描述 |
| 浇水日志 | `water` | 浇水日志 | 浇水日期、浇水量升、浇水方式 |
| 施肥记录 | `fertilizer` | 施肥记录 | 施肥日期、肥料种类、施用量克 |
| 移栽记录 | `transplant` | 移栽记录 | 移栽日期、移出样地、移入样地 |
| 死亡报告 | `death` | 死亡报告 | 死亡日期、死亡原因、处置方式 |
| 树种目录 | `species` | 树种 | 树种名称、科属分类、适宜土壤 |
| 供苗记录 | `supplier` | 供苗记录 | 供应商名称、供苗批次、供苗数量 |
| 苗圃分区 | `zone` | 苗圃分区 | 分区编号、分区面积、灌溉方式 |
| 气候记录 | `climate` | 气候记录 | 记录日期、最高温度、最低温度 |
| 修剪记录 | `pruning` | 修剪记录 | 修剪日期、修剪类型、修剪强度 |
| 支撑桩 | `stake` | 支撑桩 | 桩体编号、安装日期、桩体材质 |
| 覆根记录 | `mulch` | 覆根记录 | 覆根日期、覆盖材料、覆盖厚度 |
| 根系检查 | `root` | 根系检查 | 检查日期、根系深度、须根密度 |
| 冠幅测量 | `canopy` | 冠幅测量 | 测量日期、东西冠幅、南北冠幅 |
| 采种记录 | `seed` | 采种记录 | 采集日期、母树编号、种子数量 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `nursery-marker:entries` 这一项，或调用 `resetModule(模块)`。

## 土壤分区送样随行（手机交付 / 收样核销）

土壤样本模块在通用表格导出之外，新增了「分区送样随行单」手机交付链路，入口为左侧导航
**土壤送样随行** 或土壤样本页右上角 **分区送样随行单 · 手机收样核销**，路由
`/soil-delivery`（别名 `/soil/delivery`、`/delivery`）。

- 代码：`src/data/delivery-types.ts`（模型）、`src/data/delivery-seed.ts`（S11 场景种子）、
  `src/data/delivery-store.ts`（独立持久化键 `nursery-marker:soil-delivery:v1`）、
  `src/domain/soil-delivery.ts`（冻结清单、退样优先、管号拦截、补送准入等规则与随行单文件构建）、
  `src/api/soil-delivery-service.ts`（动作分发/落盘/回写土壤样本表）、
  `src/views/SoilDeliveryView.vue` 与 `src/views/soil-delivery/*.vue`。
- 首次打开即播种验收场景：第1车 `SEND-20261202-01` 原单 `WB-20261202-01` 冻结实际装车
  **A14（A区 20厘米，林晓）** 与 **B11（B区 10厘米，陈磊）**；实验室补报 A14 退样
  （检测管裂纹污染，`LAB-RET-20261202-A14`，初始待同步）；替换管 **A14B** 来自另一次取样
  `RUN-20261202-03`，临时随车但不在原单。
- 关键规则：
  1. 司机/采样人导出的随行单（txt 纸面单或 csv 明细）保留实际装车样本号与深度，不可追加未装车管号；
  2. 收件员凭手机原单逐行核销：B11 独立如期实收并发收样凭据；A14 核收与退样同时提交时退样优先，
     原管不得进入检测，退样原因与原装车记录永久保留、可在追溯抽屉复查，并生成退回原取样人林晓的交班待办；
  3. 凭第1车原单尝试接收 A14B 一律拦截留痕，明确其归属「另一次取样」且接收岗当下只允许第1车；
  4. 办理迟到替换管 → 编入第2车 `SEND-20261202-02` 补送单 `WB-20261202-02` → 补送车到站切换当前核收车次
     → 核收 A14B 并发放 `RCV-...-A14B` 收样凭据与 `ADMIT-A14B` 检测准入凭据；办理结果同步
     「取样交班待办」。
- 页面右上角 **重置 S11 场景** 可把送样链路与土壤样本表恢复到上述初始状态；
  浏览器控制台还暴露只读/动作入口 `window.__soilDelivery.state()` 与 `window.__soilDelivery.dispatch(...)`。
