export const normalizePhone = (v: string): string => {
  const d = v.replace(/\D/g, '')
  if (d.length === 11 && /^[78]/.test(d)) return '+7' + d.slice(1)
  if (d.length === 10) return '+7' + d
  return ''
}
/** Вид номера при вводе: «+7 999 499 78 61». Номера других стран не трогаем. */
export const formatPhone = (v: string): string => {
  const raw = v.trim()
  let d = raw.replace(/\D/g, '')
  if (raw.startsWith('+') && !raw.startsWith('+7')) return '+' + d.slice(0, 15) // длиннее номеров не бывает
  if (!d) return ''
  // код страны: набран как +7, одиночные 7/8 в начале или полный номер из 11 цифр
  if (raw.startsWith('+7') || ((d[0] === '7' || d[0] === '8') && (d.length === 1 || d.length >= 11))) d = d.slice(1)
  d = d.slice(0, 10)
  return ['+7', d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8)].filter(Boolean).join(' ')
}
export const validatePhone = (v: string) => (normalizePhone(v) ? '' : 'Введите телефон в формате +7 900 000 00 00')
export const validateRequired = (label: string) => (v: string) => (v.trim() ? '' : `Укажите ${label}`)
export const validateEmail = (v: string) =>
  !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Введите адрес вида name@mail.ru'

const EMAIL_DOMAINS = ['mail.ru', 'yandex.ru', 'gmail.com', 'bk.ru', 'list.ru', 'icloud.com']
/** Дописывает популярный домен к набранному: «sveta@g» → «sveta@gmail.com» */
export const emailSuggestions = (v: string): string[] => {
  const [local, domain = '', extra] = v.trim().split('@')
  if (!local || extra !== undefined || EMAIL_DOMAINS.includes(domain)) return []
  return EMAIL_DOMAINS.filter((d) => d.startsWith(domain)).slice(0, 4).map((d) => `${local}@${d}`)
}
export const validateLength = (label: string, max: number) => (v: string) =>
  v.length > max ? `${label}: не более ${max} символов` : ''
/** Убирает управляющие символы и обрезает строку — защита от мусора и раздутых данных */
export const clean = (v: unknown, max = 500): string =>
  String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
