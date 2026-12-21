import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

def check_guest_order(article):
    names = article.locator('input[name],select[name]').evaluate_all(
        '(fields) => fields.slice(0, 6).map(field => field.name)')
    assert names == ['type', 'number', 'names', 'firstSurname', 'secondSurname', 'birthDate']


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    h = browser.new_page()
    h.set_default_timeout(3500)
    h.goto("http://127.0.0.1:"+os.getenv("PORT","8080")+"/")
    h.fill('[name=key]', Path('.local-host').read_text())
    h.click('[type=submit]')
    h.click('#new')
    for k,v in dict(unit='Demo 402',reference='TEST',expected='4',start='2035-04-01',end='2035-04-04').items():
        h.fill(f'[name={k}]',v)
    h.click('[type=submit]')
    code=h.inner_text('#secret')
    link=h.locator('p').filter(has_text='Registro abierto').inner_text().splitlines()[-1]
    assert link == h.url+'booking'
    h.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})")
    h.click('#message')
    message=h.evaluate('window.copied')
    assert link in message and code in message and 'Demo 402' not in message
    h.evaluate("navigator.clipboard.writeText('')")
    g=browser.new_page(viewport={'width':375,'height':812})
    g.set_default_timeout(3500)
    for start,count in [(0,2),(0,2),(2,4)]:
        g.goto(link)
        g.reload()
        g.fill('[name=code]',code.lower().replace('-',' '))
        g.click('[type=submit]')
        g.select_option('[name=purpose]', 'Turismo y vacaciones')
        g.click('[data-tip=purpose]')
        expect(g.locator('.hint')).to_be_visible()
        g.click('#add')
        for i in range(2):
            a=g.locator('article').nth(i)
            check_guest_order(a)
            a.locator('[name=type]').select_option('Pasaporte')
            if i and not start:
                a.locator('.same input').uncheck()
                expect(a.locator('[name=residence]')).to_have_value('Cali')
                a.locator('[data-name=phoneCountry]').click()
                g.fill('dialog input','espana')
                g.click('.results button')
                a.locator('[data-name=originCountry]').click()
                g.fill('dialog input','España')
                g.click('.results button')
            for k,v in dict(names=f'Demo{start+i}',firstSurname='Ejemplo',secondSurname='Prueba' if i else '',
                            birthDate='2017-04-02' if i else '2017-04-01',number=f'00A{start+i}',
                            email='test@example.org',phone='612 345 678' if i else '+573000000000',
                            residence='Cali',origin='Madrid' if i else 'Bogotá').items():
                if start and i and k in ('residence','origin'):
                    continue
                if start and i and k=='phone':
                    v='300 123 4567'
                a.locator(f'[name={k}]').fill(v)
            assert a.locator('.minor').is_visible()==bool(i)
        assert g.evaluate('document.documentElement.scrollWidth<=375')
        g.click('[type=submit]')
        expect(g.locator('h1')).to_have_text('Envío recibido')
        h.click('#refresh')
        expect(h.locator('main strong')).to_have_text(f'{count} de 4 huéspedes')
        expect(h.locator('article').first).to_contain_text('00A0')
        expect(h.locator('article').nth(1)).to_contain_text('España · Madrid')
        expect(h.locator('article').nth(1)).to_contain_text('+34612345678')
        expect(h.locator('article .minor')).to_have_count(count//2)
        expect(h.locator('main')).to_contain_text('2035-04-01 15:00 → 2035-04-04 11:00')
        if start:
            expect(h.locator('article').last).to_contain_text('Colombia · Cali · Colombia · Bogotá')
            expect(h.locator('article').last).to_contain_text('+573001234567')
        print(count,'of 4')
    h.locator('[name=particular]').first.click()
    expect(h.locator('article').first).to_contain_text('Pendiente en Vecindapp')
    h.locator('[name=approved]').first.click()
    expect(h.locator('article .tag').first).to_have_text('Aprobado')
    expect(h.locator('#link')).to_have_count(0)
    g.reload()
    g.fill('[name=code]',code)
    g.click('[type=submit]')
    expect(g.locator('output')).to_contain_text('inactivo')
    h.once('dialog',lambda dialog: dialog.accept())
    h.locator('.correct').first.click()
    correction=h.inner_text('#secret')
    g.fill('[name=code]',correction)
    g.click('[type=submit]')
    expect(g.locator('h1')).to_have_text('Corrige tus datos')
    check_guest_order(g.locator('article'))
    expect(g.locator('[name=names]')).to_have_value('')
    g.select_option('[name=type]', 'Pasaporte')
    for k,v in dict(names='Cambio',firstSurname='Ejemplo',birthDate='1990-01-01',number='00A0',
                    email='test@example.org',phone='3001234567',residence='Cali',origin='Cali').items():
        g.fill(f'[name={k}]',v)
    g.click('[type=submit]')
    expect(g.locator('h1')).to_have_text('Corrección recibida')
    h.click('#refresh')
    expect(h.locator('article').first).to_contain_text('Cambio')
    expect(h.locator('article').first).to_contain_text('Pendiente en Vecindapp')
    h.once('dialog',lambda dialog: dialog.accept('5'))
    h.click('#extend')
    expect(h.locator('main strong')).to_have_text('4 de 5 huéspedes')
    assert h.inner_text('#secret') != correction
    h.click('#groupEdit')
    h.fill('dialog [name=limit]','6')
    h.check('dialog [type=checkbox]')
    h.click('dialog [type=submit]')
    expect(h.locator("main")).to_contain_text("Corrección de reserva ·")
    group_code=h.inner_text('#secret')
    g.reload()
    g.fill('[name=code]',group_code)
    g.click('[type=submit]')
    expect(g.locator('h1')).to_have_text('Corrige tu reserva')
    expect(g.locator('article')).to_have_count(4)
    expect(g.locator('[name=names]').first).to_have_value('Cambio')
    expect(g.locator('article').nth(1).locator('[name=origin]')).to_have_value('Madrid')
    expect(g.locator('.remove:visible')).to_have_count(0)
    g.locator('[name=names]').first.fill('Actualizado')
    g.fill('[name=plate]','ABC123')
    for n in range(2):
        g.click('#add')
        last=g.locator('article').last
        last.locator('[name=type]').select_option('Pasaporte')
        for k,v in dict(names='Nuevo',firstSurname='Ejemplo',birthDate='1990-01-01',number='00B'+str(n),
                        email='test@example.org',phone='3001234567').items():
            last.locator(f'[name={k}]').fill(v)
    expect(g.locator('#add')).to_be_hidden()
    g.click('[type=submit]')
    expect(g.locator('h1')).to_have_text('Cambios guardados')
    h.click('#refresh')
    expect(h.locator('main strong')).to_have_text('6 de 6 huéspedes')
    expect(h.locator('article').first).to_contain_text('Actualizado')
    expect(h.locator('main')).to_contain_text('ABC123')
    expect(h.locator('#link')).to_have_count(0)
    h.on('dialog',lambda dialog: dialog.accept())
    g.goto(h.url+'#'+'a'*32)
    expect(g.locator('[name=code]')).to_be_visible()
    assert g.url == link
    h.click('#delete')
    h.wait_for_selector('#new')
    browser.close()
