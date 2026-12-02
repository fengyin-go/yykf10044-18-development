<template>
  <section class="panel handover-panel" data-testid="handover-panel">
    <div class="panel-title">
      <div>
        <h3>③ 取样交班待办</h3>
        <p class="muted">
          迟到替换管的办理结果、A14 退样退回原取样人、两区核收结果都会同步到这里，交班岗逐项核销。
        </p>
      </div>
      <div class="todo-summary" data-testid="todo-summary">
        <span class="todo-count pending">{{ counts['待处理'] }} 待处理</span>
        <span class="todo-count doing">{{ counts['进行中'] }} 进行中</span>
        <span class="todo-count done">{{ counts['已完成'] }} 已完成</span>
      </div>
    </div>

    <article
      v-for="todo in state.todos"
      :key="todo.id"
      class="todo-card"
      :data-testid="`todo-${todo.id}`"
      :data-todo-status="todo.status"
    >
      <div class="todo-head">
        <span class="todo-cat" :data-testid="`todo-category-${todo.id}`">{{ todo.category }}</span>
        <span class="badge" :class="todoStatusClass(todo.status)" :data-testid="`todo-status-${todo.id}`">
          {{ todo.status }}
        </span>
      </div>
      <h4 class="todo-title" :data-testid="`todo-title-${todo.id}`">{{ todo.title }}</h4>
      <p class="todo-detail" data-testid="todo-detail">{{ todo.detail }}</p>
      <dl class="todo-meta">
        <dt>关联样本</dt><dd class="mono">{{ todo.sampleId ?? '—' }}</dd>
        <dt>交班/责任人</dt><dd>{{ todo.assignee }}</dd>
        <dt>更新时间</dt><dd class="small">{{ todo.updatedAt }}</dd>
      </dl>
      <div class="todo-actions">
        <button
          v-if="todo.action === 'confirm-return-A14' && todo.status !== '已完成'"
          class="btn primary"
          type="button"
          data-testid="confirm-return-A14"
          @click="run({ type: 'confirm-return', sampleId: 'A14' })"
        >
          确认 A14 退样已退回原取样人
        </button>
        <span v-if="todo.status === '已完成'" class="done-mark" data-testid="todo-done-mark">
          ✓ 已同步 / 已完成
        </span>
      </div>
    </article>

    <p v-if="!state.todos.length" class="empty-state">暂无取样交班待办。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DispatchOutput } from '@/api/soil-delivery-service'
import type { DeliveryAction, DeliveryState, TodoStatus } from '@/data/delivery-types'

const props = defineProps<{
  state: DeliveryState
  run: (action: DeliveryAction) => DispatchOutput
}>()

const counts = computed<Record<TodoStatus, number>>(() => ({
  待处理: props.state.todos.filter((todo) => todo.status === '待处理').length,
  进行中: props.state.todos.filter((todo) => todo.status === '进行中').length,
  已完成: props.state.todos.filter((todo) => todo.status === '已完成').length,
}))

function todoStatusClass(status: TodoStatus): string {
  if (status === '已完成') return 'badge-ok'
  if (status === '进行中') return 'badge-warn'
  return 'badge-danger'
}
</script>
