from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    h = browser.new_page()
    h.set_default_timeout(3500)
    h.goto("http://127.0.0.1:8080/")
    h.fill('[name=key]', Path('.local-host').read_text())
    h.click('button')
    h.click('#new')
    for k,v in dict(unit='Demo 402',reference='TEST',expected='4',start='2035-04-01T15:00',end='2035-04-04T11:00').items():
        h.fill(f'[name={k}]',v)
    h.click('[type=submit]')
    code=h.inner_text('#secret')
    link=h.locator('p').filter(has_text='Enlace válido').inner_text().splitlines()[-1]
    g=browser.new_page(viewport={'width':375,'height':812})
    g.set_default_timeout(3500)
    for start,count in [(0,2),(0,2),(2,4)]:
        g.goto(link)
        g.reload()
        g.fill('[name=code]',code)
        g.click('button')
        for k,v in dict(residence='Cali',origin='Bogotá',purpose='Turismo').items():
            g.fill(f'[name={k}]',v)
        g.click('#add')
        for i in range(2):
            a=g.locator('article').nth(i)
            a.locator('select').select_option('Pasaporte')
            for k,v in dict(names=f'Demo{start+i}',surnames='Ejemplo',number=f'00A{start+i}',email='test@example.org',phone='+573000000000',ownOrigin='Pereira' if i else '').items():
                a.locator(f'[name={k}]').fill(v)
        assert g.evaluate('document.documentElement.scrollWidth<=375')
        g.click('[type=submit]')
        expect(g.locator('h1')).to_have_text('Envío recibido')
        h.click('#refresh')
        expect(h.locator('main strong')).to_have_text(f'{count} de 4 huéspedes')
        expect(h.locator('article').first).to_contain_text('00A0')
        expect(h.locator('article').nth(1)).to_contain_text('Pereira')
        print(count,'of 4')
    h.locator('[name=particular]').first.click()
    expect(h.locator('article').first).to_contain_text('Pendiente en Vecindapp')
    h.locator('[name=approved]').first.click()
    expect(h.locator('article .tag').first).to_have_text('Aprobado')
    h.on('dialog',lambda dialog: dialog.accept())
    h.click('#delete')
    h.wait_for_selector('#new')
    browser.close()
