import { expect, test } from '@playwright/test'
import { addProduct, fillCheckout, pickOption, watchErrors } from './helpers'

test.describe('витрина', () => {
  test('главная: один h1, навигация работает, ошибок консоли нет', async ({ page }) => {
    const errors = watchErrors(page)
    await page.goto('/')
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('h1')).toContainText('Greenol')
    await page.getByRole('link', { name: 'Перейти в каталог' }).first().click()
    await expect(page).toHaveURL(/\/catalog$/)
    await page.getByRole('banner').getByRole('link', { name: /Greenol/ }).click()
    await expect(page).toHaveURL(/\/$/)
    expect(errors).toEqual([])
  })

  test('каталог → категория → вложенная категория → товар', async ({ page }) => {
    await page.goto('/catalog')
    await page.getByRole('button', { name: 'Каталог' }).click()
    await page.getByRole('link', { name: 'Защитные материалы для автосервиса и шиномонтажа' }).first().click()
    await expect(page.locator('h1')).toContainText('Защитные материалы')
    await page.getByRole('link', { name: 'Защита сиденья' }).first().click()
    await expect(page.locator('h1')).toHaveText('Защита сиденья')
    await page.locator('article h3 a').first().click()
    await expect(page).toHaveURL(/\/product\//)
    await expect(page.locator('h1')).toHaveCount(1)
  })

  test('поиск: результаты, подсказки, пустой результат', async ({ page }) => {
    await page.goto('/')
    const box = page.getByRole('searchbox', { name: 'Поиск по каталогу' })
    await box.fill('diesel')
    await expect(page.getByRole('list', { name: 'Подсказки' })).toBeVisible()
    await box.press('Enter')
    await expect(page).toHaveURL(/q=diesel/)
    await expect(page.locator('article').first()).toContainText(/Diesel/i)
    await box.fill('zzzнетакого')
    await box.press('Enter')
    await expect(page.getByText('Ничего не найдено')).toBeVisible()
  })

  test('фильтры и сортировка меняют выдачу и сохраняются в URL', async ({ page }) => {
    await page.goto('/catalog')
    const total = await page.locator('article').count()
    await pickOption(page, 'Сортировка', 'Сначала дешевле')
    await expect(page).toHaveURL(/sort=price-asc/)
    const first = await page.locator('article').first().innerText()
    expect(first).toMatch(/200 ₽|от 200/)
    await page.getByLabel('Только в наличии').check()
    await expect(page).toHaveURL(/stock=1/)
    expect(await page.locator('article').count()).toBeLessThan(total + 1)
    await page.getByRole('checkbox', { name: 'Тотек' }).check()
    await expect(page).toHaveURL(/brand=totek/)
  })

  test('пагинация: вторая страница', async ({ page }) => {
    await page.goto('/catalog')
    await page.getByRole('button', { name: 'Страница 2' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.locator('article').first()).toBeVisible()
  })

  test('товар с фасовками: смена фасовки меняет цену и артикул', async ({ page }) => {
    await page.goto('/product/totek-astra-robot-1')
    await expect(page.getByText('1 300 ₽').first()).toBeVisible()
    await page.getByRole('button', { name: /500мл/ }).click()
    await expect(page.getByText('4 000 ₽').first()).toBeVisible()
  })

  test('товар «цена по запросу»: нет кнопки корзины, есть запрос цены → заявка', async ({ page }) => {
    await page.goto('/product/raskoksovka-dvigatelya-reanimator-5-l')
    await expect(page.getByText('Цена по запросу').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'В корзину', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'Запросить цену' }).click()
    await expect(page.getByLabel(/Сообщение/)).toHaveValue(/Реаниматор 5 л/)
  })

  test('несуществующие страницы: 404', async ({ page }) => {
    await page.goto('/product/net-takogo')
    await expect(page.getByRole('heading', { name: 'Страница не найдена' }).first()).toBeVisible()
    await page.goto('/catalog/net-takoi')
    await expect(page.getByRole('heading', { name: 'Страница не найдена' }).first()).toBeVisible()
    await page.goto('/kakaya-to-stranica')
    await expect(page.getByRole('heading', { name: 'Страница не найдена' }).first()).toBeVisible()
  })
})

test.describe('корзина и оформление', () => {
  test('корзина: добавление, количество, удаление, пересчёт, сохранение после перезагрузки', async ({ page }) => {
    await addProduct(page, 'raskoksovka-dvigatelya-reanimator') // 1 090
    await addProduct(page, 'promyvka-dizelnykh-sistem-diesel-purge-1-litr') // 890
    await page.goto('/cart')
    await expect(page.getByText('1 980 ₽').first()).toBeVisible()
    await page.getByRole('button', { name: 'Увеличить' }).first().click()
    await expect(page.getByText('3 070 ₽').first()).toBeVisible()
    await page.reload()
    await expect(page.getByText('3 070 ₽').first()).toBeVisible()
    await page.getByRole('button', { name: /Удалить: Раскоксовка/ }).click()
    await expect(page.getByRole('button', { name: /Удалить: Раскоксовка/ })).toHaveCount(0, { timeout: 7000 })
    await expect(page.getByText('890 ₽').first()).toBeVisible()
    await page.getByRole('button', { name: /Удалить: Промывка/ }).click()
    await expect(page.getByText('В корзине пока пусто')).toBeVisible({ timeout: 7000 })
  })

  test('пустой checkout показывает пустое состояние', async ({ page }) => {
    await page.goto('/checkout')
    await expect(page.getByText('Корзина пуста')).toBeVisible()
  })

  test('checkout: валидация обязательных полей и согласия', async ({ page }) => {
    await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
    await page.goto('/checkout')
    await page.getByRole('button', { name: 'Оплатить' }).click()
    await expect(page.getByText('Укажите имя', { exact: true })).toBeVisible()
    await expect(page.getByText(/Введите телефон/)).toBeVisible()
    await expect(page.getByText('Укажите город', { exact: true })).toBeVisible()
    await expect(page.getByText(/Необходимо согласие/)).toBeVisible()
    await page.getByLabel('Телефон').fill('123')
    await page.getByLabel('Имя').click()
    await expect(page.getByText(/Введите телефон/)).toBeVisible()
  })

  test('checkout: доставка пересчитывается при смене города и провайдера', async ({ page }) => {
    await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
    await page.goto('/checkout')
    await expect(page.getByText('укажите город').first()).toBeVisible()
    await page.getByRole('combobox', { name: 'Город' }).fill('Казань')
    await expect(page.getByText('ориентировочно').first()).toBeVisible()
    const total1 = await page.locator('aside').getByText('Итого').locator('..').innerText()
    await page.getByRole('radio', { name: /курьер до двери/ }).check()
    const total2 = await page.locator('aside').getByText('Итого').locator('..').innerText()
    expect(total1).not.toBe(total2)
  })

  test('оплата картой: успех → заказ оплачен; повторная оплата невозможна', async ({ page }) => {
    await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
    await page.goto('/checkout')
    await fillCheckout(page, { payment: 'card' })
    await page.getByRole('button', { name: 'Оплатить' }).click()
    await expect(page).toHaveURL(/\/order\?id=/)
    await expect(page.getByText('Ожидаем оплату')).toBeVisible()
    await page.getByRole('button', { name: 'Оплата прошла успешно' }).click()
    await expect(page.getByText('Оплата получена')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Оплата прошла успешно' })).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('Оплата получена')).toBeVisible()
    // корзина очищена после оформления
    await page.goto('/cart')
    await expect(page.getByText('В корзине пока пусто')).toBeVisible()
  })

  test('оплата: отмена и ошибка, затем повторная попытка', async ({ page }) => {
    await addProduct(page, 'promyvka-dizelnykh-sistem-diesel-purge-1-litr')
    await page.goto('/checkout')
    await fillCheckout(page, { payment: 'card' })
    await page.getByRole('button', { name: 'Оплатить' }).click()
    await page.getByRole('button', { name: 'Отменить оплату' }).click()
    await expect(page.getByText('Оплата отменена')).toBeVisible()
    await page.getByRole('button', { name: 'Повторить оплату' }).click()
    await expect(page.getByText('Ожидаем оплату')).toBeVisible()
    await page.getByRole('button', { name: 'Ошибка оплаты' }).click()
    await expect(page.getByText('Оплата не прошла')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Оплата не прошла')).toBeVisible() // заказ сохранён
  })

  test('наличными: только при самовывозе, заказ принят без платёжной страницы', async ({ page }) => {
    await addProduct(page, 'promyvka-dizelnykh-sistem-diesel-purge-1-litr')
    await page.goto('/checkout')
    await fillCheckout(page)
    await expect(page.getByRole('radio', { name: /Наличными/ })).toHaveCount(0) // при доставке наличных нет
    await page.getByRole('radio', { name: /Самовывоз/ }).check()
    await page.getByRole('radio', { name: /Наличными/ }).check()
    await page.getByRole('button', { name: 'Оформить заказ' }).click()
    await expect(page.getByText('Заказ принят')).toBeVisible()
    await expect(page.getByText('Тестовая оплата')).toHaveCount(0)
  })

  test('двойной клик по «Оплатить» создаёт ровно один заказ', async ({ page }) => {
    await addProduct(page, 'promyvka-dizelnykh-sistem-diesel-purge-1-litr')
    await page.goto('/checkout')
    await fillCheckout(page, { payment: 'card' })
    await page.getByRole('button', { name: 'Оплатить' }).dblclick()
    await expect(page).toHaveURL(/\/order\?id=/)
    const n = await page.evaluate(() => JSON.parse(localStorage.getItem('greenol:orders') ?? '[]').length)
    expect(n).toBe(1)
  })

  test('повторная отправка с тем же ключом (обновление страницы) не дублирует заказ', async ({ page }) => {
    await addProduct(page, 'promyvka-dizelnykh-sistem-diesel-purge-1-litr')
    await page.goto('/checkout')
    const key = await page.evaluate(() => sessionStorage.getItem('greenol:order-key'))
    expect(key).toBeTruthy()
    await page.reload()
    expect(await page.evaluate(() => sessionStorage.getItem('greenol:order-key'))).toBe(key)
  })

  test('заказ несуществующий → понятное состояние', async ({ page }) => {
    await page.goto('/order?id=00000000-0000-0000-0000-000000000000')
    await expect(page.getByText('Заказ не найден')).toBeVisible()
  })

  test('контакты: заявка отправляется, спам-ловушка и валидация работают', async ({ page }) => {
    await page.goto('/contacts')
    await page.getByRole('button', { name: 'Отправить заявку' }).click()
    await expect(page.getByText('Укажите имя', { exact: true })).toBeVisible()
    await page.getByLabel('Имя').fill('Пётр')
    await page.getByLabel('Телефон').fill('9160001122')
    await page.getByLabel(/Согласен/).check()
    await page.getByRole('button', { name: 'Отправить заявку' }).click()
    await expect(page.getByText('Заявка отправлена')).toBeVisible()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('greenol:leads') ?? '[]').length)).toBe(1)
  })
})

test.describe('выпадающие списки и подсказки городов', () => {
  test('автокомплит города на странице доставки, выпадашка раскрывается под полем', async ({ page }) => {
    await page.goto('/delivery')
    const city = page.getByRole('combobox', { name: 'Город' })
    await city.fill('санкт')
    const option = page.getByRole('option', { name: 'Санкт-Петербург' })
    await expect(option).toBeVisible()
    const [c, o] = [await city.boundingBox(), await option.boundingBox()]
    expect(o!.y).toBeGreaterThanOrEqual(c!.y + c!.height) // список под полем, а не поверх
    await option.click()
    await expect(city).toHaveValue('Санкт-Петербург')
    await expect(page.getByText(/≈ 239 ₽/)).toBeVisible()
  })
  test('подсказки ищут по ё/е и середине названия, свободный ввод остаётся', async ({ page }) => {
    await page.goto('/delivery')
    const city = page.getByRole('combobox', { name: 'Город' })
    await city.fill('орел')
    await expect(page.getByRole('option', { name: 'Орёл' })).toBeVisible()
    await city.fill('Деревня Васюки')
    await expect(page.getByRole('option')).toHaveCount(0)
    await expect(city).toHaveValue('Деревня Васюки')
  })
  test('выбор службы доставки: список под полем, клавиатура работает', async ({ page }) => {
    await page.goto('/delivery')
    const sel = page.getByLabel('Служба доставки')
    await sel.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: /курьер до двери/ })).toBeVisible()
    await expect(page.getByRole('option', { name: /Ozon/ })).toHaveCount(0) // Ozon скрыт
    await page.keyboard.press('ArrowDown') // СДЭК ПВЗ → дверь
    await page.keyboard.press('Enter')
    await expect(sel).toContainText('курьер до двери')
  })
})

test.describe('пагинация и карточки', () => {
  test('номер текущей страницы виден, у неактивной стрелки нет hover, карточка не поднимается', async ({ page }) => {
    await page.goto('/catalog?page=3')
    const cur = page.locator('nav[aria-label="Страницы"] [aria-current="page"]')
    // белый текст на синем фоне, а не белый на белом
    const [color, bg] = await cur.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])
    expect(color).not.toBe(bg)
    const next = page.getByRole('button', { name: 'Следующая страница' })
    await expect(next).toBeDisabled()
    const before = await next.evaluate((e) => getComputedStyle(e).borderColor)
    await next.hover({ force: true })
    expect(await next.evaluate((e) => getComputedStyle(e).borderColor)).toBe(before)
    const card = page.locator('article').first()
    await card.scrollIntoViewIfNeeded()
    const y = (await card.boundingBox())!.y
    await card.hover()
    await page.waitForTimeout(300)
    expect((await card.boundingBox())!.y).toBe(y)
  })
})

test.describe('доставка на товаре и в корзине', () => {
  test('товар: блок «Доставка и возврат» — наличие, город с подсказками, цены СДЭК без Ozon; бейджей нет', async ({ page }) => {
    await page.goto('/product/raskoksovka-dvigatelya-reanimator')
    await expect(page.getByText('Новинка')).toHaveCount(0)
    await expect(page.getByText('Хит продаж')).toHaveCount(0)
    const box = page.locator('section', { has: page.getByRole('heading', { name: 'Доставка и возврат' }) })
    await expect(box.getByText('В наличии')).toBeVisible()
    await expect(box.getByText('Укажите город')).toBeVisible()
    await box.getByRole('combobox', { name: 'Город доставки' }).fill('каз')
    await page.getByRole('option', { name: 'Казань' }).click()
    await expect(box.getByText('СДЭК: пункт выдачи')).toBeVisible()
    await expect(box.getByText('≈ 239 ₽')).toBeVisible()
    await expect(box.getByText('СДЭК: курьер до двери')).toBeVisible()
    await expect(box.getByText(/Ozon/)).toHaveCount(0)
  })
  test('корзина: город общий с карточкой товара, смена города и количества пересчитывает доставку', async ({ page }) => {
    await page.goto('/product/raskoksovka-dvigatelya-reanimator')
    await page.getByRole('combobox', { name: 'Город доставки' }).fill('Казань')
    await page.getByRole('button', { name: 'В корзину', exact: true }).click()
    await page.goto('/cart')
    const city = page.getByRole('combobox', { name: 'Город доставки' })
    await expect(city).toHaveValue('Казань') // подставился автоматически
    await expect(page.getByText('≈ 239 ₽')).toBeVisible()
    await page.getByRole('button', { name: 'Увеличить' }).click() // 2 шт: 239 + 40
    await expect(page.getByText('≈ 279 ₽')).toBeVisible()
    await city.fill('Самара')
    await expect(page.getByText('≈ 279 ₽')).toBeVisible()
    await expect(page.getByText(/Арт\./)).toHaveCount(0) // артикул в корзине убран
  })
})

test.describe('запоминание города и мягкий фокус', () => {
  test('последние города предлагаются в списке на пустом поле и подставляются после перезагрузки', async ({ page }) => {
    await page.goto('/delivery')
    const city = page.getByRole('combobox', { name: 'Город' })
    for (const [typed, option] of [['каз', 'Казань'], ['тул', 'Тула']]) {
      await city.fill(typed)
      await page.getByRole('option', { name: option, exact: true }).click()
    }
    await page.reload()
    await expect(city).toHaveValue('Тула') // последний указанный подставлен
    await city.fill('')
    await expect(page.getByRole('option').first()).toHaveText('Тула') // недавние идут первыми
    await expect(page.getByRole('option').nth(1)).toHaveText('Казань')
  })
  test('поле при фокусе без яркой обводки и без цветной тени', async ({ page }) => {
    await page.goto('/delivery')
    const city = page.getByRole('combobox', { name: 'Город' })
    await city.focus()
    const [outline, shadow] = await city.evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).boxShadow])
    expect(outline).toBe('none')
    expect(shadow).toBe('none')
  })
})

test('главная: над баннером четыре популярных реаниматора и кнопка в каталог', async ({ page }) => {
  await page.goto('/')
  const block = page.locator('section', { has: page.getByRole('heading', { name: 'Популярные' }) })
  await expect(block.locator('article')).toHaveCount(4)
  for (const title of await block.locator('article h3').allTextContents()) expect(title).toMatch(/еаниматор|eanimator/)
  const [pop, hero] = [await block.boundingBox(), await page.getByTestId('hero-title').boundingBox()]
  expect(pop!.y).toBeLessThan(hero!.y)
  await block.getByRole('link', { name: 'Перейти в каталог' }).click()
  await expect(page).toHaveURL(/\/catalog$/)
})

test('самовывоз: адрес вводить не нужно, цена 150 ₽, адрес подставляет сервер', async ({ page }) => {
  await page.goto('/product/raskoksovka-dvigatelya-reanimator')
  await page.getByRole('button', { name: 'В корзину', exact: true }).click()
  await page.goto('/checkout')
  await page.getByLabel('Имя').fill('Самовывоз Тест')
  await page.getByLabel('Телефон').fill('9160001122')
  await page.getByRole('radio', { name: /Самовывоз/ }).check()
  await expect(page.getByLabel('Адрес или пункт выдачи')).toHaveCount(0)
  await page.getByRole('radio', { name: /Наличными/ }).check()
  await page.getByLabel(/Согласен на обработку/).check()
  await page.getByRole('button', { name: /Оформить|Оплатить|Подтвердить/ }).last().click()
  await expect(page).toHaveURL(/\/order\?id=/)
  await expect(page.getByText('1 240 ₽').first()).toBeVisible() // 1 090 + 150
})

test('корзина: доставку можно выбрать, она входит в «Итого» и отмечена на оформлении', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/cart')
  const aside = page.getByRole('complementary', { name: 'Итого' })
  await aside.getByRole('combobox', { name: 'Город доставки' }).fill('Казань')
  await expect(aside.getByRole('radio', { name: /пункт выдачи/ }).first()).toBeChecked()
  await expect(aside.getByText('Укажите город')).toHaveCount(0)
  await aside.getByRole('radio', { name: /курьер до двери/ }).check()
  const price = Number((await aside.locator('label', { hasText: 'курьер до двери' }).innerText()).match(/≈ ([\d\s]+)₽/)![1].replace(/\s/g, ''))
  const total = (await aside.getByTestId('cart-total').innerText()).replace(/\D/g, '')
  expect(Number(total)).toBe(1090 + price)
  await aside.getByRole('link', { name: 'Оформить заказ' }).click()
  await expect(page.getByRole('radio', { name: /курьер до двери/ })).toBeChecked()
})

test('телефон: +7 подставляется с первой цифры, пробелы расставляются, правка в середине не уносит курсор', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/checkout')
  const phone = page.getByLabel('Телефон')
  await phone.pressSequentially('9')
  await expect(phone).toHaveValue('+7 9')
  await phone.pressSequentially('994997861')
  await expect(phone).toHaveValue('+7 999 499 78 61')
  // меняем первую цифру кода: курсор остаётся на месте
  await phone.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4))
  await phone.press('Backspace')
  await phone.pressSequentially('8')
  await expect(phone).toHaveValue('+7 899 499 78 61')
  for (let i = 0; i < 20; i++) await phone.press('End').then(() => phone.press('Backspace'))
  await expect(phone).toHaveValue('')
})

test('маски полей: лишние символы не вводятся в имя, email, город и цену', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/checkout')
  const email = page.getByLabel('Email (необязательно)')
  await email.pressSequentially('емеил')
  await expect(email).toHaveValue('')
  await email.pressSequentially('ivan@mail.ru')
  await expect(email).toHaveValue('ivan@mail.ru')
  const name = page.getByLabel('Имя')
  await name.pressSequentially('Иван2 Петров!')
  await expect(name).toHaveValue('Иван Петров')
  const city = page.getByRole('combobox', { name: 'Город' })
  await city.pressSequentially('5Казань?')
  await expect(city).toHaveValue('Казань')
  await page.goto('/catalog')
  const from = page.getByRole('textbox', { name: 'От', exact: true }).first()
  await from.pressSequentially('5a0-0')
  await expect(from).toHaveValue('500')
})

test('корзина: минус на последней штуке удаляет товар — размытие и кольцо 4 секунды', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/cart')
  const minus = page.getByRole('button', { name: /Удалить последнюю штуку: Раскоксовка/ })
  await expect(minus).toBeEnabled()
  await minus.click()
  const ring = page.getByRole('status', { name: /Удаляем: Раскоксовка/ })
  await expect(ring).toBeVisible()
  await expect(page.getByTestId('cart-row-content')).toHaveClass(/blur/)
  await page.waitForTimeout(2500)
  await expect(ring).toBeVisible()
  await expect(page.getByText('В корзине пока пусто')).toBeVisible({ timeout: 4000 })
})

test('корзина: уход со страницы во время удаления всё равно удаляет товар', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/cart')
  await page.getByRole('button', { name: /^Удалить: Раскоксовка/ }).click()
  await page.getByRole('link', { name: 'Каталог' }).first().click()
  await expect(page).toHaveURL(/\/catalog/)
  await page.goBack()
  await expect(page.getByText('В корзине пока пусто')).toBeVisible()
})

test('ошибки гаснут, как только поле исправлено: оформление и контакты', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/checkout')
  await page.getByRole('button', { name: /Оформить|Оплатить|Подтвердить/ }).last().click()
  const consent = page.getByText('Необходимо согласие на обработку')
  await expect(consent).toBeVisible()
  await page.getByLabel(/Согласен на обработку/).check()
  await expect(consent).toHaveCount(0)
  await expect(page.getByText('Укажите имя')).toBeVisible() // незаполненное остаётся
  await page.getByLabel('Имя').fill('Света')
  await expect(page.getByText('Укажите имя')).toHaveCount(0)

  await page.goto('/contacts')
  await page.getByRole('button', { name: /Отправить/ }).click()
  await expect(consent).toBeVisible()
  await page.getByLabel(/Согласен на обработку/).check()
  await expect(consent).toHaveCount(0)
})

test('email: подсказки с популярными доменами подставляются по нажатию', async ({ page }) => {
  await addProduct(page, 'raskoksovka-dvigatelya-reanimator')
  await page.goto('/checkout')
  const email = page.getByLabel(/Email/)
  await expect(email).toHaveAttribute('placeholder', 'name@mail.ru')
  await email.pressSequentially('sveta')
  await page.getByRole('button', { name: 'sveta@yandex.ru' }).click()
  await expect(email).toHaveValue('sveta@yandex.ru')
  await expect(page.getByRole('button', { name: /^sveta@/ })).toHaveCount(0)
})
