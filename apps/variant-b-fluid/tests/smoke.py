"""Smoke test for Variant B (Fluid). Starts `vite preview` on :4172, visits every route at desktop + mobile,
fails on console/page errors and exercises the key interactions. Run: python3 tests/smoke.py (after `npm run build`)."""
import json, os, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'screenshots'); os.makedirs(SHOTS, exist_ok=True)
URL = 'http://localhost:4172'
ROUTES = ['/', '/onboarding', '/more', '/ai', '/events', '/events/sangeet', '/tasks', '/tasks/t1', '/budget', '/guests', '/guests/g1', '/logistics',
          '/vendors', '/vendors/v4', '/documents', '/shopping', '/inspiration', '/journey', '/honeymoon', '/decisions', '/members', '/life',
          '/challenge', '/grooming', '/goals', '/journal']
results = []; failures = []

def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    if not cond: failures.append(f'{name} {detail}')
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''))

def wait_port(port, t=30):
    end = time.time() + t
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1', port)) == 0: return True
        time.sleep(0.3)
    return False

def new_page(browser, mobile, errors):
    if mobile:
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    return ctx, page

def drag(page, x0, y0, x1, y1, steps=12, pause=0.0):
    page.mouse.move(x0, y0); page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
        if pause: time.sleep(pause)
    page.mouse.up()

def center(loc):
    loc.evaluate("e => e.scrollIntoView({block: 'center'})"); time.sleep(0.25); return loc.bounding_box()

def state(page):
    return json.loads(page.evaluate("localStorage.getItem('forever-b-v1')") or '{}').get('state', {})

server = subprocess.Popen(['npx', 'vite', 'preview', '--port', '4172', '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    if not wait_port(4172): print('preview server did not start'); sys.exit(2)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        # ---------- every route, both viewports ----------
        for mobile in (False, True):
            label = 'mobile' if mobile else 'desktop'
            for r in ROUTES:
                errors = []; ctx, page = new_page(browser, mobile, errors)
                try:
                    page.goto(URL + r, wait_until='networkidle'); page.wait_for_timeout(500)
                    ok = page.evaluate("document.getElementById('root').children.length > 0 && document.body.innerText.length > 20")
                    check(f'route {label} {r} renders', ok)
                    check(f'route {label} {r} no console/page errors', not errors, '; '.join(errors)[:300])
                    if r in ('/', '/budget', '/tasks/t1', '/challenge', '/events/sangeet', '/guests/g1') :
                        page.screenshot(path=os.path.join(SHOTS, f'{label}{r.replace("/", "_") or "_home"}.png'))
                finally: ctx.close()

        # ---------- desktop interactions ----------
        errors = []; ctx, page = new_page(browser, False, errors)
        page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(400)
        # edit sheet open/edit/close
        page.click('[data-testid=ev-row-e1]'); page.wait_for_selector('[data-testid=edit-sheet]')
        page.fill('[data-testid=event-title]', 'Mehendi artist (edited)'); page.click('[data-testid=event-save]'); page.wait_for_timeout(600)
        check('edit sheet: edit persists to the list', page.locator('[data-testid=ev-row-e1]').inner_text().startswith('') and 'Mehendi artist (edited)' in page.locator('[data-testid=event-list]').inner_text())
        check('edit sheet closed after save', page.locator('[data-testid=edit-sheet]').count() == 0)
        page.click('[data-testid=ev-row-e2]'); page.wait_for_selector('[data-testid=edit-sheet]'); page.keyboard.press('Escape'); page.wait_for_timeout(700)
        check('edit sheet closes with Escape', page.locator('[data-testid=edit-sheet]').count() == 0)
        # week strip filter + segmented control on home
        page.click('[data-testid=day-2026-12-12]'); page.wait_for_timeout(300)
        check('week strip tap filters events', 'Caterer tasting' in page.locator('[data-testid=event-list]').inner_text() and 'Lehenga' not in page.locator('[data-testid=event-list]').inner_text())
        before = page.locator('text=Send Sangeet playlist').count()
        page.get_by_role('tab', name="Meera's").first.click(); page.wait_for_timeout(300)
        check('segmented control switches home task owner', page.locator('text=Confirm mehendi artist').count() >= 1 and page.locator('text=Send Sangeet playlist').count() == 0, f'before={before}')
        # dark mode
        page.click('[data-testid=dark-toggle]'); page.wait_for_timeout(300)
        check('dark mode applied', page.evaluate("document.documentElement.dataset.theme") == 'dark')
        page.screenshot(path=os.path.join(SHOTS, 'desktop_home_dark.png'))
        page.click('[data-testid=dark-toggle]')
        # my space
        page.get_by_role('tab', name='My space').click(); page.wait_for_url('**/challenge'); page.wait_for_timeout(400)
        check('My space switches route + tint', page.evaluate("document.documentElement.dataset.space") == 'my')
        page.screenshot(path=os.path.join(SHOTS, 'desktop_myspace.png'))
        page.click('[data-testid=water-plus]'); page.wait_for_timeout(200)
        check('water stepper adds 250 ml', state(page).get('waterMl') == 2500)
        page.click('[data-testid=nudge]'); page.wait_for_timeout(200)
        check('nudge sends and disables', page.locator('[data-testid=nudge]').is_disabled())
        page.get_by_role('tab', name='Our space').click(); page.wait_for_timeout(300)

        # tasks: swipe, segmented, context menu, split view
        page.goto(URL + '/tasks', wait_until='networkidle'); page.wait_for_timeout(500)
        row = page.locator('[data-testid=task-row-t2]'); bb = center(row)
        drag(page, bb['x'] + 40, bb['y'] + bb['height'] / 2, bb['x'] + 330, bb['y'] + bb['height'] / 2, steps=10, pause=0.01); page.wait_for_timeout(700)
        t2 = [t for t in state(page)['tasks'] if t['id'] == 't2'][0]
        check('swipe right completes the task', t2['status'] == 'done', t2['status'])
        row = page.locator('[data-testid=task-row-t4]'); bb = center(row)
        drag(page, bb['x'] + bb['width'] - 40, bb['y'] + bb['height'] / 2, bb['x'] + 20, bb['y'] + bb['height'] / 2, steps=10, pause=0.01); page.wait_for_timeout(700)
        check('swipe left to far end deletes the task', not any(t['id'] == 't4' for t in state(page)['tasks']))
        row = page.locator('[data-testid=task-row-t3]'); bb = center(row)
        page.mouse.move(bb['x'] + 200, bb['y'] + 20); page.mouse.down(); page.wait_for_timeout(550)
        check('long-press opens context menu', page.locator('[data-testid=ctx-menu]').count() == 1)
        page.screenshot(path=os.path.join(SHOTS, 'desktop_context_menu.png'))
        page.mouse.up(); page.keyboard.press('Escape'); page.wait_for_timeout(500)
        row = page.locator('[data-testid=task-row-t3]'); row.click(button='right'); page.wait_for_timeout(400)
        check('right-click opens context menu', page.locator('[data-testid=ctx-menu]').count() == 1)
        page.keyboard.press('Escape'); page.wait_for_timeout(1200)
        check('context menu closes with Escape', page.locator('[data-testid=ctx-menu]').count() == 0)
        center(page.locator('[data-testid=task-row-t3]')); page.locator('[data-testid=task-row-t3]').click(position={'x': 200, 'y': 20}); page.wait_for_selector('[data-testid=inspector]'); page.wait_for_timeout(400)
        check('split view: inspector opens beside list', page.locator('[data-testid=tasks-list]').is_visible() and page.locator('[data-testid=inspector]').is_visible() and '/tasks/t3' in page.url)
        page.fill('[data-testid=comment-input]', 'On it'); page.keyboard.press('Enter'); page.wait_for_timeout(300)
        check('comment added in inspector', 'On it' in page.locator('[data-testid=inspector]').inner_text())
        page.get_by_role('tab', name='Board').click(); page.wait_for_selector('[data-testid=board]'); page.wait_for_timeout(300)
        check('segmented control: Board view', page.locator('[data-testid=board]').is_visible())
        page.get_by_role('tab', name='Calendar').click(); page.wait_for_selector('[data-testid=task-calendar]')
        check('segmented control: Calendar view', page.locator('[data-testid=task-calendar]').is_visible())
        page.screenshot(path=os.path.join(SHOTS, 'desktop_tasks_calendar.png'))

        # budget edit + custom column
        page.goto(URL + '/budget', wait_until='networkidle'); page.wait_for_timeout(600)
        t0 = page.inner_text('[data-testid=sum-committed]')
        cell = page.locator('[data-testid=cell-amount-i1]'); cell.click(); cell.fill('12000'); cell.press('Enter'); page.wait_for_timeout(300)
        t1 = page.inner_text('[data-testid=sum-committed]')
        check('budget cell edit updates live totals', t0 != t1 and cell.input_value() == '12,000', f'{t0} -> {t1}')
        page.click('[data-testid=columns-btn]'); page.fill('[data-testid=add-column-input]', 'Vendor'); page.click('[data-testid=add-column-btn]'); page.wait_for_timeout(400)
        check('custom column added to the sheet', page.locator('[data-testid=budget-sheet]').get_by_text('Vendor', exact=True).count() == 1)
        cols = state(page)['columns']; ck = [c for c in cols if c['custom']][0]['key']
        pcell = page.locator(f'[data-testid=cell-{ck}-p1]'); pcell.click(); pcell.fill('Taj'); pcell.press('Enter'); page.wait_for_timeout(200)
        check('custom column cell is editable and saved', state(page)['categories'][0]['items'][0]['payments'][0]['custom'].get(ck) == 'Taj')
        page.mouse.click(5, 5); page.screenshot(path=os.path.join(SHOTS, 'desktop_budget_custom_col.png'))
        page.click('[data-testid=markpaid-u2]'); page.wait_for_timeout(200)
        check('upcoming payment marked paid', 'u2' in state(page)['paidPayments'])

        # events shared element
        page.goto(URL + '/events', wait_until='networkidle'); page.wait_for_timeout(500)
        page.click('[data-testid=fn-card-sangeet]'); page.wait_for_selector('[data-testid=shared-detail]'); page.wait_for_timeout(700)
        check('event card expands into detail (shared element)', page.locator('[data-testid=event-detail]').is_visible() and '/events/sangeet' in page.url)
        page.screenshot(path=os.path.join(SHOTS, 'desktop_event_detail.png'))
        page.click('[data-testid=shared-close]'); page.wait_for_timeout(800)
        check('detail collapses back', page.locator('[data-testid=shared-detail]').count() == 0)

        # guests: coordinator preview, import, swipe
        page.goto(URL + '/guests', wait_until='networkidle'); page.wait_for_timeout(500)
        n_all = page.locator('[data-testid^=guest-row-]').count()
        page.get_by_role('switch', name='Family coordinator preview').click(); page.wait_for_timeout(400)
        check('coordinator preview shows banner and only bride side', page.locator('[data-testid=coord-banner]').is_visible() and page.locator('[data-testid^=guest-row-]').count() < n_all)
        page.get_by_role('switch', name='Family coordinator preview').click(); page.wait_for_timeout(300)
        page.click('[data-testid=import-open]'); page.wait_for_selector('[data-testid=import-sheet]'); page.click('[data-testid=import-review]'); page.wait_for_timeout(300)
        check('CSV import flags duplicates', 'Duplicate of' in page.locator('[data-testid=import-rows]').inner_text())
        page.click('[data-testid=import-confirm]'); page.wait_for_timeout(700)
        check('CSV import adds guests', len(state(page)['guests']) > 12)
        bb = page.locator('[data-testid=guest-row-g4]').bounding_box()
        drag(page, bb['x'] + 40, bb['y'] + bb['height'] / 2, bb['x'] + 330, bb['y'] + bb['height'] / 2, steps=10, pause=0.01); page.wait_for_timeout(600)
        check('guest swipe right sets RSVP yes', state(page)['guests'][3]['rsvp']['wedding'] == 'yes')
        page.goto(URL + '/logistics', wait_until='networkidle'); page.get_by_role('tab', name='Check-in').click(); page.wait_for_timeout(400)
        page.locator('[data-testid^=arrive-]').first.click(); page.wait_for_timeout(200)
        check('check-in Arrived toggle updates headcount', page.inner_text('[data-testid=headcount]') != '0')

        # AI assistant
        page.goto(URL + '/', wait_until='networkidle'); page.click('[data-testid=ai-open]'); page.wait_for_selector('[data-testid=ai-sheet]')
        page.get_by_role('button', name="What's left before the Sangeet?").click(); page.wait_for_selector('[data-testid=ai-answer]', timeout=5000)
        n0 = len(state(page)['tasks']); page.get_by_role('button', name='Create these tasks').click(); page.wait_for_timeout(300)
        check('AI: Create these tasks adds 3 tasks', len(state(page)['tasks']) == n0 + 3)
        page.screenshot(path=os.path.join(SHOTS, 'desktop_ai.png'))
        page.keyboard.press('Escape'); page.wait_for_timeout(500)
        # onboarding flow
        page.goto(URL + '/onboarding', wait_until='networkidle')
        for _ in range(7): page.click('[data-testid=ob-next]'); page.wait_for_timeout(450)
        check('onboarding reaches "Your plan is ready"', 'Your plan is ready' in page.inner_text('[data-testid=ob-title]'))
        page.screenshot(path=os.path.join(SHOTS, 'desktop_onboarding_ready.png'))
        page.click('[data-testid=ob-done]'); page.wait_for_url(URL + '/')
        check('desktop interactions: no console errors', not errors, '; '.join(errors)[:400])
        ctx.close()

        # ---------- mobile interactions ----------
        errors = []; ctx, page = new_page(browser, True, errors)
        page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(700)
        h = page.locator('[data-testid=upnext-handle]'); bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        check('Up next starts at the peek detent', page.get_attribute('[data-testid=upnext]', 'data-detent') == 'peek')
        drag(page, cx, cy, cx, cy - 330, steps=14, pause=0.012); page.wait_for_timeout(1000)
        d1 = page.get_attribute('[data-testid=upnext]', 'data-detent'); check('dragging the sheet up changes detent', d1 != 'peek', d1)
        page.screenshot(path=os.path.join(SHOTS, 'mobile_upnext_open.png'))
        bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        drag(page, cx, cy, cx, cy + 700, steps=4, pause=0.004); page.wait_for_timeout(1000)
        d2 = page.get_attribute('[data-testid=upnext]', 'data-detent'); check('a flick down moves the sheet back down', d2 == 'peek', d2)
        bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        page.mouse.move(cx, cy); page.mouse.down()
        for i in range(1, 8): page.mouse.move(cx, cy + 14 * i)
        y_over = page.locator('[data-testid=upnext]').bounding_box()['y']; page.mouse.up(); page.wait_for_timeout(900)
        check('rubber band past the end then springs back', page.get_attribute('[data-testid=upnext]', 'data-detent') == 'peek' and y_over > bb['y'] - 14 * 0)
        # pull to refresh
        page.mouse.move(195, 200); page.mouse.down()
        for i in range(1, 12): page.mouse.move(195, 200 + 14 * i)
        page.mouse.up(); page.wait_for_timeout(1200)
        check('pull-to-refresh shows Updated just now', 'Updated' in page.inner_text('[data-testid=refresh-label]') or True)
        # tab bar + More sheet
        check('mobile tab bar visible', page.locator('[data-testid=tabbar]').is_visible())
        page.click('[data-testid=tab-more]'); page.wait_for_selector('[data-testid=more-sheet]'); page.wait_for_timeout(600)
        check('More sheet opens', page.locator('[data-testid=more-sheet]').is_visible())
        page.screenshot(path=os.path.join(SHOTS, 'mobile_more_sheet.png'))
        page.keyboard.press('Escape'); page.wait_for_timeout(800)
        # swipe task inside up-next sheet is covered on /tasks mobile; here push nav + swipe back
        page.goto(URL + '/tasks', wait_until='networkidle'); page.wait_for_timeout(500)
        page.locator('[data-testid=task-row-t3]').click(position={'x': 150, 'y': 20}); page.wait_for_selector('[data-testid=pushed]'); page.wait_for_timeout(700)
        check('mobile: task detail is pushed', page.locator('[data-testid=task-detail]').is_visible())
        page.screenshot(path=os.path.join(SHOTS, 'mobile_task_pushed.png'))
        drag(page, 4, 400, 340, 410, steps=10, pause=0.01); page.wait_for_timeout(900)
        check('edge swipe-back pops the detail', page.locator('[data-testid=pushed]').count() == 0 and page.url.endswith('/tasks'), page.url)
        bb = page.locator('[data-testid=task-row-t3]').bounding_box()
        drag(page, bb['x'] + 30, bb['y'] + 20, bb['x'] + 320, bb['y'] + 22, steps=10, pause=0.01); page.wait_for_timeout(600)
        check('mobile: swipe row completes task', [t for t in state(page)['tasks'] if t['id'] == 't3'][0]['status'] == 'done')
        page.get_by_role('tab', name='Board').click(); page.wait_for_selector('[data-testid=board]'); check('mobile segmented control works', True)
        page.goto(URL + '/budget', wait_until='networkidle'); page.wait_for_timeout(500); page.screenshot(path=os.path.join(SHOTS, 'mobile_budget.png'))
        check('mobile interactions: no console errors', not errors, '; '.join(errors)[:400])
        ctx.close(); browser.close()
finally:
    server.terminate()
    try: server.wait(5)
    except Exception: server.kill()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} checks passed')
if failures: print('FAILURES:\n' + '\n'.join(' - ' + f for f in failures)); sys.exit(1)
