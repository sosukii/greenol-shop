// Маски ввода: что можно набрать в поле. Правильность значения проверяет validation.ts.
const only = (bad: RegExp, max: number) => (v: string) => v.replace(bad, '').slice(0, max)
const letterFirst = (bad: RegExp, max: number) => (v: string) => v.replace(bad, '').replace(/^[^\p{L}]+/u, '').slice(0, max)

export const masks = {
  // латиница, цифры и знаки адреса; вторая @ не вводится
  email: (v: string) => v.replace(/[^A-Za-z0-9@._%+-]/g, '').replace(/^([^@]*@)|@/g, '$1').slice(0, 120),
  name: letterFirst(/[^\p{L}\p{M} .'’-]/gu, 100),
  city: letterFirst(/[^\p{L}\p{M}\d .()'’-]/gu, 100),
  digits: only(/\D/g, 9),
  track: only(/[^A-Za-z0-9-]/g, 40),
}
export type MaskKind = keyof typeof masks
