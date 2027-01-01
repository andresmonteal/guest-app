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
    first_code=h.inner_text('#secret')
    link=h.inner_text('#address')
    assert link == h.url+'booking'
    h.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})")
    h.click('#link')
    assert h.evaluate('window.copied')==link
    h.click('#generate')
    expect(h.locator('dialog [type=checkbox]')).to_have_count(0)
    h.click('dialog [type=submit]')
    expect(h.locator('#secret')).not_to_have_text(first_code)
    code=h.inner_text('#secret')
    h.click('#code')
    assert h.evaluate('window.copied')==code
    g=browser.new_page(viewport={'width':int(os.getenv('GUEST_WIDTH','375')),'height':812})
    g.set_default_timeout(3500)
    for start,count in [(0,2),(0,2),(2,4)]:
        g.goto(link)
        g.reload()
        g.fill('[name=code]',code.lower().replace('-',' '))
        g.click('[type=submit]')
        expect(g.locator('#percent')).to_have_text('0%')
        g.click('#nextField')
        expect(g.locator('[name=purpose]')).to_be_focused()
        g.select_option('[name=purpose]', 'Turismo y vacaciones')
        g.click('.fold')
        g.click('#nextField')
        expect(g.locator('[name=type]')).to_be_focused()
        expect(g.locator('.fold')).to_have_attribute('aria-expanded','true')
        assert 0 < int(g.inner_text('#percent')[:-1]) < 100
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
        expect(g.locator('#percent')).to_have_text('100%')
        expect(g.locator('#nextField')).to_be_hidden()
        g.click('#add')
        expect(g.locator('.folded')).to_have_count(2)
        assert int(g.inner_text('#percent')[:-1]) < 100
        g.locator('.remove').last.click()
        expect(g.locator('#percent')).to_have_text('100%')
        assert g.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
        g.click('[type=submit]')
        expect(g.locator('h1')).to_have_text('Envío recibido')
        h.click('#refresh')
        expect(h.locator('main strong')).to_have_text(f'{count} de 4 huéspedes')
        expect(h.locator('article').first).to_contain_text('00A0')
        expect(h.locator('article').nth(1)).to_contain_text('Madrid, España')
        expect(h.locator('article').nth(1)).to_contain_text('+34612345678')
        expect(h.locator('article .minor')).to_have_count(count//2)
        expect(h.locator('main')).to_contain_text('2035-04-01 15:00 → 2035-04-04 11:00')
        if start:
            expect(h.locator('article').last).to_contain_text('Bogotá, Colombia')
            expect(h.locator('article').last).to_contain_text('+573001234567')
        print(count,'of 4')
    expect(h.locator('[type=checkbox]')).to_have_count(0)
    expect(h.locator('main')).not_to_contain_text('Vecindapp')
    h.locator('.person .copyIcon').first.click()
    row=h.evaluate('window.copied')
    assert 'Demo 402' in row and '00A0' in row and '00A1' not in row
    h.set_viewport_size({'width':375,'height':812})
    assert h.evaluate('document.documentElement.scrollWidth<=375')
    g.reload()
    g.fill('[name=code]',code)
    g.click('[type=submit]')
    expect(g.locator('output')).to_contain_text('inactivo')
    h.click('#generate')
    h.fill('dialog [name=limit]','6')
    h.check('dialog [type=checkbox]')
    h.click('dialog [type=submit]')
    expect(h.locator("main")).to_contain_text("Edición del grupo")
    group_code=h.inner_text('#secret')
    g.reload()
    g.fill('[name=code]',group_code)
    g.click('[type=submit]')
    expect(g.locator('h1')).to_have_text('Corrige tu reserva')
    expect(g.locator('article')).to_have_count(4)
    expect(g.locator('#percent')).to_have_text('100%')
    expect(g.locator('.folded')).to_have_count(3)
    g.locator('.fold').nth(1).click()
    expect(g.locator('article').nth(1).locator('[name=origin]')).to_be_visible()
    expect(g.locator('[name=names]').first).to_have_value('Demo0')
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
    expect(h.locator('#revoke')).to_have_count(0)
    viewer = browser.new_page()
    viewer.set_default_timeout(3500)
    bookings = h.evaluate("api('list')")
    viewer.route('**/api/registration', lambda route: route.fulfill(json={"readOnly": True, "bookings": bookings}))
    viewer.goto(h.url)
    expect(viewer.locator('main')).to_contain_text('Solo lectura')
    expect(viewer.locator('#new')).to_have_count(0)
    viewer.click('[data-period=upcoming]')
    viewer.click('#results button')
    viewer.click('#refresh')
    expect(viewer.locator('article').first).to_contain_text('Actualizado')
    expect(viewer.locator('#generate,#revoke,#delete,.copyIcon')).to_have_count(0)
    viewer.close()
    h.on('dialog',lambda dialog: dialog.accept())
    g.goto(h.url+'#'+'a'*32)
    expect(g.locator('[name=code]')).to_be_visible()
    assert g.url == link
    h.click('#back')
    expect(h.locator('[data-period=upcoming]')).to_have_attribute('aria-pressed','true')
    def check_card():
        expect(h.locator('#results h2')).to_have_text('Abr 1 – 4')
        expect(h.locator('#results small')).to_have_text('Demo 402 · TEST')
        expect(h.locator('#results .tag')).to_have_count(0)

    check_card()
    for start,end,expected in [
        ('2027-01-07','2027-01-13','Ene 7 – 13'),
        ('2027-01-29','2027-02-05','Ene 29 – Feb 5'),
        ('2027-12-30','2028-01-02','Dic 30, 2027 – Ene 2, 2028'),
    ]:
        assert h.evaluate('b => shortDates(b)',dict(start=start+'T15:00',end=end+'T11:00')) == expected
    h.clock.set_fixed_time('2035-04-01T04:59:00Z')
    h.click('[data-period=today]')
    expect(h.locator('#results')).to_contain_text('No hay reservas')
    for instant in ['01T05:00','01T20:00','04T15:59']:
        h.clock.set_fixed_time('2035-04-'+instant+':00Z')
        h.click('[data-period=today]')
        check_card()
    h.clock.set_fixed_time('2035-04-04T16:00:00Z')
    h.click('[data-period=today]')
    expect(h.locator('#results')).to_contain_text('No hay reservas')
    h.click('[data-period=past]')
    check_card()
    h.click('#results button')
    h.click('#delete')
    h.wait_for_selector('#new')
    browser.close()
