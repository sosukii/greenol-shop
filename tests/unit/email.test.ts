import { describe, expect, it } from 'vitest'
import { emailSuggestions, validateEmail } from '@/core/validation'

describe('подсказки почты', () => {
  it('без @ предлагает популярные домены к набранному имени', () => {
    expect(emailSuggestions('sveta').slice(0, 3)).toEqual(['sveta@mail.ru', 'sveta@yandex.ru', 'sveta@gmail.com'])
  })
  it('после @ оставляет только подходящие домены', () => {
    expect(emailSuggestions('sveta@g')).toEqual(['sveta@gmail.com'])
    expect(emailSuggestions('sveta@')).toContain('sveta@yandex.ru')
  })
  it('молчит на пустом поле, готовом и чужом адресе', () => {
    expect(emailSuggestions('')).toEqual([])
    expect(emailSuggestions('@')).toEqual([])
    expect(emailSuggestions('sveta@mail.ru')).toEqual([])
    expect(emailSuggestions('sveta@work.example')).toEqual([])
  })
  it('ошибка показывает пример адреса', () => {
    expect(validateEmail('hfkflfl')).toBe('Введите адрес вида name@mail.ru')
  })
})
