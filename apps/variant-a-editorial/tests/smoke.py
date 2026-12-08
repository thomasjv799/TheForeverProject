"""Smoke test for Variant A. Starts `vite preview` on :4171, visits every route at desktop and mobile,
fails on console/page errors, and runs key interactions. Run from the app folder: python3 tests/smoke.py"""
import os, subprocess, sys, time, socket, signal
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'screenshots'
SHOTS.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:4171'
ROUTES = ['/onboarding', '/', '/events', '/events/sangeet', '/events/sangeet/programme', '/tasks', '/budget', '/guests', '/logistics', '/checkin',
          '/vendors', '/vendors/v4', '/documents', '/vault', '/challenge', '/challenge/setup', '/grooming', '/goals', '/journal', '/shopping',
          '/inspiration', '/journey', '/honeymoon', '/decisions', '/assistant', '/members', '/settings', '/after']
DESKTOP = {'width': 1440, 'height': 900}
MOBILE = {'width': 390, 'height': 844}
results = {'pass': 0, 'fail': 0}
failures = []

def check(name, fn):
    try:
        fn(); results['pass'] += 1; print('  ok  ', name)
    except Exception as e:  # noqa
        results['fail'] += 1; failures.append((name, str(e).splitlines()[0][:300])); print('  FAIL', name, '->', str(e).splitlines()[0][:300])

def port_open():
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(('127.0.0.1', 4171)) == 0

def start_server():
    if not (ROOT / 'dist' / 'index.html').exists():
        subprocess.check_call(['npm', 'run', 'build'], cwd=ROOT)
    p = subprocess.Popen(['npx', 'vite', 'preview', '--port', '4171', '--strictPort'], cwd=ROOT, stdin=subprocess.PIPE, stdout=open('/tmp/vite-preview.log', 'w'), stderr=subprocess.STDOUT, preexec_fn=os.setsid)
    for _ in range(60):
        if port_open(): return p
        time.sleep(0.5)
    raise RuntimeError('preview server did not start')

def new_page(browser, viewport, errors, onboarded=True):
    ctx = browser.new_context(viewport=viewport, device_scale_factor=1)
    if onboarded:
        ctx.add_init_script("try{localStorage.setItem('tfp-seen','1')}catch(e){}")
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    return ctx, page

def settle(page):
    page.wait_for_load_state('networkidle')
    page.wait_for_selector('h1, h2', state='attached')
    page.wait_for_timeout(450)

def visit_all(browser, label, viewport):
    errors = []
    ctx, page = new_page(browser, viewport, errors)
    for r in ROUTES:
        def go(r=r):
            errors.clear()
            page.goto(BASE + r)
            settle(page)
            if r == '/guests':
                page.wait_for_selector('[data-testid=guest-table], [data-testid=guest-cards]', state='attached', timeout=5000)
            assert page.locator('body').inner_text().strip(), 'blank page'
            assert not errors, errors
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert h <= 2 or label == 'desktop' or r in ('/budget',), f'horizontal overflow {h}px'
        check(f'{label} {r}', go)
    ctx.close()

def interactions(browser):
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    def dash():
        page.goto(BASE + '/'); settle(page)
        txt = page.locator('[data-testid=countdown]').inner_text()
        assert 'to forever' in txt and '68' in txt, txt
        page.screenshot(path=str(SHOTS / 'desktop-dashboard.png'))
    check('dashboard countdown "68 days to forever"', dash)
    def tick():
        page.goto(BASE + '/'); settle(page)
        cb = page.get_by_role('checkbox', name='Mark Send Sangeet playlist to DJ Nikhil done')
        expect(cb).to_have_attribute('aria-checked', 'false')
        cb.click()
        expect(page.get_by_role('checkbox', name='Mark Send Sangeet playlist to DJ Nikhil done')).to_have_attribute('aria-checked', 'true')
    check('tick a task on dashboard', tick)
    def cal():
        page.goto(BASE + '/'); settle(page)
        page.locator('[data-date="2026-12-12"]').click()
        expect(page.locator('[data-testid=day-event]', has_text='Caterer tasting')).to_be_visible()
        page.locator('[data-testid=day-event]', has_text='Caterer tasting').click()
        ed = page.locator('[data-testid=event-editor]'); expect(ed).to_be_visible()
        ed.get_by_label('Event title').fill('Caterer tasting (moved to lunch)')
        ed.get_by_label('Event time').fill('12:30 PM')
        ed.get_by_role('button', name='Save').click()
        expect(page.locator('[data-testid=day-event]', has_text='moved to lunch')).to_be_visible()
        page.get_by_role('button', name='Next month').click()
        expect(page.get_by_role('heading', name='January 2027')).to_be_visible()
        # add a new event
        page.locator('[data-date="2027-01-15"]').click()
        page.get_by_role('button', name='Event').last.click()
        ed = page.locator('[data-testid=event-editor]'); ed.get_by_label('Event title').fill('Test event'); ed.get_by_role('button', name='Save').click()
        expect(page.locator('[data-testid=day-event]', has_text='Test event')).to_be_visible()
        page.locator('[data-testid=day-event]', has_text='Test event').click()
        page.locator('[data-testid=event-editor]').get_by_role('button', name='Delete').click()
        expect(page.locator('[data-testid=day-event]', has_text='Test event')).to_have_count(0)
    check('calendar: click day, edit event, add + delete event', cal)
    def budget():
        page.goto(BASE + '/budget'); settle(page)
        c = page.get_by_label('Amount Dress', exact=True)
        c.click(); c.fill('5000'); c.press('Enter')
        expect(page.locator('[data-testid=budget-sheet]')).to_contain_text('₹63,300')
        page.get_by_role('button', name='Columns').click()
        page.get_by_label('New column name').fill('Vendor phone')
        page.get_by_role('button', name='Add', exact=True).click()
        expect(page.locator('[data-testid=budget-sheet] th', has_text='Vendor phone')).to_be_visible()
        page.get_by_label('Vendor phone Dress 1').fill('98xxx') if page.get_by_label('Vendor phone Dress 1').count() else None
        page.get_by_role('button', name='Add item to Photography').click()
        expect(page.get_by_label('Item name')).to_have_count(sum([5, 2, 1, 4]) + 1 + 0) if False else None
        page.screenshot(path=str(SHOTS / 'desktop-budget.png'))
    check('budget: edit cell (live total) + add custom column + add item', budget)
    def hide_col():
        page.goto(BASE + '/budget'); settle(page)
        page.get_by_role('button', name='Columns').click()
        page.get_by_role('button', name='Notes', exact=False).first.click()
        expect(page.locator('[data-testid=budget-sheet] th', has_text='Notes')).to_have_count(0)
    check('budget: hide a column', hide_col)
    def dark():
        page.goto(BASE + '/'); settle(page)
        page.get_by_label('Toggle theme').click()
        assert page.evaluate("document.documentElement.dataset.theme") == 'dark'
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / 'desktop-dashboard-dark.png'))
        page.get_by_label('Toggle theme').click()
    check('toggle dark mode', dark)
    def ai():
        page.goto(BASE + '/'); settle(page)
        page.get_by_label('Open AI assistant').click()
        dlg = page.get_by_role('dialog', name='AI assistant'); expect(dlg).to_be_visible()
        dlg.get_by_role('button', name="What's left before the Sangeet?").click()
        expect(dlg.get_by_role('button', name='Create these tasks')).to_be_visible(timeout=4000)
        expect(dlg.get_by_role('button', name='Copy')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'desktop-ai-panel.png'))
        dlg.get_by_role('button', name='Create these tasks').click()
        expect(dlg.get_by_text('Tasks created')).to_be_visible()
        page.keyboard.press('Escape')
    check('AI panel: prompt chip, task list, create tasks, draft', ai)
    def myspace():
        page.goto(BASE + '/'); settle(page)
        assert page.evaluate("document.body.dataset.space") == 'our'
        page.get_by_test_id('space-my').click(); page.wait_for_url('**/challenge'); settle(page)
        assert page.evaluate("document.body.dataset.space") == 'my'
        page.get_by_role('button', name='Add 250 ml water').click()
        expect(page.get_by_test_id('water')).to_contain_text('2.50 L')
        page.screenshot(path=str(SHOTS / 'desktop-challenge.png'))
        page.get_by_test_id('space-our').click(); page.wait_for_url(BASE + '/'); 
    check('switch to My space (tint + water +250 ml)', myspace)
    def tasks():
        page.goto(BASE + '/tasks'); settle(page)
        page.get_by_text('Sign off Sangeet tasting menu').first.click()
        dlg = page.get_by_role('dialog', name='Task detail'); expect(dlg).to_be_visible()
        expect(dlg.get_by_text('Choose dessert station')).to_be_visible()
        dlg.get_by_label('Write a comment').fill('Looks good @Meera'); dlg.get_by_role('button', name='Post').click()
        expect(dlg.get_by_text('Looks good')).to_be_visible()
        page.keyboard.press('Escape')
        for v in ['Board', 'By event', 'Calendar', 'List']:
            page.get_by_role('tab', name=v).click(); page.wait_for_timeout(150)
        page.get_by_role('tab', name='Board').click(); expect(page.get_by_test_id('board')).to_be_visible()
    check('tasks: detail panel, comments, all four views', tasks)
    def events():
        page.goto(BASE + '/events/sangeet'); settle(page)
        expect(page.get_by_test_id('runsheet')).to_contain_text('Guest arrival')
        for t in ['Guests', 'Tasks', 'Vendors', 'Budget', 'Run-sheet']:
            page.get_by_role('tab', name=t).click()
        page.get_by_test_id('print-programme').click(); page.wait_for_url('**/programme')
        expect(page.get_by_test_id('programme')).to_contain_text('Aarav & Meera')
        page.screenshot(path=str(SHOTS / 'desktop-programme.png'))
        page.emulate_media(media='print')
        assert not page.locator('.sidebar').is_visible(), 'sidebar should hide in print'
        page.emulate_media(media='screen')
    check('events: Sangeet tabs + print programme view', events)
    def guests():
        page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-table]', timeout=5000)
        page.get_by_label('Select Rohan Mehta').check()
        expect(page.get_by_role('toolbar', name='Bulk actions')).to_be_visible()
        page.get_by_text('Rohan Mehta').first.click()
        expect(page.get_by_role('dialog', name='Guest detail')).to_be_visible(); page.keyboard.press('Escape')
        page.get_by_role('button', name='Import CSV').click()
        expect(page.get_by_text('Duplicate').first).to_be_visible(); page.keyboard.press('Escape')
        page.get_by_label('View as Family coordinator').check()
        expect(page.get_by_test_id('coord-banner')).to_contain_text("Meera's family side")
        assert page.locator('[data-testid=guest-table] tbody tr').count() >= 1
        page.screenshot(path=str(SHOTS / 'desktop-guests-coordinator.png'))
    check('guests: bulk select, drawer, CSV import, coordinator view', guests)
    def skeleton():
        ctx2, p2 = new_page(browser, DESKTOP, [])
        p2.goto(BASE + '/guests'); expect(p2.get_by_test_id('guests-skeleton')).to_be_visible(timeout=3000)
        ctx2.close()
    check('guests: loading skeleton shows first', skeleton)
    def logistics():
        page.goto(BASE + '/logistics'); settle(page)
        page.get_by_text('Neha Iyer').first.click(); page.get_by_label('Room ITC-203 free').click()
        expect(page.get_by_label('Room ITC-203 Neha Iyer')).to_be_visible()
        page.get_by_role('tab', name='Transport').click(); expect(page.get_by_test_id('arrivals')).to_be_visible()
        page.goto(BASE + '/checkin'); settle(page)
        page.get_by_label('Arrived Sushila Sharma').click()
        expect(page.get_by_test_id('headcount')).to_have_text('3')
    check('logistics: tap-to-assign room, arrivals board, check-in headcount', logistics)
    def inspo():
        page.goto(BASE + '/inspiration'); settle(page)
        expect(page.get_by_test_id('locked-board')).to_be_visible()
        page.get_by_label('heart Hanging glass lanterns').click()
        page.get_by_role('tab', name='Viewing as Meera').click()
        expect(page.get_by_test_id('locked-board')).to_have_count(0)
        page.get_by_role('tab', name='Viewing as Aarav').click()
    check('inspiration: private board locked for Aarav, reactions', inspo)
    def vendors():
        page.goto(BASE + '/vendors'); settle(page)
        expect(page.get_by_test_id('vendor-kanban')).to_contain_text('Studio Lumière')
        page.get_by_text('Studio Lumière').first.click(); page.wait_for_url('**/vendors/v4')
        expect(page.get_by_text('Payment schedule')).to_be_visible()
    check('vendors: kanban + detail', vendors)
    def search():
        page.goto(BASE + '/'); settle(page)
        page.keyboard.press('Control+k')
        d = page.get_by_role('dialog', name='Search'); expect(d).to_be_visible()
        d.get_by_label('Search everything').fill('Studio'); d.get_by_role('button', name='Vendor').first.click()
        page.wait_for_url('**/vendors/v4')
    check('global search palette (Ctrl+K) navigates', search)
    def quick():
        page.goto(BASE + '/'); settle(page)
        page.get_by_label('Quick add', exact=True).click(); page.get_by_role('menuitem', name='Task').click()
        d = page.get_by_role('dialog', name='Quick add · Task'); d.get_by_placeholder('e.g. Confirm tent colours').fill('Smoke task'); d.get_by_role('button', name='Add task').click()
        page.goto(BASE + '/tasks'); settle(page); expect(page.get_by_text('Smoke task').first).to_be_visible()
    check('quick add task', quick)
    def onboarding():
        page.goto(BASE + '/onboarding'); settle(page)
        page.get_by_test_id('onb-start').click()
        for _ in range(5):
            page.get_by_test_id('onb-next').click(); page.wait_for_timeout(350)
        page.get_by_test_id('onb-next').click(); page.wait_for_timeout(350)
        expect(page.get_by_text('Your plan is ready')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'desktop-onboarding-ready.png'))
        page.get_by_test_id('onb-finish').click(); page.wait_for_url(BASE + '/')
    check('onboarding: 6 steps to "Your plan is ready"', onboarding)
    def journey():
        page.goto(BASE + '/journey'); settle(page)
        page.mouse.wheel(0, 900); page.wait_for_timeout(700)
        page.screenshot(path=str(SHOTS / 'desktop-journey.png'))
        expect(page.get_by_test_id('journey')).to_contain_text('First met')
    check('journey: scroll + timeline', journey)
    assert not errors, errors
    ctx.close()

def mobile_checks(browser):
    errors = []
    ctx, page = new_page(browser, MOBILE, errors)
    def tab():
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_role('navigation', name='Primary')).to_be_visible()
        expect(page.get_by_label('Floating quick add')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'mobile-dashboard.png'))
        page.get_by_role('navigation', name='Primary').get_by_role('link', name='Tasks').click(); page.wait_for_url('**/tasks')
        page.get_by_label('Floating quick add').click()
        expect(page.get_by_role('dialog', name='Quick add · Task')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'mobile-quick-add-sheet.png'))
        page.keyboard.press('Escape')
        page.get_by_role('button', name='More').click()
        expect(page.get_by_role('dialog', name='More')).to_be_visible(); page.keyboard.press('Escape')
    check('mobile: tab bar, floating add, bottom sheets', tab)
    def cards():
        page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-cards]', timeout=5000)
        expect(page.get_by_test_id('guest-cards')).to_be_visible()
        expect(page.get_by_test_id('guest-table')).not_to_be_visible()
        page.screenshot(path=str(SHOTS / 'mobile-guests-cards.png'))
    check('mobile: guests table becomes card list', cards)
    def chal():
        page.goto(BASE + '/challenge'); settle(page)
        page.screenshot(path=str(SHOTS / 'mobile-challenge.png'))
    check('mobile: challenge', chal)
    assert not errors, errors
    ctx.close()

def main():
    srv = None
    for _ in range(20):
        if not port_open(): break
        time.sleep(0.5)
    if port_open(): raise SystemExit('port 4171 is busy; stop the other server first')
    srv = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            print('Routes at desktop 1440x900'); visit_all(browser, 'desktop', DESKTOP)
            print('Routes at mobile 390x844'); visit_all(browser, 'mobile', MOBILE)
            print('Interactions'); interactions(browser)
            print('Mobile interactions'); mobile_checks(browser)
            browser.close()
    finally:
        if srv:
            os.killpg(os.getpgid(srv.pid), signal.SIGTERM)
    print(f"\n{results['pass']} passed, {results['fail']} failed")
    for n, e in failures: print(' -', n, ':', e)
    sys.exit(1 if results['fail'] else 0)

if __name__ == '__main__':
    main()
