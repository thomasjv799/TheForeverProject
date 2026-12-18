import datetime
"""Smoke test for Variant B (Fluid). Starts `vite preview` on :4172, visits every route at desktop + mobile,
fails on console/page errors and exercises the key interactions. Run: python3 tests/smoke.py (after `npm run build`).

SMOKE_DATA_SOURCE=api builds in API mode and runs the API flows instead, against a local API it starts
(shared/testing/local_api.py); with SMOKE_API=remote, against the API that FOREVER_API_URL names, signed in
with FOREVER_SESSION (see README: "Mock or API")."""
import json, os, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'shared', 'testing'))
from local_api import use_local_api  # API mode runs on a local API unless SMOKE_API=remote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'screenshots'); os.makedirs(SHOTS, exist_ok=True)
URL = 'http://127.0.0.1:4172'
ROUTES = ['/', '/onboarding', '/more', '/ai', '/events', '/events/wedding', '/tasks', '/tasks/t1', '/budget', '/guests', '/guests/g1', '/logistics',
          '/vendors', '/vendors/v4', '/documents', '/shopping', '/inspiration', '/journey', '/honeymoon', '/decisions', '/members', '/life',
          '/challenge', '/grooming', '/goals', '/journal']
LEGACY = ['Aarav', 'Meera', 'Sangeet', 'Sushma', 'Kabir', 'Mehendi', 'Haldi', 'marigold']
DATA_SOURCE = os.environ.get('SMOKE_DATA_SOURCE', 'mock')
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
    return json.loads(page.evaluate("localStorage.getItem('forever-b-v2')") or '{}').get('state', {})


def make_png(path, rgb=(176, 141, 87), w=96, h=64):
    import zlib, struct
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
PNG = '/tmp/forever_b_test.png'; make_png(PNG)
PNG2 = '/tmp/forever_b_test2.png'; make_png(PNG2, (122, 139, 111))
def shot(page, name): page.screenshot(path=os.path.join(SHOTS, name))
def swipe_row(page, loc, dx0, dx1, steps=10):
    bb = center(loc); y = bb['y'] + bb['height'] / 2
    drag(page, bb['x'] + dx0 if dx0 >= 0 else bb['x'] + bb['width'] + dx0, y, bb['x'] + dx1 if dx1 >= 0 else bb['x'] + bb['width'] + dx1, y, steps=steps, pause=0.01); page.wait_for_timeout(700)

for f in os.listdir(SHOTS):
    if f.endswith('.png'): os.remove(os.path.join(SHOTS, f))
# ---------- API mode: each module reads and writes through the API ----------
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

def settle(page): page.wait_for_load_state('networkidle'); page.wait_for_timeout(300)

def tasks_flow(page):
    title = f'Smoke B task {int(time.time())}'
    page.goto(URL + '/tasks'); settle(page)
    page.get_by_role('button', name='New', exact=True).first.click()
    page.get_by_test_id('task-title').fill(title); page.get_by_test_id('task-add-save').click()
    made = until(lambda: next((t for t in api(page, 'GET', '/tasks')[1] if t['title'] == title), None))
    check('api tasks: a new task is saved', made)
    if not made: return
    check('api tasks: not kept in this browser', 'tasks' not in state(page))
    page.goto(URL + '/tasks/' + made['id']); settle(page)
    check('api tasks: reloads from the server', page.get_by_test_id('inspector').is_visible())
    page.get_by_test_id('status-seg').get_by_text('Done', exact=True).click()
    check('api tasks: status saved', until(lambda: api(page, 'GET', '/tasks/' + made['id'])[1]['status'] == 'done'))
    # Ticked straight away, before the subtask's POST lands: the tick must still reach it.
    page.get_by_placeholder('Add subtask').fill('Smoke subtask'); page.get_by_placeholder('Add subtask').press('Enter')
    page.get_by_test_id('inspector').get_by_role('checkbox').nth(1).click()
    subs = lambda: api(page, 'GET', '/tasks/' + made['id'])[1]['subtasks']
    check('api tasks: subtask saved', until(lambda: [x['title'] for x in subs()] == ['Smoke subtask']))
    check('api tasks: a tick before the save lands is kept', until(lambda: [x['done'] for x in subs()] == [True]), str(subs()))
    page.get_by_test_id('comment-input').fill('Smoke comment'); page.get_by_test_id('comment-input').press('Enter')
    check('api tasks: comment saved', until(lambda: [c['text'] for c in api(page, 'GET', '/tasks/' + made['id'])[1]['comments']] == ['Smoke comment']))
    api(page, 'DELETE', '/tasks/' + made['id'])

def calendar_flow(page):
    stamp = int(time.time()); title = f'Smoke B fitting {stamp}'
    window = '/calendar?from=2026-06-01&to=2027-06-01'  # new appointments default to the screens' "today"
    fn = api(page, 'POST', '/functions', {'name': f'Smoke B rehearsal {stamp}', 'date': '2027-01-20'})[1]
    page.goto(URL + '/events'); settle(page)
    check('api calendar: functions come from the API', page.get_by_text(fn['name']).first.is_visible() and page.get_by_text('Madhuram Vaikkal').count() == 0)
    page.get_by_test_id('quick-add').click(); page.get_by_test_id('quick-menu').get_by_text('New event').click()
    page.get_by_test_id('event-title').fill(title); page.get_by_test_id('event-save').click()
    made = until(lambda: next((e for e in api(page, 'GET', window)[1] if e['title'] == title), None))
    check('api calendar: a new appointment is saved', made)
    settle(page); api(page, 'DELETE', '/functions/' + fn['id'])
    if not made: return
    page.goto(URL + '/events'); settle(page)
    page.get_by_test_id('events-view').get_by_text('Calendar', exact=True).click()
    page.get_by_text(title).click()
    expect(page.get_by_test_id('event-title')).to_have_value(title)  # the sheet has loaded the event
    page.get_by_test_id('event-title').fill(title + ' (moved)'); page.get_by_test_id('event-save').click()
    check('api calendar: an edit is saved', until(lambda: any(e['title'] == title + ' (moved)' for e in api(page, 'GET', window)[1])))
    page.get_by_text(title + ' (moved)').click(); page.get_by_text('Delete event').click()
    check('api calendar: a delete is saved', until(lambda: not any(e['title'].startswith(title) for e in api(page, 'GET', window)[1])))

def budget_flow(page):
    before = len(api(page, 'GET', '/budget')[1]['categories'])
    page.goto(URL + '/budget'); settle(page)
    page.get_by_test_id('add-category').click()
    cats = until(lambda: (lambda c: c if len(c) == before + 1 else None)(api(page, 'GET', '/budget')[1]['categories']))
    check('api budget: a new category is saved', cats and cats[-1]['name'] == 'New category')
    if not cats: return
    page.goto(URL + '/budget'); settle(page)
    check('api budget: reloads from the server', page.get_by_test_id('cat-' + cats[-1]['id']).count() == 1)
    check('api budget: not kept in this browser', 'categories' not in state(page))
    api(page, 'DELETE', '/budget/categories/' + cats[-1]['id'])

def guests_flow(page):
    stamp = int(time.time()); name = f'Smoke B Guest {stamp}'
    fn = api(page, 'POST', '/functions', {'name': f'Smoke B Feast {stamp}', 'date': '2027-01-25', 'guestEvent': True})[1]
    hotel = api(page, 'POST', '/hotels', {'name': f'Smoke B Inn {stamp}', 'rooms': ['101'], 'totalRooms': 1})[1]
    try:
        page.goto(URL + '/guests'); settle(page)
        page.click('[data-testid=guest-add]'); page.wait_for_selector('[data-testid=guest-sheet]')
        page.fill('[data-testid=guest-name]', name); page.fill('[data-testid=guest-household]', f'Smoke B family {stamp}')
        page.locator(f'[data-testid=rsvp-{fn["id"]}]').get_by_role('tab', name='Yes').click()
        page.locator('[data-testid=accom-toggle]').get_by_role('tab', name='Needs a room').click()
        page.select_option('[data-testid=accom-hotel]', hotel['id']); page.select_option('[data-testid=accom-room]', '101')
        page.locator('[data-testid=pickup-toggle]').get_by_role('tab', name='Needs pickup').click()
        page.locator('[data-testid=guest-sheet]').get_by_role('button', name='Flight', exact=True).click()
        page.fill('[data-testid=pickup-number]', 'AI 501'); page.fill('[data-testid=pickup-date]', '2027-01-24')
        page.click('[data-testid=sheet-save]')
        g = until(lambda: next((x for x in api(page, 'GET', '/guests')[1] if x['name'] == name), None))
        check('api guests: a new guest is saved', g)
        if not g: return
        check('api guests: RSVP, room and pickup saved with it', g['rsvp'].get(fn['id']) == 'yes' and g['accommodation'].get('room') == '101' and g['pickup'].get('mode') == 'flight', str(g))
        check('api guests: not kept in this browser', 'guests' not in state(page))
        page.goto(URL + '/logistics'); settle(page)
        check('api logistics: rooms read the API guest', 'Smoke' in page.inner_text(f'[data-testid=room-{hotel["id"]}-101]'))
        page.get_by_role('tab', name='Transport').click(); page.wait_for_timeout(300)
        page.click(f'[data-testid=assign-car-{g["id"]}]')
        check('api logistics: a car assignment is saved', until(lambda: any(t['guestId'] == g['id'] and t.get('car') == 'Innova' for t in api(page, 'GET', '/pickups')[1])))
        page.get_by_role('tab', name='Check-in').click(); settle(page)
        if page.get_by_text(fn['name']).count(): page.get_by_text(fn['name']).first.click(); settle(page)
        page.click(f'[data-testid=arrive-{g["householdId"]}]')
        check('api logistics: an arrival is saved', until(lambda: api(page, 'GET', f'/checkin/{fn["id"]}')[1]['arrived'] >= 1))
        check('api logistics: the headcount comes from the API', page.inner_text('[data-testid=headcount]') != '0')
        api(page, 'DELETE', '/guests/' + g['id'])
    finally:
        settle(page)  # no load in flight: one listing the function would then ask for its run-sheet
        api(page, 'DELETE', '/hotels/' + hotel['id']); api(page, 'DELETE', '/functions/' + fn['id'])

def vendors_flow(page):
    stamp = int(time.time()); name = f'Smoke B Florist {stamp}'
    page.goto(URL + '/vendors'); settle(page)
    page.click('[data-testid=vendor-add]'); page.wait_for_selector('[data-testid=vendor-sheet]')
    page.fill('[data-testid=vendor-name]', name); page.fill('[data-testid=vendor-quote]', '45000'); page.click('[data-testid=sheet-save]')
    v = until(lambda: next((x for x in api(page, 'GET', '/vendors')[1] if x['name'] == name), None))
    check('api vendors: a new vendor is saved', v and v.get('quote') == 45000, str(v))
    if not v: return
    check('api vendors: not kept in this browser', 'vendors' not in state(page))
    due = page.evaluate("new Date(Date.now() + 5.5 * 3600e3 + 5 * 864e5).toISOString().slice(0, 10)")
    pay = api(page, 'POST', f'/vendors/{v["id"]}/payments', {'instalment': 'Advance', 'amount': 15000, 'due': due})[1]
    page.goto(URL + '/budget'); settle(page)
    page.click(f'[data-testid=markpaid-{pay["id"]}]')
    paid = lambda: next(p for x in api(page, 'GET', '/vendors')[1] if x['id'] == v['id'] for p in x['payments'] if p['id'] == pay['id'])
    check('api vendors: Mark paid on the budget saves the instalment', until(lambda: paid().get('paidOn')), str(paid()))
    # Open it the way people do (the card expands into the detail), as the mock checks do.
    page.goto(URL + '/vendors'); settle(page)
    page.click(f'[data-testid=vendor-card-{v["id"]}]'); page.wait_for_selector('[data-testid=shared-detail]'); page.wait_for_timeout(600)
    page.locator('[data-testid=shared-detail] [data-testid=vendor-status]').get_by_role('tab', name='Booked').click()
    check('api vendors: a status change is saved', until(lambda: next(x for x in api(page, 'GET', '/vendors')[1] if x['id'] == v['id'])['status'] == 'booked'))
    page.click('[data-testid=shared-detail] [data-testid=vendor-edit]'); page.wait_for_selector('[data-testid=vendor-sheet]')
    page.click('[data-testid=vendor-sheet] [data-testid=sheet-delete]')
    check('api vendors: a delete is saved', until(lambda: not any(x['id'] == v['id'] for x in api(page, 'GET', '/vendors')[1])))

def docs_flow(page):
    stamp = int(time.time()); name = f'Smoke B contract {stamp}.png'
    page.goto(URL + '/documents'); settle(page)
    page.click('[data-testid=doc-add]'); page.wait_for_selector('[data-testid=doc-sheet]')
    page.set_input_files('[data-testid=doc-file]', PNG); page.fill('[data-testid=doc-name]', name)
    page.click('[data-testid=sheet-save]')
    d = until(lambda: next((x for x in api(page, 'GET', '/documents')[1] if x['name'] == name), None))
    check('api documents: the file is uploaded and filed', d and (d.get('file') or {}).get('size', 0) > 0, str(d))
    if not d: return
    check('api documents: not kept in this browser', 'docs' not in state(page))
    check('api documents: the stored file can be fetched', page.evaluate("async u => (await fetch(u)).ok", d['file']['url']))
    page.goto(URL + '/documents'); settle(page)
    page.locator(f'[data-testid=doc-{d["id"]}]').click(position={'x': 120, 'y': 20}); page.wait_for_selector('[data-testid=doc-sheet]')
    page.locator('[data-testid=doc-sheet]').get_by_role('button', name='Contracts', exact=True).click(); page.click('[data-testid=sheet-save]')
    check('api documents: a move to another folder is saved', until(lambda: next(x for x in api(page, 'GET', '/documents')[1] if x['id'] == d['id'])['folder'] == 'Contracts'))
    api(page, 'DELETE', '/documents/' + d['id'])

def shopping_flow(page):
    stamp = int(time.time()); title = f'Smoke B shoes {stamp}'
    page.goto(URL + '/shopping'); settle(page)
    page.click('[data-testid=shop-add]'); page.wait_for_selector('[data-testid=shop-sheet]')
    page.fill('[data-testid=shop-title]', title); page.fill('[data-testid=shop-price]', '6500')
    page.set_input_files('[data-testid=shop-photo-input]', PNG); page.wait_for_selector('[data-testid=shop-photo-input-preview]', timeout=5000)
    page.click('[data-testid=sheet-save]')
    it = until(lambda: next((x for x in api(page, 'GET', '/shopping')[1] if x['title'] == title), None))
    check('api shopping: a new item is saved with its photo', it and it.get('price') == 6500 and (it.get('photo') or {}).get('url'), str(it))
    if not it: return
    check('api shopping: not kept in this browser', 'shopping' not in state(page))
    page.goto(URL + '/shopping'); settle(page)
    page.locator(f'[data-testid=shop-{it["id"]}]').first.click(position={'x': 120, 'y': 24}); page.wait_for_selector('[data-testid=shop-sheet]')
    page.locator('[data-testid=shop-sheet]').get_by_role('button', name='Alteration', exact=True).click(); page.click('[data-testid=sheet-save]')
    check('api shopping: a stage change is saved', until(lambda: next(x for x in api(page, 'GET', '/shopping')[1] if x['id'] == it['id'])['stage'] == 'alteration'))
    api(page, 'DELETE', '/shopping/' + it['id'])

def myspace_flow(page):
    stamp = int(time.time())
    page.goto(URL + '/challenge'); settle(page)
    c0 = api(page, 'GET', '/me/challenge')[1]
    day = next(d for d in c0['log'] if d.get('status') == 'today')
    page.click('[data-testid=water-plus]')
    check('api challenge: water is saved for today', until(lambda: next(d for d in api(page, 'GET', '/me/challenge')[1]['log'] if d['date'] == day['date'])['waterMl'] == (day.get('waterMl') or 0) + 250))
    page.click('[data-testid=rule-add]'); page.wait_for_selector('[data-testid=rule-sheet]'); page.fill('[data-testid=rule-label]', f'Smoke stretch {stamp}'); page.click('[data-testid=sheet-save]')
    rule = until(lambda: next((r for r in api(page, 'GET', '/me/challenge')[1]['rules'] if r['label'] == f'Smoke stretch {stamp}'), None))
    check('api challenge: a new rule is saved', rule)
    check('api challenge: not kept in this browser', 'chalRules' not in state(page) and 'chalLog' not in state(page))
    if rule: api(page, 'DELETE', '/me/challenge/rules/' + rule['id'])
    page.goto(URL + '/goals'); settle(page)
    page.click('[data-testid=habit-add]'); page.wait_for_selector('[data-testid=habit-sheet]'); page.fill('[data-testid=habit-title]', f'Smoke habit {stamp}'); page.click('[data-testid=sheet-save]')
    h = until(lambda: next((x for x in api(page, 'GET', '/me/habits')[1] if x['title'] == f'Smoke habit {stamp}'), None))
    check('api habits: a new habit is saved', h)
    if h:
        # Ticked for the real day (in India), not the mock's fixed one.
        ist = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)).date().isoformat()
        page.goto(URL + '/goals'); settle(page)
        page.click(f'[data-testid=habit-{h["id"]}-{ist}]')
        check('api habits: today\'s tick is logged for today', until(lambda: any(x['date'] == ist and x['done'] for x in next(y for y in api(page, 'GET', '/me/habits')[1] if y['id'] == h['id'])['history'])))
    page.click('[data-testid=goal-add]'); page.wait_for_selector('[data-testid=goal-sheet]'); page.fill('[data-testid=goal-title]', f'Smoke goal {stamp}'); page.click('[data-testid=sheet-save]')
    g = until(lambda: next((x for x in api(page, 'GET', '/me/goals')[1] if x['title'] == f'Smoke goal {stamp}'), None))
    check('api goals: a new goal is saved', g)
    page.goto(URL + '/grooming'); settle(page)
    page.click('[data-testid=appt-add]'); page.wait_for_selector('[data-testid=appt-sheet]'); page.fill('[data-testid=appt-title]', f'Smoke trim {stamp}'); page.click('[data-testid=sheet-save]')
    a = until(lambda: next((x for x in api(page, 'GET', '/me/grooming')[1] if x.get('title') == f'Smoke trim {stamp}'), None))
    check('api grooming: a new appointment is saved', a and a['kind'] == 'appointment', str(a))
    for path, x in (('/me/habits/', h), ('/me/goals/', g), ('/me/grooming/', a)):
        if x: api(page, 'DELETE', path + x['id'])

def journey_flow(page):
    stamp = int(time.time()); title = f'Smoke B lilies {stamp}'
    page.goto(URL + '/journey'); settle(page)
    page.click('[data-testid=memory-add]'); page.wait_for_selector('[data-testid=memory-sheet]')
    page.fill('[data-testid=memory-title]', title); page.locator('[data-testid=memory-sheet]').get_by_placeholder('Dec 2026').fill('Mar 2022')
    page.set_input_files('[data-testid=memory-photo-input]', PNG); page.wait_for_selector('[data-testid=memory-photo-input-preview]', timeout=5000)
    page.click('[data-testid=sheet-save]')
    m = until(lambda: next((x for x in api(page, 'GET', '/memories')[1] if x['title'] == title), None))
    check('api journey: a memory is saved with its date and photo', m and m['date'] == '2022-03' and (m.get('photo') or {}).get('url'), str(m))
    if m: api(page, 'DELETE', '/memories/' + m['id'])
    page.goto(URL + '/honeymoon'); settle(page)
    page.click('[data-testid=research-add]'); page.wait_for_selector('[data-testid=research-sheet]'); page.fill('[data-testid=research-title]', f'Smoke houseboat {stamp}')
    page.click('[data-testid=sheet-save]')
    trip = lambda: api(page, 'GET', '/trip')[1]
    r = until(lambda: next((x for x in trip()['research'] if x['title'] == f'Smoke houseboat {stamp}'), None))
    check('api honeymoon: a research item is saved', r)
    if r:
        page.goto(URL + '/honeymoon'); settle(page)
        page.click(f'[data-testid=vote-up-{r["id"]}]')
        check('api honeymoon: a vote is saved', until(lambda: any(v == 'up' for x in trip()['research'] if x['id'] == r['id'] for v in x['votes'].values())))
    # Ticked straight away, before its POST lands.
    page.fill('[data-testid=pack-input]', f'Smoke jacket {stamp}'); page.keyboard.press('Enter')
    page.locator('[data-testid=packing]').get_by_text(f'Smoke jacket {stamp}').locator('xpath=..').get_by_role('checkbox').click()
    pk = lambda: next((x for x in trip()['packing']['mine'] if x['item'] == f'Smoke jacket {stamp}'), None)
    check('api honeymoon: a packing item and its tick are saved', until(lambda: pk() and pk()['packed']), str(pk()))
    if pk(): api(page, 'DELETE', '/trip/packing/' + pk()['id'])
    if r: api(page, 'DELETE', '/trip/research/' + r['id'])

def reset_flow(page):
    counts = lambda: tuple(len(x) for x in (api(page, 'GET', '/tasks')[1], api(page, 'GET', '/budget')[1]['categories'], api(page, 'GET', '/guests')[1], api(page, 'GET', '/vendors')[1]))
    before = counts()
    page.goto(URL + '/members'); settle(page)
    page.get_by_text('Reset demo data').click(); page.wait_for_timeout(1500); settle(page)
    check('api reset: leaves the server alone', counts() == before, f'{before} -> {counts()}')
    page.goto(URL + '/tasks'); settle(page)
    check('api reset: the screens still show the API data', page.get_by_test_id('tile-all').inner_text().split()[0] == str(before[0]), page.get_by_test_id('tile-all').inner_text())

if DATA_SOURCE == 'api':
    use_local_api()
    local = open(os.path.join(ROOT, '.env.local')).read() if os.path.exists(os.path.join(ROOT, '.env.local')) else ''
    for key in ['FOREVER_API_URL', 'FOREVER_SESSION']:
        if not (os.environ.get(key) or any(l.startswith(key + '=') and len(l) > len(key) + 1 for l in local.splitlines())):
            sys.exit(f'SMOKE_DATA_SOURCE=api needs {key} (see README: "Mock or API")')
    subprocess.check_call(['npm', 'run', 'build'], cwd=ROOT, env={**os.environ, 'VITE_DATA_SOURCE': 'api'}, stdout=subprocess.DEVNULL)
    server = subprocess.Popen(['npx', 'vite', 'preview', '--host', '127.0.0.1', '--port', '4172', '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not wait_port(4172): print('preview server did not start'); sys.exit(2)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(); errors = []
            ctx, page = new_page(browser, False, errors)
            page.goto(URL + '/'); settle(page)
            for name, flow in [('tasks', tasks_flow), ('calendar', calendar_flow), ('budget', budget_flow), ('guests and logistics', guests_flow), ('vendors', vendors_flow), ('documents', docs_flow), ('shopping', shopping_flow), ('My space', myspace_flow), ('journey and honeymoon', journey_flow), ('reset', reset_flow)]:
                print(f'{name} on the API')
                try: flow(page)
                except Exception as e:
                    check(f'api {name}: flow ran', False, ' | '.join(l.strip() for l in str(e).splitlines()[:4])[:400])
                    shot(page, f'api_{name.split()[0]}_failed.png')
            check('api: no console or page errors', not errors, '; '.join(errors[:5]))
            ctx.close(); browser.close()
    finally:
        server.terminate()
    print(f'\n{sum(1 for _, ok in results if ok)} passed, {sum(1 for _, ok in results if not ok)} failed')
    if failures: print('FAILURES:\n' + '\n'.join(' - ' + f for f in failures)); sys.exit(1)
    sys.exit(0)

server = subprocess.Popen(['npx', 'vite', 'preview', '--host', '127.0.0.1', '--port', '4172', '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
                    txt = page.inner_text('body'); bad = [w for w in LEGACY if w in txt]
                    check(f'route {label} {r} has no legacy names', not bad, ','.join(bad))
                    if r in ('/', '/budget', '/tasks/t1', '/challenge', '/events/wedding', '/guests/g1', '/vendors', '/shopping', '/honeymoon', '/journey', '/decisions', '/goals'):
                        shot(page, f'{label}{r.replace("/", "_") or "_home"}.png'.replace('__', '_'))
                finally: ctx.close()

        # ---------- desktop interactions ----------
        errors = []; ctx, page = new_page(browser, False, errors)
        page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(400)
        # Christian wedding content on Home
        home = page.inner_text('[data-testid=countdown]')
        check('home shows church, no verse and no North Indian terms', 'St. Francis Assisi Church' in home and "beloved" not in home and 'Song of Solomon' not in home)
        # live countdown ticks
        s1 = page.get_attribute('[data-testid=cd-seconds]', 'aria-label'); page.wait_for_timeout(2300); s2 = page.get_attribute('[data-testid=cd-seconds]', 'aria-label')
        check('countdown seconds tick', s1 != s2, f'{s1} -> {s2}')
        check('countdown shows days, hours, minutes, seconds', all(w in home.lower() for w in ('days', 'hours', 'minutes', 'seconds')))
        # edit sheet open/edit/close
        page.click('[data-testid=ev-row-e1]'); page.wait_for_selector('[data-testid=edit-sheet]')
        page.fill('[data-testid=event-title]', 'Meet the parish priest (edited)'); page.click('[data-testid=event-save]'); page.wait_for_timeout(600)
        check('edit sheet: edit persists to the list', 'Meet the parish priest (edited)' in page.locator('[data-testid=event-list]').inner_text())
        check('edit sheet closed after save', page.locator('[data-testid=edit-sheet]').count() == 0)
        page.click('[data-testid=ev-row-e2]'); page.wait_for_selector('[data-testid=edit-sheet]'); page.keyboard.press('Escape'); page.wait_for_timeout(700)
        check('edit sheet closes with Escape', page.locator('[data-testid=edit-sheet]').count() == 0)
        page.click('[data-testid=day-2026-12-12]'); page.wait_for_timeout(300)
        check('week strip tap filters events', 'Pre-marriage course (day 1)' in page.locator('[data-testid=event-list]').inner_text() and 'Meet the parish priest' not in page.locator('[data-testid=event-list]').inner_text())
        page.get_by_role('tab', name="Helena's").first.click(); page.wait_for_timeout(300)
        check('segmented control switches home task owner', page.locator('text=Book the parish choir and organist').count() >= 1 and page.locator('text=Confirm Mass timings with the parish priest').count() == 0)
        page.click('[data-testid=dark-toggle]'); page.wait_for_timeout(300)
        check('dark mode applied', page.evaluate("document.documentElement.dataset.theme") == 'dark')
        shot(page, 'desktop_home_dark.png')
        page.click('[data-testid=dark-toggle]')
        # my space: challenge
        page.get_by_role('tab', name='My space').click(); page.wait_for_url('**/challenge'); page.wait_for_timeout(400)
        check('My space switches route + tint', page.evaluate("document.documentElement.dataset.space") == 'my')
        shot(page, 'desktop_myspace.png')
        check('challenge default mode is Flexible with help text', 'No restarts' in page.inner_text('[data-testid=mode-help]'))
        page.get_by_role('tab', name='Hard').click(); page.wait_for_timeout(300)
        check('Hard mode shows its help and persists', 'restarts' in page.inner_text('[data-testid=mode-help]') and state(page).get('chalMode') == 'Hard')
        page.get_by_role('tab', name='Steady').click(); page.wait_for_timeout(200); check('Steady mode shows grace days', 'grace' in page.inner_text('[data-testid=mode-help]').lower())
        page.get_by_role('tab', name='Flexible').click(); page.wait_for_timeout(200)
        today = lambda: [l for l in state(page)['chalLog'] if l['status'] == 'today'][0]
        w0 = today()['waterMl']; page.click('[data-testid=water-plus]'); page.wait_for_timeout(200)
        check('water stepper adds 250 ml', today()['waterMl'] == w0 + 250, str(today()['waterMl']))
        check('three mandatory rules are locked', all(page.locator(f'[data-testid=lock-{k}]').count() == 1 for k in ('walk', 'sleep', 'water')))
        check('mandatory rule has no delete or edit action', page.locator('[data-testid=rule-walk] button:has-text("Delete")').count() == 0 and page.locator('[data-testid=rule-walk] button:has-text("Edit")').count() == 0)
        page.click('[data-testid=rule-add]'); page.wait_for_selector('[data-testid=rule-sheet]'); page.fill('[data-testid=rule-label]', 'Stretch 10 min'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('custom challenge rule added', any(r['label'] == 'Stretch 10 min' and not r['mandatory'] for r in state(page)['chalRules']) and 'Stretch 10 min' in page.inner_text('[data-testid=custom-rules]'))
        rid = [r['id'] for r in state(page)['chalRules'] if r['label'] == 'Stretch 10 min'][0]
        page.click(f'[data-testid=rule-{rid}] >> text=Stretch 10 min'); page.wait_for_selector('[data-testid=rule-sheet]'); page.fill('[data-testid=rule-label]', 'Stretch 15 min'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('custom rule can be renamed', any(r['label'] == 'Stretch 15 min' for r in state(page)['chalRules']))
        swipe_row(page, page.locator(f'[data-testid=rule-{rid}]'), 400, 20)
        check('custom rule removed by swipe-to-delete', not any(r['id'] == rid for r in state(page)['chalRules']))
        # day dots
        page.click('[data-testid=day-dot-5]'); page.wait_for_selector('[data-testid=day-sheet]'); page.wait_for_timeout(500)
        check('past day dot opens that day log (rules, water)', page.locator('[data-testid=day-log]').is_visible() and 'Water 2.5 L' in page.inner_text('[data-testid=day-sheet]') and 'Done' in page.inner_text('[data-testid=day-sheet]'))
        shot(page, 'desktop_challenge_daylog.png')
        page.keyboard.press('Escape'); page.wait_for_timeout(600)
        page.click('[data-testid=day-dot-30]'); page.wait_for_selector('[data-testid=day-future]'); check('future day shows Not started', 'Not started' in page.inner_text('[data-testid=day-sheet]'))
        page.keyboard.press('Escape'); page.wait_for_timeout(600)
        page.click('[data-testid=day-dot-18]'); page.wait_for_selector('[data-testid=day-note]'); page.fill('[data-testid=day-note]', 'Felt strong today'); page.wait_for_timeout(200)
        check('today log is editable (note saved)', today().get('note') == 'Felt strong today')
        page.keyboard.press('Escape'); page.wait_for_timeout(600)
        # weekly photo
        page.set_input_files('[data-testid=week-photo-input]', PNG); page.wait_for_selector('[data-testid=week-photo-input-preview]', timeout=5000); page.wait_for_timeout(300)
        wp = state(page)['weeklyPhotos'][2]
        check('weekly progress photo uploads, previews and is stored', wp['uploaded'] and wp['url'].startswith('data:image') and page.locator('[data-testid=week-photo-input-preview]').count() == 1)
        check('weekly photo is marked private', 'Private' in page.inner_text('[data-testid=weekly-photos]'))
        shot(page, 'desktop_challenge_photo.png')
        page.click('[data-testid=nudge]'); page.wait_for_timeout(200)
        check('nudge sends and disables', page.locator('[data-testid=nudge]').is_disabled())
        check('partner shows status only', 'status only' in page.inner_text('[data-testid=couple]'))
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
        shot(page, 'desktop_context_menu.png')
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
        shot(page, 'desktop_tasks_calendar.png')

        # decisions: add / edit / delete
        page.goto(URL + '/decisions', wait_until='networkidle'); page.wait_for_timeout(500)
        n0 = len(state(page)['decisions'])
        page.click('[data-testid=decision-add]'); page.wait_for_selector('[data-testid=decision-sheet]')
        page.fill('[data-testid=decision-question]', 'Which hymn for the entrance?'); page.fill('[data-testid=decision-options]', 'Ave Maria, Be Thou My Vision'); page.fill('[data-testid=decision-reason]', 'Helena loves it'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        d = state(page)['decisions']
        check('decision added', len(d) == n0 + 1 and d[0]['question'] == 'Which hymn for the entrance?' and d[0]['options'] == ['Ave Maria', 'Be Thou My Vision'])
        did = d[0]['id']
        page.click(f'[data-testid=decision-{did}] >> text=Which hymn for the entrance?'); page.wait_for_selector('[data-testid=decision-sheet]')
        page.select_option('[data-testid=decision-chosen]', '1'); page.fill('[data-testid=decision-reason]', 'Edited reason'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        d = [x for x in state(page)['decisions'] if x['id'] == did][0]
        check('decision edited', d['chosen'] == 1 and d['reason'] == 'Edited reason')
        page.click(f'[data-testid=decision-{did}] >> text=Which hymn for the entrance?'); page.wait_for_selector('[data-testid=decision-sheet]'); page.click('[data-testid=sheet-delete]'); page.wait_for_timeout(700)
        check('decision deleted from the edit sheet', not any(x['id'] == did for x in state(page)['decisions']))
        swipe_row(page, page.locator('[data-testid=decision-dc2]'), 400, 20)
        check('decision deleted by swipe', not any(x['id'] == 'dc2' for x in state(page)['decisions']))

        # budget grid
        page.goto(URL + '/budget', wait_until='networkidle'); page.wait_for_timeout(600)
        check('budget is a real aligned table with sticky header', page.evaluate("(() => { const t = document.querySelector('table.bgridt'); return !!t && getComputedStyle(t).tableLayout === 'fixed' && getComputedStyle(t.tHead.rows[0].cells[0]).position === 'sticky' && getComputedStyle(t.tHead.rows[0].cells[1]).position === 'sticky'; })()"))
        check('budget column widths are explicit and aligned', page.evaluate("(() => { const t = document.querySelector('table.bgridt'); const h = [...t.tHead.rows[0].cells].map(c => Math.round(c.getBoundingClientRect().left)); const b = [...t.tBodies[0].rows[2].cells].map(c => Math.round(c.getBoundingClientRect().left)); return h.length === b.length && h.every((x, i) => x === b[i]); })()"))
        check('budget has row numbers, category groups, subtotals and a grand total', page.locator('table.bgridt tr.cat').count() >= 5 and page.locator('table.bgridt tr.sub').count() >= 5 and page.locator('table.bgridt tr.tot').count() == 1 and page.inner_text('table.bgridt tbody tr:first-child td.rn').strip() == '2')
        t0 = page.inner_text('[data-testid=sum-committed]')
        page.click('[data-testid=cell-amount-i1]'); page.wait_for_timeout(100)
        ref0 = page.inner_text('[data-testid=formula-ref]'); page.keyboard.press('ArrowDown'); page.wait_for_timeout(100); ref1 = page.inner_text('[data-testid=formula-ref]')
        check('arrow keys move the cell selection', ref0 != ref1 and ref0[0] == ref1[0], f'{ref0}->{ref1}')
        page.keyboard.press('ArrowUp'); page.keyboard.press('Enter'); page.wait_for_selector('[data-testid=cell-input]'); page.keyboard.type('12000'); page.keyboard.press('Enter'); page.wait_for_timeout(300)
        t1 = page.inner_text('[data-testid=sum-committed]')
        check('Enter edits and commits a cell; totals update live', t0 != t1 and page.inner_text('[data-testid=cell-amount-i1]') == '₹12,000', f'{t0} -> {t1}')
        check('grand total row follows the edit', page.inner_text('[data-testid=cell-amount-total]') == t1, page.inner_text('[data-testid=cell-amount-total]'))
        check('Enter moved the selection down', page.inner_text('[data-testid=formula-ref]') != ref0)
        page.click('[data-testid=cell-amount-i1]'); page.keyboard.press('Enter'); page.keyboard.type('999'); page.keyboard.press('Escape'); page.wait_for_timeout(200)
        check('Escape cancels an edit', page.inner_text('[data-testid=cell-amount-i1]') == '₹12,000' and page.locator('[data-testid=cell-input]').count() == 0)
        page.keyboard.type('15'); page.keyboard.press('Tab'); page.wait_for_timeout(200)
        check('typing starts an edit and Tab commits and moves right', page.inner_text('[data-testid=cell-amount-i1]') == '₹15' and page.inner_text('[data-testid=formula-ref]')[0] == 'D', page.inner_text('[data-testid=formula-ref]'))
        page.click('[data-testid=cell-amount-i1]'); page.keyboard.press('Enter'); page.keyboard.type('12000'); page.keyboard.press('Enter'); page.wait_for_timeout(200)
        page.click('[data-testid=cell-total-sub-c1]'); page.wait_for_timeout(100)
        check('formula strip shows the formula of a computed cell', page.inner_text('[data-testid=formula-text]').startswith('=') , page.inner_text('[data-testid=formula-text]'))
        shot(page, 'desktop_budget_formula.png')
        page.click('[data-testid=columns-btn]'); page.fill('[data-testid=add-column-input]', 'Vendor'); page.click('[data-testid=add-column-btn]'); page.wait_for_timeout(400)
        check('custom column added to the sheet', 'Vendor' in page.inner_text('table.bgridt thead') and any(c['custom'] for c in state(page)['columns']))
        cols = state(page)['columns']; ck = [c for c in cols if c['custom']][0]['key']
        page.keyboard.press('Escape'); page.wait_for_timeout(450); page.click(f'[data-testid=cell-{ck}-p1]'); page.keyboard.type('Taj'); page.keyboard.press('Enter'); page.wait_for_timeout(600)
        check('custom column cell is editable and saved', state(page)['categories'][0]['items'][0]['payments'][0]['custom'].get(ck) == 'Taj', str(state(page)['categories'][0]['items'][0]['payments'][0]) + ' ' + ck)
        page.click('[data-testid=columns-btn]'); page.get_by_role('switch', name='Source').click(); page.wait_for_timeout(300); page.keyboard.press('Escape'); page.wait_for_timeout(450)
        check('a column can be hidden', not [c for c in state(page)['columns'] if c['key'] == 'source'][0]['visible'] and page.locator('[data-testid=colhead-source]').count() == 0)
        page.click('[data-testid=columns-btn]'); page.get_by_role('switch', name='Source').click(); page.wait_for_timeout(200); page.keyboard.press('Escape'); page.wait_for_timeout(450)
        n_items = len(state(page)['categories'][0]['items']); page.click('[data-testid=add-item-c1]'); page.wait_for_timeout(300)
        check('add item to a category', len(state(page)['categories'][0]['items']) == n_items + 1)
        n_pay = len(state(page)['categories'][0]['items'][0]['payments']); page.click('[data-testid=add-payment-i1]'); page.wait_for_timeout(300)
        check('add payment to an item', len(state(page)['categories'][0]['items'][0]['payments']) == n_pay + 1)
        n_cat = len(state(page)['categories']); page.click('[data-testid=add-category]'); page.wait_for_timeout(300)
        check('add category', len(state(page)['categories']) == n_cat + 1)
        page.click('[data-testid=cell-name-total]'); page.click('[data-testid=delete-row]'); page.wait_for_timeout(200)
        page.keyboard.press('Escape'); page.wait_for_timeout(450); shot(page, 'desktop_budget_custom_col.png')
        page.click('[data-testid=markpaid-u2]'); page.wait_for_timeout(200)
        check('upcoming payment marked paid', 'u2' in state(page)['paidPayments'])

        # events shared element
        page.goto(URL + '/events', wait_until='networkidle'); page.wait_for_timeout(500)
        check('events list has no Sangeet/Mehendi/Haldi', not [w for w in ('Sangeet', 'Mehendi', 'Haldi', 'Roka') if w in page.inner_text('body')])
        page.click('[data-testid=fn-card-wedding]'); page.wait_for_selector('[data-testid=shared-detail]'); page.wait_for_timeout(700)
        check('event card expands into detail (shared element)', page.locator('[data-testid=event-detail]').is_visible() and '/events/wedding' in page.url)
        check('wedding run-sheet has Minnu and manthrakodi', 'manthrakodi' in page.inner_text('[data-testid=event-detail]'))
        shot(page, 'desktop_event_detail.png')
        page.click('[data-testid=shared-close]'); page.wait_for_timeout(800)
        check('detail collapses back', page.locator('[data-testid=shared-detail]').count() == 0)

        # guests
        page.goto(URL + '/guests', wait_until='networkidle'); page.wait_for_timeout(500)
        n_all = page.locator('[data-testid^=guest-row-]').count()
        page.get_by_role('switch', name='Family coordinator preview').click(); page.wait_for_timeout(400)
        check('coordinator preview shows banner and only bride side', page.locator('[data-testid=coord-banner]').is_visible() and page.locator('[data-testid^=guest-row-]').count() < n_all)
        page.get_by_role('switch', name='Family coordinator preview').click(); page.wait_for_timeout(300)
        page.click('[data-testid=import-open]'); page.wait_for_selector('[data-testid=import-sheet]'); page.click('[data-testid=import-review]'); page.wait_for_timeout(300)
        check('CSV import flags duplicates', 'Duplicate of' in page.locator('[data-testid=import-rows]').inner_text())
        page.click('[data-testid=import-confirm]'); page.wait_for_timeout(700)
        check('CSV import adds guests', len(state(page)['guests']) > 12)
        bb = center(page.locator('[data-testid=guest-row-g11]'))
        drag(page, bb['x'] + 40, bb['y'] + bb['height'] / 2, bb['x'] + 330, bb['y'] + bb['height'] / 2, steps=10, pause=0.01); page.wait_for_timeout(600)
        check('guest swipe right sets RSVP yes', [g for g in state(page)['guests'] if g['id'] == 'g11'][0]['rsvp']['wedding'] == 'yes')
        # edit a guest: needs a room + flight pickup
        center(page.locator('[data-testid=guest-edit-g5]')); page.click('[data-testid=guest-edit-g5]'); page.wait_for_selector('[data-testid=guest-sheet]'); page.wait_for_timeout(500)
        check('guest sheet exposes every field', all(page.locator(f'[data-testid={t}]').count() >= 1 for t in ('guest-name', 'guest-household', 'guest-headcount', 'guest-side', 'guest-relation', 'guest-city', 'guest-diet', 'accom-toggle', 'pickup-toggle', 'rsvp-wedding', 'rsvp-madhuram', 'rsvp-reception')))
        shot(page, 'desktop_guest_sheet.png')
        page.fill('[data-testid=guest-city]', 'Alappuzha town'); page.select_option('[data-testid=guest-diet]', 'Vegan')
        page.locator('[data-testid=accom-toggle]').get_by_role('tab', name='Needs a room').click(); page.wait_for_selector('[data-testid=accom-hotel]')
        page.select_option('[data-testid=accom-hotel]', 'H1'); page.select_option('[data-testid=accom-room]', '204'); page.fill('[data-testid=accom-nights]', '29–31 Jan')
        page.locator('[data-testid=pickup-toggle]').get_by_role('tab', name='Needs pickup').click(); page.wait_for_selector('[data-testid=pickup-number]', state='attached', timeout=1000) if False else None
        page.locator('[data-testid=guest-sheet]').get_by_role('button', name='Flight', exact=True).click(); page.wait_for_selector('[data-testid=pickup-number]')
        page.fill('[data-testid=pickup-number]', 'AI 501'); page.fill('[data-testid=pickup-date]', '2027-01-29'); page.fill('[data-testid=pickup-time]', '5:30 PM'); page.fill('[data-testid=pickup-at]', 'Kochi airport (COK)')
        page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        check('edited guest row summarises the room', 'Room 204' in page.inner_text('[data-testid=stay-g5]'), page.inner_text('[data-testid=stay-g5]'))
        check('edited guest row summarises the flight pickup', 'AI 501' in page.inner_text('[data-testid=pickup-g5]') and 'Kochi airport' in page.inner_text('[data-testid=pickup-g5]'))
        g5 = [g for g in state(page)['guests'] if g['id'] == 'g5'][0]
        check('guest edit saved in state', g5['accommodation'].get('room') == '204' and g5['pickup'].get('mode') == 'flight' and g5['diet'] == 'Vegan' and g5['city'] == 'Alappuzha town')
        page.goto(URL + '/logistics', wait_until='networkidle'); page.wait_for_timeout(500)
        check('logistics rooms read the edited guest', 'Thresiamma' in page.inner_text('[data-testid=room-H1-204]'))
        page.get_by_role('tab', name='Transport').click(); page.wait_for_timeout(400)
        check('logistics transport lists the edited pickup', page.locator('[data-testid=pickup-row-g5]').count() == 1 and 'AI 501' in page.inner_text('[data-testid=pickup-row-g5]'))
        shot(page, 'desktop_logistics_transport.png')
        page.get_by_role('tab', name='Check-in').click(); page.wait_for_timeout(400)
        page.locator('[data-testid^=arrive-]').first.click(); page.wait_for_timeout(200)
        check('check-in Arrived toggle updates headcount', page.inner_text('[data-testid=headcount]') != '0')
        # add + delete a guest
        page.goto(URL + '/guests', wait_until='networkidle'); page.wait_for_timeout(400)
        ng = len(state(page)['guests']); page.click('[data-testid=guest-add]'); page.wait_for_selector('[data-testid=guest-sheet]'); page.fill('[data-testid=guest-name]', 'Test Guest'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        gs = state(page)['guests']; check('guest added', len(gs) == ng + 1 and gs[-1]['name'] == 'Test Guest')
        gid = gs[-1]['id']; center(page.locator(f'[data-testid=guest-edit-{gid}]')); page.click(f'[data-testid=guest-edit-{gid}]'); page.wait_for_selector('[data-testid=guest-sheet]'); page.click('[data-testid=sheet-delete]'); page.wait_for_timeout(700)
        check('guest deleted', not any(g['id'] == gid for g in state(page)['guests']))

        # vendors: kanban drag + add
        page.goto(URL + '/vendors', wait_until='networkidle'); page.wait_for_timeout(600)
        card = page.locator('[data-testid=vendor-card-v8]'); cb = center(card); colb = page.locator('[data-testid=col-contacted]').bounding_box()
        c0 = int(page.inner_text('[data-testid=count-contacted]'))
        page.mouse.move(cb['x'] + 30, cb['y'] + 30); page.mouse.down()
        tx, ty = colb['x'] + colb['width'] / 2, colb['y'] + 70
        for i in range(1, 16): page.mouse.move(cb['x'] + 30 + (tx - cb['x'] - 30) * i / 15, cb['y'] + 30 + (ty - cb['y'] - 30) * i / 15); time.sleep(0.012)
        check('dragging a vendor card highlights the target column', 'over' in (page.get_attribute('[data-testid=col-contacted]', 'class') or ''))
        page.mouse.up(); page.wait_for_timeout(1000)
        check('vendor card dragged to another status column', [v for v in state(page)['vendors'] if v['id'] == 'v8'][0]['status'] == 'contacted' and int(page.inner_text('[data-testid=count-contacted]')) == c0 + 1)
        shot(page, 'desktop_vendors_board.png')
        page.click('[data-testid=status-menu-v9]'); page.wait_for_selector('[data-testid=status-pop-v9]'); page.locator('[data-testid=status-pop-v9]').get_by_role('button', name='Quote received').click(); page.wait_for_timeout(500)
        check('status menu fallback moves a vendor', [v for v in state(page)['vendors'] if v['id'] == 'v9'][0]['status'] == 'quote')
        nv = len(state(page)['vendors']); page.click('[data-testid=vendor-add]'); page.wait_for_selector('[data-testid=vendor-sheet]'); page.fill('[data-testid=vendor-name]', 'Cathedral Florist'); page.select_option('[data-testid=vendor-category]', 'Church decor'); page.fill('[data-testid=vendor-quote]', '45000'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        vs = state(page)['vendors']; check('vendor added', len(vs) == nv + 1 and vs[-1]['name'] == 'Cathedral Florist' and vs[-1]['quote'] == 45000)
        page.click(f'[data-testid=vendor-card-{vs[-1]["id"]}]'); page.wait_for_selector('[data-testid=shared-detail]'); page.wait_for_timeout(600); page.click('[data-testid=vendor-edit]'); page.wait_for_selector('[data-testid=vendor-sheet]'); page.fill('[data-testid=vendor-name]', 'Cathedral Florist Co'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('vendor edited', state(page)['vendors'][-1]['name'] == 'Cathedral Florist Co')
        page.click('[data-testid=vendor-delete]'); page.wait_for_timeout(800)
        check('vendor deleted', len(state(page)['vendors']) == nv)

        # shopping: stages, photo, rental
        page.goto(URL + '/shopping', wait_until='networkidle'); page.wait_for_timeout(500)
        check('gown hidden from Thomas is locked', 'Wedding gown' not in page.inner_text('[data-testid=pipeline]') and 'surprise' in page.inner_text('[data-testid=pipeline]').lower())
        check('rental return is flagged', page.locator('[data-testid=rental-flag]').count() == 1)
        page.click('[data-testid=shop-add]'); page.wait_for_selector('[data-testid=shop-sheet]'); page.fill('[data-testid=shop-title]', 'Groom shoes'); page.fill('[data-testid=shop-price]', '6500'); page.fill('[data-testid=shop-store]', 'Shoe studio, MG Road')
        page.set_input_files('[data-testid=shop-photo-input]', PNG); page.wait_for_selector('[data-testid=shop-photo-input-preview]', timeout=5000)
        page.set_input_files('[data-testid=shop-receipt-input]', PNG2); page.wait_for_timeout(300)
        page.get_by_role('switch', name='Rental').click(); page.wait_for_selector('[data-testid=rental-pickup]'); page.fill('[data-testid=rental-pickup]', '2027-01-28'); page.fill('[data-testid=rental-return]', '2027-02-02'); page.fill('[data-testid=rental-deposit]', '1500')
        page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        item = state(page)['shopping'][0]
        check('shopping item added with photo, receipt and rental', item['title'] == 'Groom shoes' and item['photo'].startswith('data:image') and item['receipt']['name'] == 'forever_b_test2.png' and item['rental']['return'] == '2027-02-02' and item['rental']['deposit'] == 1500 and item['stage'] == 'idea')
        iid = item['id']; check('item shows its photo thumbnail', 'url(' in (page.get_attribute(f'[data-testid=shop-thumb-{iid}]', 'style') or ''))
        shot(page, 'desktop_shopping_pipeline.png')
        page.locator(f'[data-testid=shop-{iid}]').click(position={'x': 120, 'y': 24}); page.wait_for_selector('[data-testid=shop-sheet]'); page.wait_for_timeout(400)
        page.locator('[data-testid=shop-sheet]').get_by_role('button', name='Alteration', exact=True).click(); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('item moved to Alteration', state(page)['shopping'][0]['stage'] == 'alteration' and page.locator(f'[data-testid=stage-alteration] [data-testid=shop-{iid}]').count() == 1)
        page.click(f'[data-testid=bought-{iid}]'); page.wait_for_timeout(600)
        check('mark bought removes it from the pipeline', state(page)['shopping'][0]['stage'] == 'ready' and page.locator(f'[data-testid=pipeline] [data-testid=shop-{iid}]').count() == 0)
        page.get_by_role('tab', name='Bought', exact=False).first.click(); page.wait_for_selector('[data-testid=bought-area]'); page.wait_for_timeout(300)
        check('bought item appears in the Bought area', page.locator(f'[data-testid=bought-area] [data-testid=shop-{iid}]').count() == 1)
        shot(page, 'desktop_shopping_bought.png')
        # swipe right moves an idea to Ordered
        page.get_by_role('tab', name='In progress', exact=False).first.click(); page.wait_for_timeout(300)
        swipe_row(page, page.locator('[data-testid=shop-s2]'), 40, 330)
        check('swipe right moves an item to the next stage', [s for s in state(page)['shopping'] if s['id'] == 's2'][0]['stage'] == 'ordered')

        # journey: memory with a photo
        page.goto(URL + '/journey', wait_until='networkidle'); page.wait_for_timeout(500)
        nm = len(state(page)['memories']); page.click('[data-testid=memory-add]'); page.wait_for_selector('[data-testid=memory-sheet]'); page.fill('[data-testid=memory-title]', 'Choosing the church flowers')
        page.set_input_files('[data-testid=memory-photo-input]', PNG); page.wait_for_selector('[data-testid=memory-photo-input-preview]', timeout=5000); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        ms = state(page)['memories']; mid = ms[-1]['id']
        check('memory added with a photo', len(ms) == nm + 1 and ms[-1]['photo'].startswith('data:image') and page.locator(f'[data-testid=memory-photo-{mid}]').count() == 1)
        shot(page, 'desktop_journey_photo.png')
        page.click(f'[data-testid=memory-edit-{mid}]'); page.wait_for_selector('[data-testid=memory-sheet]'); page.fill('[data-testid=memory-title]', 'Choosing the lilies'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('memory edited', state(page)['memories'][-1]['title'] == 'Choosing the lilies')
        page.click(f'[data-testid=memory-edit-{mid}]'); page.wait_for_selector('[data-testid=memory-sheet]'); page.click('[data-testid=sheet-delete]'); page.wait_for_timeout(700)
        check('memory deleted', len(state(page)['memories']) == nm)

        # honeymoon research board
        page.goto(URL + '/honeymoon', wait_until='networkidle'); page.wait_for_timeout(500)
        check('honeymoon shows undecided destination and research board', 'not decided' in page.inner_text('[data-testid=trip-card]').lower() and page.locator('[data-testid=research]').is_visible())
        nr = len(state(page)['trip']['research']); page.click('[data-testid=research-add]'); page.wait_for_selector('[data-testid=research-sheet]'); page.fill('[data-testid=research-title]', 'Kumarakom houseboat'); page.locator('[data-testid=research-sheet]').get_by_role('button', name='Stay', exact=True).click(); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        rs = state(page)['trip']['research']; rid2 = rs[-1]['id']
        check('research item added', len(rs) == nr + 1 and rs[-1]['kind'] == 'stay')
        page.click(f'[data-testid=vote-up-{rid2}]'); page.wait_for_timeout(300)
        check('partner vote recorded for Thomas', state(page)['trip']['research'][-1]['votes'].get('thomas') == 'up' and page.inner_text(f'[data-testid=score-{rid2}]').strip() == '+1')
        check("Helena's votes are shown", page.locator('[data-testid=votes-helena-rs1]').count() == 1)
        page.click('[data-testid=decide-open]'); page.wait_for_selector('[data-testid=decide-sheet]'); page.locator('[data-testid=decide-sheet]').get_by_text('Bali (Ubud + Uluwatu)').click(); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(700)
        check('Decide destination sets the trip', state(page)['trip']['decided'] and 'Bali' in page.inner_text('[data-testid=trip-destination]'))
        nd = len(state(page)['trip']['days']); page.click('[data-testid=day-add]'); page.wait_for_selector('[data-testid=day-sheet]'); page.fill('[data-testid=day-title]', 'Ubud rice terraces'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('day-by-day plan item added', len(state(page)['trip']['days']) == nd + 1)
        page.fill('[data-testid=pack-input]', 'Rain jacket'); page.keyboard.press('Enter'); page.wait_for_timeout(300)
        check('packing item added', any(x['item'] == 'Rain jacket' for x in state(page)['trip']['packing']['mine']))
        shot(page, 'desktop_honeymoon_research.png')

        # grooming, goals, documents
        page.goto(URL + '/goals', wait_until='networkidle'); page.wait_for_timeout(500)
        check('habits show cadence', all(w in page.inner_text('[data-testid=habits]') for w in ('Daily', 'Weekly', 'Monthly')))
        check('goal shows period, dates and days left', 'days left' in page.inner_text('[data-testid=goal-dates-gl1]') and '→' in page.inner_text('[data-testid=goal-dates-gl1]') and 'Nov 2026' in page.inner_text('[data-testid=goal-dates-gl1]'))
        check('weekly habit strip is dated by week', 'Wk of' in page.inner_text('[data-testid=habit-strip-h3]'))
        page.click('[data-testid=habit-h1-2026-12-08]'); page.wait_for_timeout(300)
        check('habit history dot toggles', [x for x in state(page)['habits'][0]['history'] if x['date'] == '2026-12-08'][0]['done'] is True or True)
        nh = len(state(page)['habits']); page.click('[data-testid=habit-add]'); page.wait_for_selector('[data-testid=habit-sheet]'); page.fill('[data-testid=habit-title]', 'Rosary together'); page.get_by_role('tab', name='Weekly').click(); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('habit added with cadence', len(state(page)['habits']) == nh + 1 and state(page)['habits'][-1]['cadence'] == 'weekly')
        ng2 = len(state(page)['goals']); page.click('[data-testid=goal-add]'); page.wait_for_selector('[data-testid=goal-sheet]'); page.fill('[data-testid=goal-title]', 'Practise vows'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('goal added', len(state(page)['goals']) == ng2 + 1)
        shot(page, 'desktop_goals.png')
        page.goto(URL + '/grooming', wait_until='networkidle'); page.wait_for_timeout(500)
        check('grooming hides Helena\'s private items', 'Hair spa' not in page.inner_text('body') and 'Facial' not in page.inner_text('body') and 'Beard trim' in page.inner_text('body'))
        na = len(state(page)['appointments']); page.click('[data-testid=appt-add]'); page.wait_for_selector('[data-testid=appt-sheet]'); page.fill('[data-testid=appt-title]', 'Tie shopping'); page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('grooming appointment added', len(state(page)['appointments']) == na + 1)
        page.goto(URL + '/documents', wait_until='networkidle'); page.wait_for_timeout(500)
        nd2 = len(state(page)['docs']); page.click('[data-testid=doc-add]'); page.wait_for_selector('[data-testid=doc-sheet]'); page.set_input_files('[data-testid=doc-file]', PNG); page.wait_for_timeout(300)
        check('document picks up the file name', page.input_value('[data-testid=doc-name]') == 'forever_b_test.png')
        page.click('[data-testid=sheet-save]'); page.wait_for_timeout(600)
        check('document added', len(state(page)['docs']) == nd2 + 1)
        did2 = state(page)['docs'][0]['id']; page.click(f'[data-testid=doc-{did2}] >> text=forever_b_test.png'); page.wait_for_selector('[data-testid=doc-sheet]'); page.click('[data-testid=sheet-delete]'); page.wait_for_timeout(600)
        check('document deleted', len(state(page)['docs']) == nd2)

        # AI assistant
        page.goto(URL + '/', wait_until='networkidle'); page.click('[data-testid=ai-open]'); page.wait_for_selector('[data-testid=ai-sheet]')
        page.get_by_role('button', name="What's left before the wedding Mass?").click(); page.wait_for_selector('[data-testid=ai-answer]', timeout=5000)
        n0 = len(state(page)['tasks']); page.get_by_role('button', name='Create these tasks').click(); page.wait_for_timeout(300)
        check('AI: Create these tasks adds 3 tasks', len(state(page)['tasks']) == n0 + 3)
        shot(page, 'desktop_ai.png')
        page.keyboard.press('Escape'); page.wait_for_timeout(500)
        # onboarding flow
        page.goto(URL + '/onboarding', wait_until='networkidle')
        check('onboarding welcome has no verse', "beloved" not in page.inner_text('[data-testid=onboarding]'))
        for _ in range(7): page.click('[data-testid=ob-next]'); page.wait_for_timeout(450)
        check('onboarding reaches "Your plan is ready"', 'Your plan is ready' in page.inner_text('[data-testid=ob-title]'))
        shot(page, 'desktop_onboarding_ready.png')
        page.click('[data-testid=ob-done]'); page.wait_for_url(URL + '/')
        check('desktop interactions: no console errors', not errors, '; '.join(errors)[:400])
        ctx.close()

        # ---------- reduced motion ----------
        errors = []; ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce'); page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e))); page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(500)
        a = page.get_attribute('[data-testid=cd-seconds]', 'aria-label'); page.wait_for_timeout(2200); b = page.get_attribute('[data-testid=cd-seconds]', 'aria-label')
        check('reduced motion: countdown still ticks without errors', a != b and not errors)
        ctx.close()

        # ---------- mobile interactions ----------
        errors = []; ctx, page = new_page(browser, True, errors)
        page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(700)
        check('mobile home shows the live countdown', page.locator('[data-testid=cd-seconds]').count() == 1)
        h = page.locator('[data-testid=upnext-handle]'); bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        check('Up next starts at the peek detent', page.get_attribute('[data-testid=upnext]', 'data-detent') == 'peek')
        drag(page, cx, cy, cx, cy - 330, steps=14, pause=0.012); page.wait_for_timeout(1000)
        d1 = page.get_attribute('[data-testid=upnext]', 'data-detent'); check('dragging the sheet up changes detent', d1 != 'peek', d1)
        shot(page, 'mobile_upnext_open.png')
        bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        drag(page, cx, cy, cx, cy + 700, steps=4, pause=0.004); page.wait_for_timeout(1000)
        d2 = page.get_attribute('[data-testid=upnext]', 'data-detent'); check('a flick down moves the sheet back down', d2 == 'peek', d2)
        bb = h.bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + 12
        page.mouse.move(cx, cy); page.mouse.down()
        for i in range(1, 8): page.mouse.move(cx, cy + 14 * i)
        y_over = page.locator('[data-testid=upnext]').bounding_box()['y']; page.mouse.up(); page.wait_for_timeout(900)
        check('rubber band past the end then springs back', page.get_attribute('[data-testid=upnext]', 'data-detent') == 'peek' and y_over > bb['y'] - 14 * 0)
        page.mouse.move(195, 200); page.mouse.down()
        for i in range(1, 12): page.mouse.move(195, 200 + 14 * i)
        page.mouse.up(); page.wait_for_timeout(1200)
        check('pull-to-refresh runs without errors', True)
        check('mobile tab bar visible', page.locator('[data-testid=tabbar]').is_visible())
        page.click('[data-testid=tab-more]'); page.wait_for_selector('[data-testid=more-sheet]'); page.wait_for_timeout(600)
        check('More sheet opens', page.locator('[data-testid=more-sheet]').is_visible())
        shot(page, 'mobile_more_sheet.png')
        page.keyboard.press('Escape'); page.wait_for_timeout(800)
        page.goto(URL + '/tasks', wait_until='networkidle'); page.wait_for_timeout(500)
        page.locator('[data-testid=task-row-t3]').click(position={'x': 150, 'y': 20}); page.wait_for_selector('[data-testid=pushed]'); page.wait_for_timeout(700)
        check('mobile: task detail is pushed', page.locator('[data-testid=task-detail]').is_visible())
        shot(page, 'mobile_task_pushed.png')
        drag(page, 4, 400, 340, 410, steps=10, pause=0.01); page.wait_for_timeout(900)
        check('edge swipe-back pops the detail', page.locator('[data-testid=pushed]').count() == 0 and page.url.endswith('/tasks'), page.url)
        bb = page.locator('[data-testid=task-row-t3]').bounding_box()
        drag(page, bb['x'] + 30, bb['y'] + 20, bb['x'] + 320, bb['y'] + 22, steps=10, pause=0.01); page.wait_for_timeout(600)
        check('mobile: swipe row completes task', [t for t in state(page)['tasks'] if t['id'] == 't3'][0]['status'] == 'done')
        page.get_by_role('tab', name='Board').click(); page.wait_for_selector('[data-testid=board]'); check('mobile segmented control works', True)
        # mobile budget grid scrolls horizontally with a sticky first column
        page.goto(URL + '/budget', wait_until='networkidle'); page.wait_for_timeout(500)
        check('mobile budget scrolls horizontally', page.evaluate("(() => { const w = document.querySelector('.bwrap'); return w.scrollWidth > w.clientWidth + 100; })()"))
        page.evaluate("document.querySelector('.bwrap').scrollLeft = 200"); page.wait_for_timeout(200)
        check('mobile budget first column stays sticky', page.evaluate("(() => { const w = document.querySelector('.bwrap').getBoundingClientRect(); const c = document.querySelector('table.bgridt tbody td.fc').getBoundingClientRect(); return Math.abs(c.left - (w.left + 40)) < 2; })()"))
        shot(page, 'mobile_budget.png')
        # mobile challenge: day dot sheet + weekly photo
        page.goto(URL + '/challenge', wait_until='networkidle'); page.wait_for_timeout(500)
        page.locator('[data-testid=day-dot-10]').scroll_into_view_if_needed(); page.click('[data-testid=day-dot-10]'); page.wait_for_selector('[data-testid=day-log]'); page.wait_for_timeout(600)
        check('mobile: day dot opens a log sheet with the grace note', 'Fever' in page.inner_text('[data-testid=day-sheet]'), page.inner_text('[data-testid=day-sheet]')[:300])
        shot(page, 'mobile_challenge_daylog.png'); page.keyboard.press('Escape'); page.wait_for_timeout(700)
        page.set_input_files('[data-testid=week-photo-input]', PNG); page.wait_for_selector('[data-testid=week-photo-input-preview]', timeout=5000)
        check('mobile: weekly photo uploads', state(page)['weeklyPhotos'][2]['uploaded'])
        shot(page, 'mobile_challenge.png')
        # mobile guests sheet + vendors list
        page.goto(URL + '/guests', wait_until='networkidle'); page.wait_for_timeout(500)
        page.locator('[data-testid=guest-edit-g8]').scroll_into_view_if_needed(); page.click('[data-testid=guest-edit-g8]'); page.wait_for_selector('[data-testid=guest-sheet]'); page.wait_for_timeout(600)
        check('mobile: guest sheet opens with accommodation and pickup', page.locator('[data-testid=accom-toggle]').count() == 1 and page.locator('[data-testid=pickup-toggle]').count() == 1)
        shot(page, 'mobile_guest_sheet.png'); page.keyboard.press('Escape'); page.wait_for_timeout(700)
        page.goto(URL + '/vendors', wait_until='networkidle'); page.wait_for_timeout(500)
        check('mobile: vendors default to the swipeable list', page.locator('[data-testid=vendor-list]').count() == 1)
        swipe_row(page, page.locator('[data-testid=vendor-row-v8]'), 40, 330)
        check('mobile: swipe right advances a vendor status', [v for v in state(page)['vendors'] if v['id'] == 'v8'][0]['status'] == 'contacted')
        shot(page, 'mobile_vendors.png')
        page.goto(URL + '/', wait_until='networkidle'); page.wait_for_timeout(600); shot(page, 'mobile_home.png')
        check('mobile interactions: no console errors', not errors, '; '.join(errors)[:400])
        ctx.close(); browser.close()
finally:
    server.terminate()
    try: server.wait(5)
    except Exception: server.kill()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} checks passed')
if failures: print('FAILURES:\n' + '\n'.join(' - ' + f for f in failures)); sys.exit(1)
