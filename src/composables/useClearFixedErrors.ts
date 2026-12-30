import { watch } from 'vue'

/** Гасит красную ошибку поля, как только значение исправлено (не дожидаясь повторной отправки) */
export function useClearFixedErrors(form: object, errors: Record<string, string>, rules: Record<string, (v: never) => string>) {
  for (const [key, rule] of Object.entries(rules)) {
    watch(() => (form as Record<string, unknown>)[key], (v) => { if (errors[key] && !rule(v as never)) errors[key] = '' })
  }
}
