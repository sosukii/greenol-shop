import { describe, expect, it } from 'vitest'
import { masks } from '@/core/masks'

describe('маски полей', () => {
  it.each([
    ['email', 'емеил', ''],
    ['email', ' Ivan.Petrov+shop@mail-box.ru ', 'Ivan.Petrov+shop@mail-box.ru'],
    ['email', 'a b@@c.ru', 'ab@c.ru'],
    ['name', 'Анна-Мария О’Нил', 'Анна-Мария О’Нил'],
    ['name', 'John Smith', 'John Smith'],
    ['name', '123Иван 45!@', 'Иван '],
    ['city', 'Ростов-на-Дону', 'Ростов-на-Дону'],
    ['city', 'Железногорск (Курская)', 'Железногорск (Курская)'],
    ['city', ' 123!Казань?', 'Казань'],
    ['digits', '1 500 ₽ abc', '1500'],
    ['digits', '-5', '5'],
    ['digits', '123456789012', '123456789'],
    ['track', 'abc 123-ХЯ!', 'abc123-'],
  ] as const)('%s: %j → %j', (kind, input, out) => expect(masks[kind](input)).toBe(out))
  it('не длиннее разумного', () => {
    expect(masks.name('а'.repeat(500))).toHaveLength(100)
    expect(masks.email('a'.repeat(500))).toHaveLength(120)
  })
})
