<script setup lang="ts">
import { computed, useId } from 'vue'
import { emailSuggestions, formatPhone } from '@/core/validation'
import { masks, type MaskKind } from '@/core/masks'

const props = defineProps<{
  label: string
  type?: string
  placeholder?: string
  error?: string
  hint?: string
  autocomplete?: string
  inputmode?: 'text' | 'tel' | 'email' | 'numeric'
  /** без цветной обводки при фокусе */
  quiet?: boolean
  /** что можно набрать; у телефона и email маска включается сама по type */
  mask?: MaskKind
}>()
const model = defineModel<string>({ default: '' })
const id = useId()

// маска на лету; курсор остаётся там, где печатали
const kind = computed(() => props.mask ?? (props.type === 'email' ? 'email' : undefined))
// у type="email" браузер не даёт управлять курсором, поэтому поле текстовое с почтовой клавиатурой
const inputType = computed(() => (props.type === 'email' ? 'text' : props.type ?? 'text'))
const suggestions = computed(() => (props.type === 'email' ? emailSuggestions(model.value) : []))
function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  const raw = el.value
  const phone = props.type === 'tel'
  const next = phone ? formatPhone(raw) : kind.value ? masks[kind.value](raw) : raw
  model.value = next
  if (next === raw) return
  const caret = el.selectionStart ?? raw.length
  el.value = next
  if (caret >= raw.length) return
  let pos = 0
  if (phone) {
    // телефон переставляет пробелы и добавляет +7: считаем по цифрам
    const count = (s: string) => s.replace(/\D/g, '').length
    let left = count(raw.slice(0, caret)) + Math.max(0, count(next) - count(raw))
    while (pos < next.length && left > 0) if (/\d/.test(next[pos++])) left--
  } else pos = kind.value ? masks[kind.value](raw.slice(0, caret)).length : caret
  el.setSelectionRange(pos, pos)
}

const classes = {
  root: 'flex flex-col gap-1.5',
  label: 'text-sm font-medium text-slate-700',
  input: computed(() => [
    'h-11 w-full rounded-xl border bg-white px-3.5 text-base outline-none transition-colors',
    'placeholder:text-slate-400 disabled:bg-slate-100',
    'field-quiet',
    props.error ? 'border-red-500' : 'border-slate-300',
  ]),
  error: 'text-sm text-red-600',
  hint: 'text-sm text-slate-500',
  chips: 'flex flex-wrap gap-2',
  chip: 'min-h-9 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:border-brand-500 hover:text-brand-700',
}
</script>

<template>
  <div :class="classes.root">
    <label :for="id" :class="classes.label">{{ label }}</label>
    <input
      :id="id"
      :value="model"
      @input="onInput"
      :type="inputType"
      :placeholder="placeholder ?? (type === 'email' ? 'name@mail.ru' : undefined)"
      :autocomplete="autocomplete"
      :inputmode="inputmode"
      :aria-invalid="!!error"
      :aria-describedby="error || hint ? id + '-msg' : undefined"
      :class="classes.input.value"
    />
    <div v-if="suggestions.length" :class="classes.chips">
      <button v-for="s in suggestions" :key="s" type="button" :class="classes.chip" @mousedown.prevent @click="model = s">{{ s }}</button>
    </div>
    <p v-if="error" :id="id + '-msg'" :class="classes.error" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="id + '-msg'" :class="classes.hint">{{ hint }}</p>
  </div>
</template>
