"""Smoke test for Variant C · Studio. Run: python3 tests/smoke.py (starts its own `vite preview` on :4173)."""
import os, re, signal, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'screenshots')
BASE = 'http://localhost:4173'
ROUTES = ['/', '/onboarding', '/events', '/events/sangeet', '/events/calendar', '/tasks', '/budget', '/guests', '/logistics', '/vendors', '/vendors/v4', '/documents',
          '/shopping', '/inspiration', '/decisions', '/journey', '/honeymoon', '/challenge', '/grooming', '/goals', '/journal', '/ai', '/settings', '/home-space']
IGNORE = re.compile(r'webgl|WebGL|GPU stall|GL Driver|swiftshader|Failed to load resource.*favicon', re.I)
results = {'passed': 0, 'failed': []}
errors = []

def check(name, fn):
    try:
        fn(); results['passed'] += 1; print('  ok  ', name)
    except Exception as e:  # noqa
        results['failed'].append((name, str(e).splitlines()[0][:300])); print('  FAIL', name, '->', str(e).splitlines()[0][:300])

def wire(page, tag):
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'[{tag}] console.{m.type}: {m.text}') if m.type == 'error' and not IGNORE.search(m.text) else None)

def server():
    p = subprocess.Popen(['npx', 'vite', 'preview', '--port', '4173', '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, preexec_fn=os.setsid)
    for _ in range(60):
        try: urllib.request.urlopen(BASE, timeout=1); return p
        except Exception: time.sleep(0.5)
    os.killpg(os.getpgid(p.pid), signal.SIGTERM); raise RuntimeError('preview did not start')

def drag(page, src, dst, dy=40):
    a = src.bounding_box(); b = dst.bounding_box()
    page.mouse.move(a['x'] + a['width'] / 2, a['y'] + a['height'] / 2); page.mouse.down()
    page.mouse.move(a['x'] + a['width'] / 2 + 12, a['y'] + a['height'] / 2 + 12, steps=4)
    page.mouse.move(b['x'] + b['width'] / 2, b['y'] + dy, steps=14); page.wait_for_timeout(150); page.mouse.up(); page.wait_for_timeout(300)

def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv = server()
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            # ---------- every route, both viewports ----------
            for tag, vp in (('desktop', {'width': 1440, 'height': 900}), ('mobile', {'width': 390, 'height': 844})):
                ctx = br.new_context(viewport=vp, device_scale_factor=1, has_touch=(tag == 'mobile')); page = ctx.new_page(); wire(page, tag)
                for r in ROUTES:
                    def visit(r=r):
                        page.goto(BASE + r); page.wait_for_selector('main, h1, .disp', timeout=10000); page.wait_for_timeout(250)
                        assert page.locator('body').inner_text().strip(), 'blank page'
                        if r != '/onboarding': expect(page.locator('.main')).to_be_visible()
                    check(f'{tag} route {r}', visit)
                if tag == 'desktop':
                    page.goto(BASE + '/'); page.wait_for_timeout(1500); page.screenshot(path=f'{SHOTS}/dashboard-editorial.png')
                    mode = page.locator('[data-3d]').first.get_attribute('data-3d'); print('  hero mode:', mode)
                ctx.close()

            # ---------- desktop interactions ----------
            ctx = br.new_context(viewport={'width': 1440, 'height': 900}); page = ctx.new_page(); wire(page, 'interact')
            page.goto(BASE + '/'); page.wait_for_selector('.disp')

            def cmdk():
                page.keyboard.press('Control+k'); inp = page.get_by_placeholder(re.compile('Search guests')); expect(inp).to_be_visible()
                inp.fill('Rohan'); item = page.locator('[cmdk-item]', has_text='Rohan').first; expect(item).to_be_visible(); page.screenshot(path=f'{SHOTS}/command-palette.png')
                item.click(); page.wait_for_url(re.compile('/guests')); expect(page.get_by_role('heading', name='Guests')).to_be_visible()
            check('cmd+K open, search, jump', cmdk)

            def gshort():
                page.goto(BASE + '/'); page.wait_for_selector('.disp'); page.keyboard.press('g'); page.keyboard.press('t'); page.wait_for_url(re.compile('/tasks$'))
                page.keyboard.press('g'); page.keyboard.press('b'); page.wait_for_url(re.compile('/budget$'))
            check('g t / g b shortcuts', gshort)

            def newshort():
                page.keyboard.press('n'); page.keyboard.press('t'); expect(page.get_by_role('dialog', name='New task')).to_be_visible(); page.keyboard.press('Escape')
                expect(page.get_by_role('dialog', name='New task')).to_have_count(0)
            check('n t opens new task', newshort)

            def help_():
                page.keyboard.press('?'); expect(page.get_by_role('dialog', name='Keyboard shortcuts')).to_be_visible(); page.screenshot(path=f'{SHOTS}/shortcuts.png'); page.keyboard.press('Escape')
            check('? cheat-sheet', help_)

            def collapse():
                page.keyboard.press('['); expect(page.locator('.sidebar.collapsed')).to_have_count(1); page.keyboard.press('['); expect(page.locator('.sidebar.collapsed')).to_have_count(0)
            check('[ collapses sidebar', collapse)

            def layouts():
                page.goto(BASE + '/')
                page.get_by_role('tab', name='Command').click(); expect(page.get_by_text("Today's agenda")).to_be_visible(); page.screenshot(path=f'{SHOTS}/dashboard-command.png')
                page.get_by_role('tab', name='Couple').click(); expect(page.get_by_text('Together in')).to_be_visible(); page.screenshot(path=f'{SHOTS}/dashboard-couple.png')
                page.reload(); page.wait_for_selector('.disp'); expect(page.get_by_text('Together in')).to_be_visible()  # persisted
                page.get_by_role('tab', name='Editorial').click(); expect(page.get_by_text('days to forever')).to_be_visible()
            check('dashboard layouts switch + persist', layouts)

            def kanban():
                page.goto(BASE + '/tasks'); page.get_by_role('tab', name='Board').click(); page.wait_for_selector('[data-testid=col-done]')
                card = page.locator('[data-testid=kcard][data-id=t2]'); expect(card).to_have_count(1)
                drag(page, card, page.locator('[data-testid=col-done]'))
                expect(page.locator('[data-testid=col-done] [data-id=t2]')).to_have_count(1); page.screenshot(path=f'{SHOTS}/tasks-board.png')
            check('drag task card todo -> done', kanban)

            def toast_undo():
                page.get_by_role('tab', name='List').click(); page.get_by_role('checkbox', name='Toggle Send Sangeet playlist to DJ Nikhil').click()
                undo = page.get_by_role('button', name='Undo'); expect(undo.first).to_be_visible(); undo.first.click(); expect(page.get_by_text('Undone').first).to_be_visible()
            check('toast with Undo', toast_undo)

            def task_detail():
                page.goto(BASE + '/tasks?open=t1'); expect(page.get_by_test_id('task-detail')).to_contain_text('Sign off Sangeet tasting menu')
                page.get_by_label('Comment').fill('@Meera sounds good'); page.get_by_role('button', name='Post').click(); expect(page.get_by_test_id('task-detail')).to_contain_text('sounds good')
                page.locator('[data-testid=task-detail] input[type=date]').fill('2026-12-20'); expect(page.get_by_test_id('task-detail')).to_contain_text('moved due date'); page.screenshot(path=f'{SHOTS}/task-detail.png')
            check('task detail: comment + due date history', task_detail)

            def budget():
                page.goto(BASE + '/budget'); before = page.get_by_test_id('grand-amount').inner_text()
                c = page.get_by_label('Photographer amount'); c.fill('80000'); c.press('Enter'); page.wait_for_timeout(200)
                after = page.get_by_test_id('grand-amount').inner_text(); assert before != after, f'total did not change {before} {after}'
                page.get_by_role('button', name='Columns').click(); page.get_by_label('Custom column name').fill('Invoice no.'); page.get_by_role('button', name='Add', exact=True).click()
                expect(page.get_by_test_id(re.compile('colhead-c_'))).to_have_text('Invoice no.')
                page.screenshot(path=f'{SHOTS}/budget.png')
                page.get_by_label('Show Notes').click(); expect(page.get_by_test_id('colhead-note')).to_have_count(0)
            check('budget: edit cell + live totals + custom column + hide column', budget)

            def guests():
                page.goto(BASE + '/guests'); page.get_by_role('button', name='Coordinator preview').click(); expect(page.get_by_test_id('preview-banner')).to_contain_text('Exit preview')
                assert page.locator('[data-testid=guest-table] tbody tr').count() > 0
                assert page.locator('[data-testid=guest-table] tbody tr', has_text="Groom's").count() == 0, 'groom side visible in preview'
                page.screenshot(path=f'{SHOTS}/guests-preview.png'); page.get_by_role('button', name='Exit preview').click(); expect(page.get_by_test_id('preview-banner')).to_have_count(0)
            check('guests: coordinator preview + exit', guests)

            def csv():
                page.goto(BASE + '/guests'); page.get_by_role('button', name='Import CSV').click(); page.get_by_role('button', name='Use sample file').click()
                expect(page.get_by_test_id('import-summary')).to_contain_text('58 new'); expect(page.get_by_test_id('import-summary')).to_contain_text('4 possible duplicates'); expect(page.get_by_test_id('import-summary')).to_contain_text('2 missing phone')
                page.screenshot(path=f'{SHOTS}/guests-import.png'); page.get_by_role('button', name=re.compile('Import \\d+ guests')).click(); expect(page.get_by_text('58 guests imported')).to_be_visible()
            check('guests: CSV import duplicate review', csv)

            def seating():
                page.goto(BASE + '/logistics'); page.wait_for_selector('[data-testid=hh-chip]'); page.wait_for_timeout(1200); page.screenshot(path=f'{SHOTS}/logistics-seating.png')
                chip = page.locator('[data-testid=unseated] [data-testid=hh-chip]').first; n = page.locator('[data-testid=unseated] [data-testid=hh-chip]').count()
                drag(page, chip, page.locator('[data-testid=table-drop][data-table=T4]'), dy=14)
                assert page.locator('[data-testid=unseated] [data-testid=hh-chip]').count() == n - 1, 'household not seated'
                page.get_by_role('tab', name='Hotel rooms').click(); page.wait_for_selector('[data-testid=room]'); g = page.locator('[data-testid=room-pool] [data-testid=guest-chip]').first
                if g.count(): 
                    m = page.locator('[data-testid=room-pool] [data-testid=guest-chip]').count(); drag(page, g, page.locator('[data-room=ITC-205]')); assert page.locator('[data-testid=room-pool] [data-testid=guest-chip]').count() == m - 1, 'guest not roomed'
                page.get_by_role('tab', name='Check-in mode').click(); page.get_by_role('button', name='Mark arrived').first.click(); expect(page.get_by_test_id('headcount')).to_be_visible()
            check('logistics: seat household, assign room, check-in', seating)

            def other():
                page.goto(BASE + '/vendors'); drag(page, page.locator('[data-testid=kcard][data-id=v8]'), page.locator('[data-testid=col-contacted]')); expect(page.locator('[data-testid=col-contacted] [data-id=v8]')).to_have_count(1)
                page.goto(BASE + '/inspiration'); page.get_by_role('tab', name=re.compile('Outfit reveal')).click(); expect(page.get_by_test_id('locked-board')).to_be_visible()
                page.goto(BASE + '/challenge'); page.get_by_role('button', name='Nudge Meera').click(); expect(page.get_by_text('Nudge sent to Meera')).to_be_visible()
                page.goto(BASE + '/journal'); expect(page.get_by_text('never shared with the AI')).to_be_visible()
            check('vendors dnd, locked board, nudge, journal privacy', other)

            def ai():
                page.get_by_role('button', name='Ask Forever').first.click(); expect(page.get_by_text('Sees Our space only')).to_be_visible()
                page.get_by_role('button', name="What's left before the Sangeet?").click(); page.get_by_role('button', name='Create these tasks').click(); expect(page.get_by_text('3 tasks added to Sangeet')).to_be_visible()
                page.get_by_role('button', name='Copy').click(); expect(page.get_by_text('Draft copied')).to_be_visible(); page.screenshot(path=f'{SHOTS}/ai-panel.png')
            check('AI panel: chips, create tasks, copy draft', ai)

            def dark():
                page.keyboard.press('Escape'); page.get_by_role('button', name='Toggle theme').click(); assert page.evaluate('document.documentElement.dataset.theme') == 'dark'
                page.goto(BASE + '/'); page.wait_for_timeout(600); assert page.evaluate('document.documentElement.dataset.theme') == 'dark'; page.screenshot(path=f'{SHOTS}/dashboard-dark.png')
                page.get_by_role('button', name='Toggle theme').click()
            check('dark mode toggles + persists', dark)

            def notif():
                page.goto(BASE + '/'); page.get_by_role('button', name='Notifications').click(); page.wait_for_timeout(300); page.screenshot(path=f'{SHOTS}/notifications.png'); expect(page.locator('.pop')).to_contain_text('Confirmed 12 guests'); page.get_by_role('button', name='Mark all read').click()
            check('notifications popover', notif)

            def onboarding():
                page.goto(BASE + '/onboarding'); page.get_by_role('button', name='Begin').click()
                for _ in range(6): page.get_by_role('button', name=re.compile('Continue|Finish')).click()
                expect(page.get_by_text('Your plan is ready')).to_be_visible(); page.get_by_role('button', name='Go to my dashboard').click(); page.wait_for_url(BASE + '/')
            check('onboarding 6 steps -> plan ready', onboarding)
            ctx.close()

            # ---------- static fallback: no WebGL + reduced motion ----------
            br2 = pw.chromium.launch(args=['--disable-3d-apis', '--disable-gpu'])
            for tag, kw in (('no-webgl', {}), ('reduced-motion', {'reduced_motion': 'reduce'})):
                b = br2 if tag == 'no-webgl' else br
                c2 = b.new_context(viewport={'width': 1440, 'height': 900}, **kw); p2 = c2.new_page(); wire(p2, tag)
                def fb(p2=p2, tag=tag):
                    p2.goto(BASE + '/'); p2.wait_for_selector('.disp'); expect(p2.locator('[data-3d=static]').first).to_be_visible(); expect(p2.get_by_test_id('hero-fallback')).to_be_visible()
                    p2.goto(BASE + '/logistics'); p2.wait_for_selector('[data-testid=hh-chip]')
                    if tag == 'no-webgl': expect(p2.get_by_test_id('seating-2d')).to_be_visible(); p2.screenshot(path=f'{SHOTS}/logistics-2d-fallback.png')
                check(f'{tag}: static hero and seating fallback render', fb)
                c2.close()
            br2.close()

            # ---------- mobile interactions ----------
            ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); page = ctx.new_page(); wire(page, 'mobile-interact')
            page.goto(BASE + '/'); page.wait_for_selector('.tabbar')
            def more():
                page.get_by_role('button', name='More').click(); expect(page.get_by_text('Our space · Planning together')).to_be_visible(); expect(page.get_by_text('My space · Private to you, Aarav')).to_be_visible()
                page.screenshot(path=f'{SHOTS}/mobile-more.png'); page.get_by_role('link', name='Budget').click(); page.wait_for_url(re.compile('/budget'))
            check('mobile More sheet lists all modules + navigates', more)
            def fab():
                page.goto(BASE + '/'); page.get_by_role('button', name='Quick add').click(); page.get_by_role('link', name='Expense').click(); expect(page.get_by_role('dialog', name='New expense')).to_be_visible(); page.screenshot(path=f'{SHOTS}/mobile-quickadd.png')
            check('mobile FAB quick-add sheet', fab)
            def mdash():
                page.goto(BASE + '/'); page.wait_for_timeout(1200); page.screenshot(path=f'{SHOTS}/mobile-dashboard.png')
            check('mobile dashboard screenshot', mdash)
            ctx.close(); br.close()
    finally:
        os.killpg(os.getpgid(srv.pid), signal.SIGTERM)

    print('\n==== RESULT ====')
    print(f"passed: {results['passed']}  failed: {len(results['failed'])}  console/page errors: {len(errors)}")
    for n, m in results['failed']: print('  FAIL', n, m)
    for e in errors[:30]: print('  ERR ', e[:300])
    sys.exit(1 if results['failed'] or errors else 0)

if __name__ == '__main__':
    main()
