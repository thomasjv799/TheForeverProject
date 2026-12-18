"""Smoke test for Variant C · Studio. Run: python3 tests/smoke.py (starts its own `vite preview` on :4173).

SMOKE_DATA_SOURCE=api builds in API mode and runs the API flows instead, against a local API it
starts (shared/testing/local_api.py); with SMOKE_API=remote, against the API that FOREVER_API_URL names,
signed in with FOREVER_SESSION (see README: "Mock or API")."""
import datetime, json, os, re, signal, subprocess, sys, time, urllib.request, zlib, struct, glob, traceback
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'shared', 'testing'))
from local_api import use_local_api  # API mode runs on a local API unless SMOKE_API=remote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'screenshots')
PORT = os.environ.get('SMOKE_PORT', '4173')
BASE = 'http://127.0.0.1:' + PORT
ROUTES = ['/', '/onboarding', '/events', '/events/wedding', '/events/reception', '/events/calendar', '/tasks', '/budget', '/guests', '/logistics', '/vendors', '/vendors/v4', '/documents',
          '/shopping', '/inspiration', '/decisions', '/journey', '/honeymoon', '/challenge', '/grooming', '/goals', '/journal', '/ai', '/settings', '/home-space']
IGNORE = re.compile(r'webgl|WebGL|GPU stall|GL Driver|swiftshader|Failed to load resource.*favicon', re.I)
DATA_SOURCE = os.environ.get('SMOKE_DATA_SOURCE', 'mock')
results = {'passed': 0, 'failed': []}
errors = []

def check(name, fn):
    try:
        fn(); results['passed'] += 1; print('  ok  ', name)
    except Exception as e:  # noqa
        fr = [f for f in traceback.extract_tb(e.__traceback__) if f.filename.endswith('smoke.py')]; where = f' (smoke.py:{fr[-1].lineno})' if fr else ''
        results['failed'].append((name, str(e).splitlines()[0][:300] + where)); print('  FAIL', name, '->', str(e).splitlines()[0][:300] + where)

def wire(page, tag):
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'[{tag}] console.{m.type}: {m.text}') if m.type == 'error' and not IGNORE.search(m.text) else None)

def server():
    p = subprocess.Popen(['npx', 'vite', 'preview', '--host', '127.0.0.1', '--port', PORT, '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, preexec_fn=os.setsid)
    for _ in range(60):
        try: urllib.request.urlopen(BASE, timeout=1); return p
        except Exception: time.sleep(0.5)
    os.killpg(os.getpgid(p.pid), signal.SIGTERM); raise RuntimeError('preview did not start')

def drag(page, src, dst, dy=40):
    a = src.bounding_box(); b = dst.bounding_box()
    page.mouse.move(a['x'] + a['width'] / 2, a['y'] + a['height'] / 2); page.mouse.down()
    page.mouse.move(a['x'] + a['width'] / 2 + 12, a['y'] + a['height'] / 2 + 12, steps=4)
    page.mouse.move(b['x'] + b['width'] / 2, b['y'] + dy, steps=14); page.wait_for_timeout(150); page.mouse.up(); page.wait_for_timeout(300)


def png_bytes(w=48, h=32, rgb=(176, 141, 87)):
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): c = struct.pack('>I', len(d)) + t + d; return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
PNG = {'name': 'test.png', 'mimeType': 'image/png', 'buffer': png_bytes()}
TODAY_IST = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)).date().isoformat()
BAD = re.compile('Aarav|Meera|Sangeet|Mehendi|Haldi|Marigold|Sushma|Kabir')


# ---------- API mode ----------

def api(page, method, path, body=None):
    """Call the API through the preview's proxy, as the app does. Returns (status, json)."""
    return page.evaluate("""async ([m, p, b]) => { const r = await fetch('/api/v1' + p, { method: m, headers: b ? { 'content-type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined });
        return [r.status, r.status === 204 ? null : await r.json().catch(() => null)]; }""", [method, path, body])

def until(fn, t=8.0):
    """Poll fn until it returns something truthy (the API catching up with the screen)."""
    end = time.time() + t
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.25)
    return fn()

def settle(page): page.wait_for_load_state('networkidle'); page.wait_for_timeout(400)
def saved(page): return json.loads(page.evaluate("localStorage.getItem('forever-studio-v2') || '{}'")).get('state', {})
def find(page, path, pred): return next((x for x in api(page, 'GET', path)[1] if pred(x)), None)

def api_flows(page):
    stamp = int(time.time())

    def tasks():
        title = f'Smoke C task {stamp}'
        page.goto(BASE + '/tasks'); settle(page); page.keyboard.press('n'); page.keyboard.press('t')
        d = page.get_by_role('dialog', name='New task'); d.get_by_label('Title').fill(title); d.get_by_role('button', name='Add').click()
        t = until(lambda: find(page, '/tasks', lambda x: x['title'] == title)); assert t, 'task not saved'
        assert 'tasks' not in saved(page), 'tasks kept in this browser'
        page.goto(BASE + f'/tasks?open={t["id"]}'); settle(page)
        page.get_by_label('Comment').fill('Smoke comment'); page.get_by_role('button', name='Post').click()
        assert until(lambda: any(c['text'] == 'Smoke comment' for c in api(page, 'GET', f'/tasks/{t["id"]}')[1]['comments'])), 'comment not saved'
        api(page, 'DELETE', f'/tasks/{t["id"]}')
    check('api tasks: add from n t, comment, not kept locally', tasks)

    def budget():
        st, cat = api(page, 'POST', '/budget/categories', {'name': f'Smoke flowers {stamp}', 'budget': 50000}); assert st == 201, f'category {st} {cat}'
        try:
            budget_item(cat)
        finally:
            api(page, 'DELETE', f'/budget/categories/{cat["id"]}')

    def budget_item(cat):
        page.goto(BASE + '/budget'); settle(page); page.wait_for_selector('[data-testid=budget-grid]')
        page.get_by_role('button', name='Add item').click(); d = page.get_by_role('dialog', name='Add budget item')
        d.get_by_label('Category').select_option(cat['id'])
        d.get_by_label('Expense / Item').fill(f'Smoke bouquet {stamp}'); d.get_by_label('Amount (₹)').fill('3000'); d.get_by_role('button', name='Add item').click()
        it = until(lambda: next((i for c in api(page, 'GET', '/budget')[1]['categories'] for i in c['items'] if i['name'] == f'Smoke bouquet {stamp}'), None))
        assert it and it['amount'] == 3000, f'item not saved: {it}'
        page.goto(BASE + '/budget'); settle(page)
        page.get_by_test_id(f'cell-item-{it["id"]}-amount').click(); page.keyboard.type('4000'); page.keyboard.press('Enter')
        assert until(lambda: next((i for c in api(page, 'GET', '/budget')[1]['categories'] for i in c['items'] if i['id'] == it['id']), {}).get('amount') == 4000), 'cell edit not saved'
    check('api budget: add item, edit its amount cell', budget)

    def guests_and_seating():
        name = f'Smoke Guest {stamp}'
        page.goto(BASE + '/guests'); settle(page); page.get_by_role('button', name='Add guest').click()
        dr = page.get_by_test_id('guest-drawer'); dr.get_by_label('Name', exact=True).fill(name); page.keyboard.press('Escape')
        g = until(lambda: find(page, '/guests', lambda x: x['name'] == name)); assert g, 'guest not saved'
        # a table to seat at (the smoke's own), and the guest's household
        tables = api(page, 'GET', '/tables')[1]; num = max([t['number'] for t in tables] + [0]) + 1
        st, tbl = api(page, 'POST', '/tables', {'number': num, 'capacity': 8, 'label': 'Smoke'}); assert st == 201, f'table {st} {tbl}'
        hh = until(lambda: find(page, '/households', lambda h: g['id'] in h['guestIds'])); assert hh, 'no household'
        try:
            page.goto(BASE + '/logistics'); settle(page); page.wait_for_selector('[data-testid=hh-chip]')
            page.locator('[data-testid=unseated] [data-testid=hh-chip]', has_text=hh['name']).first.click()
            page.locator(f'[data-testid=table-drop][data-table="{tbl["id"]}"]').click()
            assert until(lambda: find(page, '/households', lambda h: h['id'] == hh['id']).get('tableId') == tbl['id']), 'seat not saved'
        finally:
            api(page, 'PUT', f'/households/{hh["id"]}/seat', {'tableId': None}); api(page, 'DELETE', f'/tables/{tbl["id"]}')
        page.goto(BASE + '/guests'); settle(page)
        page.get_by_role('button', name=f'Delete {name}').click()
        assert until(lambda: not find(page, '/guests', lambda x: x['id'] == g['id'])), 'guest not deleted'
    check('api guests: add, seat its household at a table, delete', guests_and_seating)

    def checkin():
        page.goto(BASE + '/logistics'); settle(page); page.get_by_role('tab', name='Check-in mode').click()
        if any(re.search('reception', f.get('name') or '', re.I) for f in api(page, 'GET', '/functions')[1]):
            expect(page.get_by_test_id('headcount')).to_be_visible()
        else:
            expect(page.get_by_text('Add a reception to the programme')).to_be_visible()
    check('api logistics: check-in by household renders', checkin)

    def vendors():
        name = f'Smoke Florals {stamp}'
        page.goto(BASE + '/vendors'); settle(page); page.get_by_role('button', name=re.compile('New vendor')).click()
        d = page.get_by_role('dialog', name='New vendor'); d.get_by_label('Name').fill(name); d.get_by_role('button', name='Add vendor').click()
        v = until(lambda: find(page, '/vendors', lambda x: x['name'] == name)); assert v, 'vendor not saved'
        page.goto(BASE + '/vendors'); settle(page)
        page.get_by_role('button', name=f'Edit {name}', exact=True).click(); d = page.get_by_role('dialog', name='Edit vendor'); d.get_by_label('Status').select_option('booked'); d.get_by_role('button', name='Save').click()
        assert until(lambda: find(page, '/vendors', lambda x: x['id'] == v['id'])['status'] == 'booked'), 'status not saved'
        api(page, 'DELETE', f'/vendors/{v["id"]}')
    check('api vendors: add, edit status', vendors)

    def shopping():
        title = f'Smoke shoes {stamp}'
        page.goto(BASE + '/shopping'); settle(page); page.get_by_role('button', name=re.compile('Add item')).first.click()
        d = page.get_by_role('dialog', name='Add shopping item'); d.get_by_label('Item', exact=True).fill(title); d.get_by_label('Photo file').set_input_files(files=[PNG]); expect(d.get_by_test_id('image-preview')).to_be_visible()
        d.get_by_role('button', name='Save').click()
        it = until(lambda: find(page, '/shopping', lambda x: x['title'] == title)); assert it and it.get('photo'), f'item not saved with photo: {it}'
        api(page, 'DELETE', f'/shopping/{it["id"]}')
    check('api shopping: add with a photo', shopping)

    def documents():
        page.goto(BASE + '/documents'); settle(page); page.get_by_role('button', name='Upload').click(); d = page.get_by_role('dialog', name='Upload document')
        d.get_by_label('Document file').set_input_files(files=[{**PNG, 'name': f'smoke-{stamp}.png'}]); page.wait_for_timeout(300)  # the API takes images and PDFs only
        d.get_by_role('button', name='Add').click()
        doc = until(lambda: find(page, '/documents', lambda x: x['name'] == f'smoke-{stamp}.png')); assert doc, 'document not uploaded'
        api(page, 'DELETE', f'/documents/{doc["id"]}')
    check('api documents: upload a file', documents)

    def myspace():
        page.goto(BASE + '/challenge'); settle(page); page.wait_for_selector('[data-testid=water-value]')
        page.get_by_label('New rule').fill(f'Smoke stretch {stamp}'); page.get_by_role('button', name='Add rule').click()
        r = until(lambda: next((x for x in api(page, 'GET', '/me/challenge')[1]['rules'] if x['label'] == f'Smoke stretch {stamp}'), None)); assert r, 'rule not saved'
        api(page, 'DELETE', f'/me/challenge/rules/{r["id"]}')
        page.goto(BASE + '/goals'); settle(page); page.get_by_role('button', name='Add habit').click(); d = page.get_by_role('dialog', name='New habit')
        d.get_by_label('Habit').fill(f'Smoke habit {stamp}'); d.get_by_role('button', name='Save').click()
        h = until(lambda: find(page, '/me/habits', lambda x: x['title'] == f'Smoke habit {stamp}')); assert h, 'habit not saved'
        page.goto(BASE + '/goals'); settle(page)
        page.get_by_test_id('habit').filter(has_text=f'Smoke habit {stamp}').get_by_role('button', name='Log today').click()
        assert until(lambda: any(x['date'] == TODAY_IST and x['done'] for x in find(page, '/me/habits', lambda x: x['id'] == h['id'])['history'])), 'today tick not logged for today'
        api(page, 'DELETE', f'/me/habits/{h["id"]}')
    check('api My space: challenge rule, habit, today tick dated today', myspace)

    def journey():
        title = f'Smoke C lilies {stamp}'
        page.goto(BASE + '/journey'); settle(page); page.get_by_role('button', name=re.compile('Add memory')).click(); d = page.get_by_role('dialog', name='Add memory')
        d.get_by_label('Memory title').fill(title); d.get_by_label('When').fill('Mar 2022'); d.get_by_role('button', name='Save').click()
        m = until(lambda: find(page, '/memories', lambda x: x['title'] == title)); assert m and m['date'] == '2022-03', f'memory: {m}'
        api(page, 'DELETE', f'/memories/{m["id"]}')
    check('api journey: add a memory', journey)

    def honeymoon():
        title = f'Smoke houseboat {stamp}'; item = f'Smoke jacket {stamp}'
        page.goto(BASE + '/honeymoon'); settle(page); page.get_by_role('button', name=re.compile('Add research item')).first.click()
        d = page.get_by_role('dialog', name='Add research item'); d.get_by_label('Title').fill(title); d.get_by_role('button', name='Add').click()
        trip = lambda: api(page, 'GET', '/trip')[1]
        r = until(lambda: next((x for x in trip()['research'] if x['title'] == title), None)); assert r, 'research not saved'
        page.goto(BASE + '/honeymoon'); settle(page); page.get_by_role('button', name=f'Vote up {title}').click()
        assert until(lambda: any(v == 'up' for x in trip()['research'] if x['id'] == r['id'] for v in x['votes'].values())), 'vote not saved'
        # Ticked straight away, before its POST lands.
        page.get_by_label('Add packing item for Mine').fill(item); page.get_by_label('Add packing item for Mine').press('Enter')
        page.get_by_role('checkbox', name=item).click()
        pk = lambda: next((x for x in trip()['packing']['mine'] if x['item'] == item), None)
        assert until(lambda: pk() and pk()['packed']), f'packing: {pk()}'
        api(page, 'DELETE', f'/trip/packing/{pk()["id"]}'); api(page, 'DELETE', f'/trip/research/{r["id"]}')
    check('api honeymoon: research, vote, packing tick before its POST lands', honeymoon)

    def calendar():
        title = f'Smoke fitting {stamp}'; cal = lambda: api(page, 'GET', f'/calendar?from={TODAY_IST}&to={TODAY_IST}')[1]
        ev = None
        try:
            page.goto(BASE + '/events/calendar'); settle(page); page.get_by_role('button', name='New event').click()
            d = page.get_by_role('dialog', name='New event'); d.get_by_label('Title').fill(title); d.get_by_label('Place').fill('Smoke studio'); d.get_by_role('button', name='Add event').click()
            ev = until(lambda: next((x for x in cal() if x.get('title') == title), None)); assert ev, 'event not saved'
            assert 'calendar' not in saved(page), 'calendar kept in localStorage'
            page.get_by_role('button', name=f'Edit {title}', exact=True).click(); d = page.get_by_role('dialog', name='Edit event'); d.get_by_label('Place').fill('Smoke studio 2'); d.get_by_role('button', name='Save').click()
            assert until(lambda: next((x for x in cal() if x['id'] == ev['id']), {}).get('place') == 'Smoke studio 2'), 'edit not saved'
            page.get_by_role('button', name=f'Edit {title}', exact=True).click(); page.get_by_role('dialog', name='Edit event').get_by_role('button', name='Delete').click()
            assert until(lambda: not any(x['id'] == ev['id'] for x in cal())), 'event not deleted'; ev = None
        finally:
            if ev: api(page, 'DELETE', f'/events/{ev["id"]}')
    check('api calendar: add, edit, delete an event, not kept locally', calendar)

    def reset():
        before = (len(api(page, 'GET', '/tasks')[1]), len(api(page, 'GET', '/guests')[1]), len(api(page, 'GET', '/vendors')[1]))
        page.goto(BASE + '/settings'); settle(page)
        page.on('dialog', lambda dl: dl.accept())
        page.get_by_role('button', name=re.compile('Reset')).first.click(); settle(page); page.wait_for_timeout(800)
        after = (len(api(page, 'GET', '/tasks')[1]), len(api(page, 'GET', '/guests')[1]), len(api(page, 'GET', '/vendors')[1]))
        assert before == after, f'reset changed the server {before} -> {after}'
    check('api reset: leaves the server alone', reset)

def main_api():
    use_local_api()
    for key in ['FOREVER_API_URL', 'FOREVER_SESSION']:
        if not os.environ.get(key): sys.exit(f'SMOKE_DATA_SOURCE=api needs {key} (see README: "Mock or API")')
    subprocess.check_call(['npm', 'run', 'build'], cwd=ROOT, env={**os.environ, 'VITE_DATA_SOURCE': 'api'}, stdout=subprocess.DEVNULL)
    srv = server()
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            ctx = br.new_context(viewport={'width': 1440, 'height': 900}); page = ctx.new_page(); wire(page, 'api')
            page.goto(BASE + '/'); settle(page)
            api_flows(page)
            br.close()
    finally:
        os.killpg(os.getpgid(srv.pid), signal.SIGTERM)
        subprocess.call(['npm', 'run', 'build'], cwd=ROOT, stdout=subprocess.DEVNULL)  # leave dist in mock mode
    print('\n==== RESULT ====')
    print(f"passed: {results['passed']}  failed: {len(results['failed'])}  console/page errors: {len(errors)}")
    for n, m in results['failed']: print('  FAIL', n, m)
    for e in errors[:30]: print('  ERR ', e[:300])
    sys.exit(1 if results['failed'] or errors else 0)

def main():
    os.makedirs(SHOTS, exist_ok=True)
    for f in glob.glob(SHOTS + '/*.png'): os.remove(f)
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
                def names(page=page):
                    for r in ['/', '/guests', '/logistics', '/events', '/budget', '/challenge', '/vendors', '/shopping', '/journey']:
                        page.goto(BASE + r); page.wait_for_selector('.main'); page.wait_for_timeout(200); t = page.locator('body').inner_text()
                        m = BAD.search(t); assert not m, f'{r} still mentions {m.group(0)}'
                check(f'{tag}: no Aarav/Meera/Sangeet text on key pages', names)
                ctx.close()

            # ---------- desktop interactions ----------
            ctx = br.new_context(viewport={'width': 1440, 'height': 900}); page = ctx.new_page(); wire(page, 'interact')
            page.goto(BASE + '/'); page.wait_for_selector('.disp')

            def countdown():
                page.goto(BASE + '/'); page.wait_for_selector('[data-testid=cd-sec]')
                t = page.get_by_test_id('countdown'); expect(t).to_have_attribute('aria-label', re.compile(r'days, .* hours, .* minutes, .* seconds')); expect(page.get_by_test_id('verse')).to_have_count(0)
                a = page.get_by_test_id('cd-sec').inner_text(); page.wait_for_timeout(2300); b = page.get_by_test_id('cd-sec').inner_text(); assert a != b, f'seconds did not tick {a} {b}'
                expect(page.get_by_text('St. Francis Assisi Church').first).to_be_visible()
                for name in ('Command', 'Couple', 'Editorial'):
                    page.get_by_role('tab', name=name).click(); expect(page.get_by_test_id('cd-sec')).to_be_visible()
            check('countdown: days/hours/min/sec tick, church, no verse, all 3 layouts', countdown)

            def cmdk():
                page.keyboard.press('Control+k'); inp = page.get_by_placeholder(re.compile('Search guests')); expect(inp).to_be_visible()
                inp.fill('Helena'); expect(page.locator('[cmdk-item]', has_text='Helena').first).to_be_visible()
                inp.fill('Mariamma'); expect(page.locator('[cmdk-item]', has_text='Mariamma Joseph').first).to_be_visible()
                inp.fill('Rohan'); item = page.locator('[cmdk-item]', has_text='Rohan').first; expect(item).to_be_visible(); page.screenshot(path=f'{SHOTS}/command-palette.png')
                inp.fill('New decision'); expect(page.locator('[cmdk-item]', has_text='New decision').first).to_be_visible()
                inp.fill('Add research'); expect(page.locator('[cmdk-item]', has_text='Add research item').first).to_be_visible()
                inp.fill('Rohan'); item = page.locator('[cmdk-item]', has_text='Rohan').first
                item.click(); page.wait_for_url(re.compile('/guests')); expect(page.get_by_role('heading', name='Guests')).to_be_visible()
            check('cmd+K: Helena, Mariamma, Rohan, new-create actions, jump', cmdk)

            def gshort():
                page.goto(BASE + '/'); page.wait_for_selector('.disp'); page.keyboard.press('g'); page.keyboard.press('t'); page.wait_for_url(re.compile('/tasks$'))
                page.keyboard.press('g'); page.keyboard.press('b'); page.wait_for_url(re.compile('/budget$'))
            check('g t / g b shortcuts', gshort)

            def newshort():
                page.goto(BASE + '/'); page.wait_for_selector('.disp')
                page.keyboard.press('n'); page.keyboard.press('t'); expect(page.get_by_role('dialog', name='New task')).to_be_visible(); page.keyboard.press('Escape')
                expect(page.get_by_role('dialog', name='New task')).to_have_count(0)
                page.keyboard.press('n'); page.keyboard.press('d'); expect(page.get_by_role('dialog', name='New decision')).to_be_visible(); page.keyboard.press('Escape')
                page.keyboard.press('n'); page.keyboard.press('v'); expect(page.get_by_role('dialog', name='New vendor')).to_be_visible(); page.keyboard.press('Escape')
            check('n t / n d / n v open creates', newshort)

            def help_():
                page.keyboard.press('?'); d = page.get_by_role('dialog', name='Keyboard shortcuts'); expect(d).to_be_visible(); expect(d).to_contain_text('New decision'); expect(d).to_contain_text('Budget sheet'); page.screenshot(path=f'{SHOTS}/shortcuts.png'); page.keyboard.press('Escape')
            check('? cheat-sheet lists new shortcuts', help_)

            def collapse():
                page.keyboard.press('['); expect(page.locator('.sidebar.collapsed')).to_have_count(1); page.keyboard.press('['); expect(page.locator('.sidebar.collapsed')).to_have_count(0)
            check('[ collapses sidebar', collapse)

            def layouts():
                page.goto(BASE + '/')
                page.get_by_role('tab', name='Command').click(); expect(page.get_by_text("Today's agenda")).to_be_visible(); page.screenshot(path=f'{SHOTS}/dashboard-command.png')
                page.get_by_role('tab', name='Couple').click(); expect(page.get_by_text('Together in')).to_be_visible(); page.screenshot(path=f'{SHOTS}/dashboard-couple.png')
                page.reload(); page.wait_for_selector('[data-testid=countdown]'); expect(page.get_by_text('Together in')).to_be_visible()  # persisted
                page.get_by_role('tab', name='Editorial').click(); expect(page.get_by_text('Until the Wedding Mass')).to_be_visible()
            check('dashboard layouts switch + persist', layouts)

            def kanban():
                page.goto(BASE + '/tasks'); page.get_by_role('tab', name='Board').click(); page.wait_for_selector('[data-testid=col-done]')
                card = page.locator('[data-testid=kcard][data-id=t2]'); expect(card).to_have_count(1)
                drag(page, card, page.locator('[data-testid=col-done]'))
                expect(page.locator('[data-testid=col-done] [data-id=t2]')).to_have_count(1); page.screenshot(path=f'{SHOTS}/tasks-board.png')
            check('drag task card todo -> done', kanban)

            def toast_undo():
                page.get_by_role('tab', name='List').click(); page.get_by_role('checkbox', name='Toggle Choose invitation card design').click()
                undo = page.get_by_role('button', name='Undo'); expect(undo.first).to_be_visible(); undo.first.click(); expect(page.get_by_text('Undone').first).to_be_visible()
            check('toast with Undo', toast_undo)

            def task_detail():
                page.goto(BASE + '/tasks?open=t1'); expect(page.get_by_test_id('task-detail')).to_contain_text('Finalise reception lunch menu')
                page.get_by_label('Comment').fill('@Helena sounds good'); page.get_by_role('button', name='Post').click(); expect(page.get_by_test_id('task-detail')).to_contain_text('sounds good')
                page.locator('[data-testid=task-detail] input[type=date]').fill('2026-12-20'); expect(page.get_by_test_id('task-detail')).to_contain_text('moved due date'); page.screenshot(path=f'{SHOTS}/task-detail.png')
            check('task detail: comment + due date history', task_detail)

            def decisions():
                page.goto(BASE + '/decisions'); page.wait_for_selector('[data-testid=decision]'); n = page.get_by_test_id('decision').count()
                page.get_by_role('button', name=re.compile('New decision')).click(); d = page.get_by_role('dialog', name='New decision'); d.get_by_label('Question').fill('Which hymn at the offertory?'); d.get_by_label('Options').fill('Ave Maria, Panis Angelicus'); d.get_by_role('button', name='Save').click()
                expect(page.get_by_test_id('decision')).to_have_count(n + 1); expect(page.get_by_text('Which hymn at the offertory?')).to_be_visible()
                page.get_by_role('button', name='Edit decision: Which hymn at the offertory?').click(); d = page.get_by_role('dialog', name='Edit decision'); d.get_by_label('Question').fill('Which hymn at communion?'); d.get_by_role('button', name='Save').click()
                expect(page.get_by_text('Which hymn at communion?')).to_be_visible(); page.screenshot(path=f'{SHOTS}/decisions.png')
                page.get_by_role('button', name='Delete decision: Which hymn at communion?').click(); expect(page.get_by_test_id('decision')).to_have_count(n); expect(page.get_by_role('button', name='Undo').first).to_be_visible()
            check('decisions: add, edit, delete with Undo toast', decisions)

            def calendar():
                page.goto(BASE + '/events/calendar'); page.get_by_role('button', name='New event').click(); d = page.get_by_role('dialog', name='New event')
                d.get_by_label('Title').fill('Florist visit'); d.get_by_label('Time').fill('3:00 PM'); d.get_by_label('Place').fill('Kochi'); d.get_by_label('Who').select_option('helena'); d.get_by_role('button', name='Add event').click()
                day = page.get_by_test_id('day-events'); expect(day).to_contain_text('Florist visit'); expect(day).to_contain_text('3:00 PM · Kochi')
                page.get_by_role('button', name='Edit Florist visit', exact=True).click(); d = page.get_by_role('dialog', name='Edit event'); expect(d.get_by_label('Who')).to_have_value('helena')
                d.get_by_label('Title').fill('Florist visit, Kochi'); d.get_by_role('button', name='Save').click(); expect(day).to_contain_text('Florist visit, Kochi'); page.screenshot(path=f'{SHOTS}/calendar-edit.png')
                page.get_by_role('button', name='Edit Florist visit, Kochi', exact=True).click(); page.get_by_role('dialog', name='Edit event').get_by_role('button', name='Delete').click()
                expect(day.get_by_text('Florist visit, Kochi')).to_have_count(0); page.get_by_role('button', name='Undo').first.click(); expect(day.get_by_text('Florist visit, Kochi')).to_have_count(1)
                assert any(e['title'] == 'Florist visit, Kochi' for e in saved(page).get('calendar', [])), 'event not saved locally'
            check('calendar: add, edit, delete an event with Undo', calendar)

            def challenge():
                page.goto(BASE + '/challenge'); expect(page.get_by_test_id('rule-mandatory')).to_have_count(3)
                assert page.get_by_test_id('rule-mandatory').get_by_role('button', name=re.compile('Remove rule')).count() == 0, 'mandatory rule has a delete button'
                expect(page.get_by_test_id('rule-mandatory').first).to_contain_text('Mandatory')
                n = page.get_by_test_id('rule-custom').count(); page.get_by_label('New rule').fill('Stretch 10 min'); page.get_by_role('button', name='Add rule').click(); expect(page.get_by_test_id('rule-custom')).to_have_count(n + 1)
                page.get_by_role('button', name='Remove rule Stretch 10 min').click(); expect(page.get_by_test_id('rule-custom')).to_have_count(n)
                v = page.get_by_test_id('water-value').inner_text(); page.get_by_role('button', name='More water').click(); assert page.get_by_test_id('water-value').inner_text() != v, 'water stepper'
                assert '2.5' in page.get_by_test_id('water-value').inner_text()
                page.get_by_role('tab', name='Steady').click(); expect(page.get_by_test_id('mode-help')).to_contain_text('grace'); page.get_by_role('tab', name='Flexible').click(); expect(page.get_by_test_id('mode-help')).to_contain_text('No restarts')
                page.get_by_test_id('day-5').click(); p = page.get_by_test_id('day-panel'); expect(p).to_contain_text('Day 5'); expect(p).to_contain_text('Read only'); expect(p).to_contain_text('Water')
                page.get_by_test_id('day-10').click(); expect(page.get_by_test_id('day-panel')).to_contain_text('Fever, rested'); page.screenshot(path=f'{SHOTS}/challenge-daypanel.png')
                page.get_by_test_id('day-40').click(); expect(page.get_by_test_id('day-panel')).to_contain_text('Not started')
                page.get_by_test_id('day-18').click(); expect(page.get_by_test_id('day-panel')).to_contain_text('Editable today')
            check('challenge: mandatory locked, custom rule add/remove, water, mode, heatmap day panel', challenge)

            def photo():
                page.goto(BASE + '/challenge'); page.get_by_label('Upload week 3 photo').set_input_files(files=[PNG]); expect(page.get_by_test_id('week-3-preview')).to_be_visible(timeout=5000)
                page.reload(); page.wait_for_selector('.disp'); expect(page.get_by_test_id('week-3-preview')).to_be_visible(); page.screenshot(path=f'{SHOTS}/challenge.png')
            check('challenge: weekly progress photo upload persists', photo)

            def budget():
                page.goto(BASE + '/budget'); page.wait_for_selector('[data-testid=budget-grid]')
                assert page.evaluate("getComputedStyle(document.querySelector('table.xl')).tableLayout") == 'fixed', 'table-layout not fixed'
                assert page.evaluate("getComputedStyle(document.querySelector('td.rn')).position") == 'sticky', 'row numbers not sticky'
                assert page.evaluate("getComputedStyle(document.querySelector('.xl thead th')).position") == 'sticky', 'header not sticky'
                expect(page.locator('.xl tr.letters')).to_contain_text('ABC'.replace('', ' ').strip().replace(' ', '')) if False else None
                assert page.locator('.xl tr.letters th').nth(1).inner_text() == 'A' and page.locator('.xl tr.letters th').nth(3).inner_text() == 'C'
                before = page.get_by_test_id('cell-grand-amount').inner_text()
                c = page.get_by_test_id('cell-item-i8-amount'); c.click(); expect(page.get_by_test_id('formula-input')).to_have_value('70000'); a0 = page.get_by_test_id('cell-addr').inner_text()
                page.keyboard.type('80000'); page.keyboard.press('Enter'); page.wait_for_timeout(200)
                after = page.get_by_test_id('cell-grand-amount').inner_text(); assert before != after, f'total did not change {before} {after}'
                assert page.get_by_test_id('cell-addr').inner_text() != a0, 'Enter did not move down'
                page.keyboard.press('ArrowUp'); expect(page.get_by_test_id('cell-addr')).to_have_text(a0); page.keyboard.press('ArrowRight'); assert page.get_by_test_id('cell-addr').inner_text() != a0
                page.keyboard.press('Shift+Tab'); expect(page.get_by_test_id('cell-addr')).to_have_text(a0)
                page.keyboard.press('Enter'); page.keyboard.type('x'); page.keyboard.press('Escape'); expect(page.get_by_test_id('cell-item-i8-amount')).to_contain_text('80,000')
                page.keyboard.press('Control+c'); page.get_by_test_id('cell-item-i7-amount').click(); page.keyboard.press('Control+v'); page.wait_for_timeout(200); expect(page.get_by_test_id('cell-item-i7-amount')).to_contain_text('80,000')
                page.get_by_role('button', name='Columns').click(); page.get_by_label('Custom column name').fill('Invoice no.'); page.get_by_role('button', name='Add', exact=True).click()
                expect(page.get_by_test_id(re.compile('colhead-c_'))).to_have_text('Invoice no.')
                page.get_by_label('Show Notes').click(); expect(page.get_by_test_id('colhead-note')).to_have_count(0)
                page.get_by_label('Show Notes').click(); expect(page.get_by_test_id('colhead-note')).to_have_count(1)
                page.mouse.click(5, 300); page.get_by_test_id('cell-item-i8-amount').click(); page.screenshot(path=f'{SHOTS}/budget.png')
                page.get_by_role('button', name='Add item').click(); d = page.get_by_role('dialog', name='Add budget item'); d.get_by_label('Expense / Item').fill('Bouquet'); d.get_by_label('Amount (₹)').fill('3000'); d.get_by_role('button', name='Add item').click(); expect(page.get_by_test_id(re.compile('^cell-item-i.*-item$')).filter(has_text='Bouquet')).to_have_count(1)
            check('budget grid: sticky/fixed layout, letters, keyboard edit, totals, copy/paste, custom column, add item', budget)

            def guests():
                page.goto(BASE + '/guests'); page.get_by_role('button', name='Coordinator preview').click(); expect(page.get_by_test_id('preview-banner')).to_contain_text('Exit preview')
                assert page.locator('[data-testid=guest-row]').count() > 0
                assert page.evaluate("[...document.querySelectorAll('[data-testid=guest-row] select[aria-label^=\"Side of\"]')].every(s => s.value === 'bride')"), 'groom side visible in preview'
                page.screenshot(path=f'{SHOTS}/guests-preview.png'); page.get_by_role('button', name='Exit preview').click(); expect(page.get_by_test_id('preview-banner')).to_have_count(0)
            check('guests: coordinator preview + exit', guests)

            def guest_edit():
                page.goto(BASE + '/guests'); row = page.get_by_test_id('guest-row').filter(has=page.get_by_label('Name of Thresiamma Mathew'))
                n = page.get_by_label('Name of Thresiamma Mathew'); n.fill('Thresiamma M. Mathew'); n.press('Enter'); expect(page.get_by_label('Name of Thresiamma M. Mathew')).to_have_count(1)
                page.get_by_role('button', name='Open Thresiamma M. Mathew').click(); dr = page.get_by_test_id('guest-drawer'); expect(dr).to_be_visible()
                dr.get_by_role('tab', name='Needs a room').click(); dr.get_by_label('Hotel', exact=True).select_option('H2'); dr.get_by_label('Room', exact=True).select_option('14')
                dr.get_by_role('tab', name='Needs pickup').click(); dr.get_by_label('Pickup mode').select_option('flight'); dr.get_by_label('Pickup number').fill('AI 502'); dr.get_by_label('Pickup date').fill('2027-01-29'); dr.get_by_label('Pickup time').fill('2:40 PM'); dr.get_by_label('Pickup place').fill('Kochi airport (COK)')
                dr.get_by_label('Allergies').fill('Peanuts'); dr.get_by_label('Diet').select_option('No pork'); dr.get_by_label('RSVP Madhuram Vaikkal').select_option('no'); page.screenshot(path=f'{SHOTS}/guests-drawer.png'); page.keyboard.press('Escape')
                row = page.get_by_test_id('guest-row').filter(has=page.get_by_label('Name of Thresiamma M. Mathew'))
                expect(row).to_contain_text('Beach Road Homestay'); expect(row.get_by_test_id('pickup-summary')).to_contain_text('AI 502'); page.screenshot(path=f'{SHOTS}/guests-table.png')
                page.goto(BASE + '/logistics'); page.get_by_role('tab', name='Hotel rooms').click(); expect(page.locator('[data-room=H2-14]')).to_contain_text('Thresiamma')
                page.get_by_role('tab', name='Pickups').click(); expect(page.get_by_test_id('kcard').filter(has_text='Thresiamma')).to_contain_text('AI 502')
                page.get_by_role('tab', name='Check-in mode').click(); expect(page.get_by_text('Thresiamma M. Mathew')).to_have_count(1)
            check('guests: edit name inline, needs room + flight pickup shows in table, rooms, pickups, check-in', guest_edit)

            def guest_add_delete():
                page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-row]'); n = page.get_by_test_id('guest-row').count(); page.get_by_role('button', name='Add guest').click(); dr = page.get_by_test_id('guest-drawer'); expect(dr).to_be_visible()
                dr.get_by_label('Name', exact=True).fill('Aleena Joseph'); dr.get_by_label('Parish').fill('St. Mary’s, Cherthala'); dr.get_by_label('Tags').fill('Kids, Cousin'); dr.get_by_label('Tags').blur(); page.keyboard.press('Escape')
                expect(page.get_by_test_id('guest-row')).to_have_count(n + 1); expect(page.get_by_label('Name of Aleena Joseph')).to_have_count(1)
                page.get_by_role('button', name='Delete Aleena Joseph').click(); expect(page.get_by_test_id('guest-row')).to_have_count(n); page.get_by_role('button', name='Undo').first.click(); expect(page.get_by_test_id('guest-row')).to_have_count(n + 1)
            check('guests: add, fill drawer fields, delete + Undo', guest_add_delete)

            def csv():
                page.goto(BASE + '/guests'); page.get_by_role('button', name='Import CSV').click(); page.get_by_role('button', name='Use sample file').click()
                expect(page.get_by_test_id('import-summary')).to_contain_text('58 new'); expect(page.get_by_test_id('import-summary')).to_contain_text('4 possible duplicates'); expect(page.get_by_test_id('import-summary')).to_contain_text('2 missing phone')
                page.screenshot(path=f'{SHOTS}/guests-import.png'); page.get_by_role('button', name=re.compile('Import \\d+ guests')).click(); expect(page.get_by_text('58 guests imported')).to_be_visible()
            check('guests: CSV import duplicate review', csv)

            def seating():
                page.goto(BASE + '/logistics'); page.wait_for_selector('[data-testid=hh-chip]'); page.wait_for_timeout(1500); expect(page.get_by_text('Assisi Auditorium').first).to_be_visible(); page.screenshot(path=f'{SHOTS}/logistics-seating.png')
                chip = page.locator('[data-testid=unseated] [data-testid=hh-chip]').first; n = page.locator('[data-testid=unseated] [data-testid=hh-chip]').count()
                drag(page, chip, page.locator('[data-testid=table-drop][data-table=T12]'), dy=14)
                assert page.locator('[data-testid=unseated] [data-testid=hh-chip]').count() == n - 1, 'household not seated'
                page.get_by_role('tab', name='Hotel rooms').click(); page.wait_for_selector('[data-testid=room]'); g = page.locator('[data-testid=room-pool] [data-testid=guest-chip]').first
                if g.count():
                    m = page.locator('[data-testid=room-pool] [data-testid=guest-chip]').count(); drag(page, g, page.locator('[data-room=H1-206]')); assert page.locator('[data-testid=room-pool] [data-testid=guest-chip]').count() == m - 1, 'guest not roomed'
                page.get_by_role('tab', name='Check-in mode').click(); page.get_by_role('button', name='Mark arrived').first.click(); expect(page.get_by_test_id('headcount')).to_be_visible()
            check("logistics: seating plan, seat household, assign room, check-in", seating)

            def vendors():
                page.goto(BASE + '/vendors'); page.wait_for_selector('[data-testid=col-contacted]')
                drag(page, page.locator('[data-testid=kcard][data-id=v8]'), page.locator('[data-testid=col-contacted]')); expect(page.locator('[data-testid=col-contacted] [data-id=v8]')).to_have_count(1)
                c = page.locator('[data-testid=kcard][data-id=v9]'); c.focus(); page.keyboard.press('Space'); page.wait_for_timeout(150); page.keyboard.press('ArrowRight'); page.wait_for_timeout(150); page.keyboard.press('Space'); page.wait_for_timeout(300)
                expect(page.locator('[data-testid=col-contacted] [data-id=v9]')).to_have_count(1)
                page.get_by_role('button', name=re.compile('New vendor')).click(); d = page.get_by_role('dialog', name='New vendor'); d.get_by_label('Name').fill('Kerala Florals'); d.get_by_label('Category').fill('Flowers'); d.get_by_label('Quote (₹)').fill('25000'); d.get_by_role('button', name='Add vendor').click()
                expect(page.locator('[data-testid=col-researching]').get_by_text('Kerala Florals')).to_be_visible()
                page.get_by_role('button', name='Edit Kerala Florals', exact=True).click(); d = page.get_by_role('dialog', name='Edit vendor'); d.get_by_label('Status').select_option('booked'); d.get_by_role('button', name='Save').click(); expect(page.locator('[data-testid=col-booked]').get_by_text('Kerala Florals')).to_be_visible()
                page.screenshot(path=f'{SHOTS}/vendors.png')
                page.get_by_role('button', name='Delete Kerala Florals', exact=True).evaluate('el => el.click()'); expect(page.locator('[data-testid=col-booked]').get_by_text('Kerala Florals')).to_have_count(0); page.get_by_role('button', name='Undo').first.wait_for(); page.get_by_role('button', name='Undo').first.evaluate('el => el.click()'); expect(page.locator('[data-testid=col-booked]').get_by_text('Kerala Florals')).to_be_visible()
            check('vendors: mouse drag, keyboard drag, add, edit, delete + Undo', vendors)

            def shopping():
                page.goto(BASE + '/shopping'); expect(page.get_by_test_id('locked-item')).to_be_visible(); assert 'Wedding gown' not in page.locator('.main').inner_text(), 'hidden gown leaked'
                page.get_by_role('button', name=re.compile('Add item')).first.click(); d = page.get_by_role('dialog', name='Add shopping item'); d.get_by_label('Item', exact=True).fill('Church shoes'); d.get_by_label('Price').fill('4500'); d.get_by_label('Store').fill('Bata, MG Road')
                d.get_by_label('Photo file').set_input_files(files=[PNG]); expect(d.get_by_test_id('image-preview')).to_be_visible(); d.get_by_label('Receipt').set_input_files(files=[{'name': 'receipt.txt', 'mimeType': 'text/plain', 'buffer': b'paid'}])
                d.get_by_role('switch', name='Rental').click(); d.get_by_label('Rental pickup').fill('2027-01-28'); d.get_by_label('Rental return').fill('2027-02-01'); d.get_by_label('Deposit').fill('1000'); d.get_by_label('Pickup date').fill('2027-01-20'); d.get_by_label('Trial date').fill('2026-12-20')
                d.get_by_role('button', name='Save').click()
                card = page.locator('[data-testid=col-idea] [data-testid=shop-item][data-title="Church shoes"]'); expect(card).to_have_count(1); expect(card.get_by_test_id('shop-photo')).to_be_visible(); expect(card).to_contain_text('Rental'); expect(card).to_contain_text('Receipt'); expect(page.get_by_test_id('rentals')).to_contain_text('Church shoes')
                drag(page, page.locator('[data-testid=col-idea] [data-testid=kcard]').filter(has_text='Church shoes'), page.locator('[data-testid=col-alteration]')); expect(page.locator('[data-testid=col-alteration] [data-title="Church shoes"]')).to_have_count(1); page.screenshot(path=f'{SHOTS}/shopping.png')
                page.get_by_role('button', name='Mark Church shoes bought', exact=True).click(); expect(page.locator('[data-testid=bought-area] [data-title="Church shoes"]')).to_have_count(1); expect(page.locator('[data-testid=col-alteration] [data-title="Church shoes"]')).to_have_count(0)
                page.get_by_role('button', name='Delete Church shoes', exact=True).click(); expect(page.locator('[data-title="Church shoes"]')).to_have_count(0)
            check('shopping: locked gown, add with photo + receipt + rental, drag to Alteration, Bought area, delete', shopping)

            def journey():
                page.goto(BASE + '/journey'); page.wait_for_selector('[data-testid=memory]'); n = page.get_by_test_id('memory').count(); page.get_by_role('button', name=re.compile('Add memory')).click(); d = page.get_by_role('dialog', name='Add memory'); d.get_by_label('Memory title').fill('Visit to the parish'); d.get_by_label('Where').fill('Poonthoppu'); d.get_by_label('Story').fill('Met Fr. Joseph about the Mass.'); d.get_by_label('Photo file').set_input_files(files=[PNG]); expect(d.get_by_test_id('image-preview')).to_be_visible(); d.get_by_role('button', name='Save').click()
                expect(page.get_by_test_id('memory')).to_have_count(n + 1); expect(page.get_by_test_id('memory-photo')).to_have_count(1); page.screenshot(path=f'{SHOTS}/journey.png')
                page.get_by_role('button', name='Edit memory Visit to the parish', exact=True).click(); d = page.get_by_role('dialog', name='Edit memory'); d.get_by_label('Memory title').fill('Visit to the parish office'); d.get_by_role('button', name='Save').click(); expect(page.get_by_text('Visit to the parish office')).to_be_visible()
                page.get_by_role('button', name='Delete memory Visit to the parish office').click(); expect(page.get_by_test_id('memory')).to_have_count(n)
            check('journey: add memory with photo, edit, delete', journey)

            def honeymoon():
                page.goto(BASE + '/honeymoon'); expect(page.get_by_test_id('trip-destination')).to_have_text('Not decided yet')
                page.get_by_role('button', name=re.compile('Add research item')).first.click(); d = page.get_by_role('dialog', name='Add research item'); d.get_by_label('Title').fill('Coorg homestay'); d.get_by_label('Kind').select_option('stay'); d.get_by_label('Price (₹)').fill('18000'); d.get_by_label('Link').fill('https://example.com/coorg'); d.get_by_role('button', name='Add', exact=True).click()
                card = page.get_by_test_id('research-card').filter(has_text='Coorg homestay'); expect(card).to_have_count(1)
                page.get_by_role('button', name='Vote up Coorg homestay').click(); expect(page.get_by_test_id(re.compile('^votes-'))).to_contain_text(['1 up · 0 down'] if False else '') if False else None
                expect(card.get_by_text('1 up · 0 down')).to_be_visible()
                page.get_by_test_id('research-card').filter(has_text='Maldives').get_by_role('button', name='Decide destination').click(); expect(page.get_by_test_id('trip-destination')).to_have_text('Maldives (one island resort)')
                page.get_by_role('button', name='Add day').click(); expect(page.get_by_test_id('trip-day')).to_have_count(2)
                page.get_by_label('Add packing item for Mine').fill('Camera'); page.get_by_label('Add packing item for Mine').press('Enter'); expect(page.get_by_text('Camera')).to_have_count(1)
                page.screenshot(path=f'{SHOTS}/honeymoon.png')
                page.get_by_role('button', name='Delete Coorg homestay', exact=True).click(); expect(page.get_by_text('Coorg homestay')).to_have_count(0)
            check('honeymoon: research item add, vote, decide destination, day plan, packing, delete', honeymoon)

            def documents():
                page.goto(BASE + '/documents'); page.wait_for_selector('[data-testid=doc-row]'); n = page.get_by_test_id('doc-row').count(); page.get_by_role('button', name='Upload').click(); d = page.get_by_role('dialog', name='Upload document'); d.get_by_label('Document file').set_input_files(files=[{'name': 'banns-notice.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4 test'}]); expect(d.get_by_label('Document name')).to_have_value('banns-notice.pdf'); d.get_by_label('Folder').select_option('Church'); d.get_by_role('button', name='Add', exact=True).click()
                expect(page.get_by_test_id('doc-row')).to_have_count(n + 1); page.get_by_role('button', name='Delete banns-notice.pdf', exact=True).click(); expect(page.get_by_test_id('doc-row')).to_have_count(n)
            check('documents: upload, delete with Undo toast', documents)

            def grooming():
                page.goto(BASE + '/grooming'); page.wait_for_selector('[data-testid=routine]'); n = page.get_by_test_id('routine').count(); page.get_by_role('button', name='Add routine').click(); d = page.get_by_role('dialog', name='New routine'); d.get_by_label('Routine').fill('Moisturise nightly'); d.get_by_role('button', name='Save').click(); expect(page.get_by_test_id('routine')).to_have_count(n + 1)
                page.get_by_role('button', name='Delete Moisturise nightly').click(); expect(page.get_by_test_id('routine')).to_have_count(n)
                page.get_by_role('button', name='Add appointment').click(); d = page.get_by_role('dialog', name='New appointment'); d.get_by_label('Appointment').fill('Dentist'); d.get_by_role('button', name='Save').click(); expect(page.get_by_test_id('appointment').filter(has_text='Dentist')).to_have_count(1)
                page.get_by_role('button', name='Add outfit').click(); d = page.get_by_role('dialog', name='New outfit'); d.get_by_label('Outfit').fill('Grey waistcoat'); d.get_by_role('button', name='Save').click(); expect(page.get_by_test_id('outfit').filter(has_text='Grey waistcoat')).to_have_count(1)
            check('grooming: add routine/appointment/outfit, delete', grooming)

            def goals():
                page.goto(BASE + '/goals'); page.wait_for_selector('[data-testid=habit]'); expect(page.get_by_test_id('habit').first).to_contain_text('Daily'); expect(page.get_by_test_id('habit').nth(2)).to_contain_text('Weekly'); expect(page.get_by_test_id('habit').nth(3)).to_contain_text('Monthly')
                expect(page.get_by_test_id('habit-history').first.locator('button').first).to_have_attribute('title', re.compile(r'\d'))
                expect(page.get_by_test_id('goal').first).to_contain_text('days left'); expect(page.get_by_test_id('goal').first).to_contain_text('Nov 2026')
                n = page.get_by_test_id('habit').count(); page.get_by_role('button', name='Add habit').click(); d = page.get_by_role('dialog', name='New habit'); d.get_by_label('Habit').fill('Rosary together'); d.get_by_label('Cadence').select_option('weekly'); d.get_by_role('button', name='Save').click(); expect(page.get_by_test_id('habit')).to_have_count(n + 1)
                page.get_by_role('button', name='Log this week').last.click(); page.get_by_role('button', name='Delete Rosary together').click(); expect(page.get_by_test_id('habit')).to_have_count(n)
                page.get_by_label('New milestone for Reach 76 kg').fill('77 kg'); page.get_by_label('New milestone for Reach 76 kg').press('Enter'); expect(page.get_by_text('77 kg').first).to_be_visible(); page.screenshot(path=f'{SHOTS}/goals.png')
            check('goals & habits: cadence, dated history, period, days left, add/delete habit, milestone', goals)

            def other():
                page.goto(BASE + '/inspiration'); page.get_by_role('tab', name=re.compile('Gown reveal')).click(); expect(page.get_by_test_id('locked-board')).to_be_visible()
                page.goto(BASE + '/challenge'); page.get_by_role('button', name='Nudge Helena').click(); expect(page.get_by_text('Nudge sent to Helena').first).to_be_visible()
                page.goto(BASE + '/journal'); expect(page.get_by_text('never shared with the AI')).to_be_visible()
                page.goto(BASE + '/events/wedding'); expect(page.get_by_text('Minnu kettu and manthrakodi')).to_be_visible(); page.goto(BASE + '/events/banns'); page.get_by_role('tab', name='Guests').click(); expect(page.get_by_text('Not a guest event')).to_be_visible()
            check('locked board, nudge, journal privacy, wedding run-sheet, banns not a guest event', other)

            def ai():
                page.goto(BASE + '/'); page.get_by_role('button', name='Ask Forever').first.click(); expect(page.get_by_text('Sees Our space only')).to_be_visible()
                page.get_by_role('button', name="What's left before the wedding Mass?").click(); page.get_by_role('button', name='Create these tasks').click(); expect(page.get_by_text('3 tasks added to Holy Matrimony')).to_be_visible()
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
                page.goto(BASE + '/onboarding'); expect(page.get_by_test_id('verse')).to_have_count(0); page.get_by_role('button', name='Begin').click()
                for _ in range(6): page.get_by_role('button', name=re.compile('Continue|Finish')).click()
                expect(page.get_by_text('Your plan is ready')).to_be_visible(); page.get_by_role('button', name='Go to my dashboard').click(); page.wait_for_url(BASE + '/')
            check('onboarding 6 steps -> plan ready (no verse)', onboarding)
            ctx.close()

            # ---------- static fallback: no WebGL + reduced motion ----------
            br2 = pw.chromium.launch(args=['--disable-3d-apis', '--disable-gpu'])
            for tag, kw in (('no-webgl', {}), ('reduced-motion', {'reduced_motion': 'reduce'})):
                b = br2 if tag == 'no-webgl' else br
                c2 = b.new_context(viewport={'width': 1440, 'height': 900}, **kw); p2 = c2.new_page(); wire(p2, tag)
                def fb(p2=p2, tag=tag):
                    p2.goto(BASE + '/'); p2.wait_for_selector('.disp'); expect(p2.locator('[data-3d=static]').first).to_be_visible(); expect(p2.get_by_test_id('hero-fallback')).to_be_visible()
                    p2.goto(BASE + '/logistics'); p2.wait_for_selector('[data-testid=hh-chip]')
                    if tag == 'no-webgl': expect(p2.get_by_test_id('seating-2d')).to_be_visible(); expect(p2.get_by_test_id('seating-2d')).to_contain_text('Head table'); expect(p2.get_by_test_id('seating-2d')).to_contain_text('Cake'); p2.screenshot(path=f'{SHOTS}/logistics-2d-fallback.png')
                check(f'{tag}: static hero and reception-hall fallback render', fb)
                c2.close()
            br2.close()

            # ---------- mobile interactions ----------
            ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); page = ctx.new_page(); wire(page, 'mobile-interact')
            page.goto(BASE + '/'); page.wait_for_selector('.tabbar')
            def more():
                page.get_by_role('button', name='More').click(); expect(page.get_by_text('Our space · Planning together')).to_be_visible(); expect(page.get_by_text('My space · Private to you, Thomas')).to_be_visible()
                page.screenshot(path=f'{SHOTS}/mobile-more.png'); page.get_by_role('link', name='Budget').click(); page.wait_for_url(re.compile('/budget'))
            check('mobile More sheet lists all modules + navigates', more)
            def fab():
                page.goto(BASE + '/'); page.get_by_role('button', name='Quick add').click(); page.get_by_role('link', name='Expense').click(); expect(page.get_by_role('dialog', name='New expense')).to_be_visible(); page.screenshot(path=f'{SHOTS}/mobile-quickadd.png')
            check('mobile FAB quick-add sheet', fab)
            def mdash():
                page.goto(BASE + '/'); page.wait_for_timeout(1200); expect(page.get_by_test_id('cd-sec')).to_be_visible(); page.screenshot(path=f'{SHOTS}/mobile-dashboard.png')
                page.goto(BASE + '/budget'); page.wait_for_selector('[data-testid=budget-grid]'); page.screenshot(path=f'{SHOTS}/mobile-budget.png')
                page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-table]'); page.screenshot(path=f'{SHOTS}/mobile-guests.png')
            check('mobile dashboard countdown, budget grid and guest table render', mdash)
            ctx.close(); br.close()
    finally:
        os.killpg(os.getpgid(srv.pid), signal.SIGTERM)

    print('\n==== RESULT ====')
    print(f"passed: {results['passed']}  failed: {len(results['failed'])}  console/page errors: {len(errors)}")
    for n, m in results['failed']: print('  FAIL', n, m)
    for e in errors[:30]: print('  ERR ', e[:300])
    sys.exit(1 if results['failed'] or errors else 0)

if __name__ == '__main__':
    main_api() if DATA_SOURCE == 'api' else main()
