"""Smoke test for Variant A. Builds, starts `vite preview` on a free 127.0.0.1 port (SMOKE_PORT to pick one), visits every route at desktop
and mobile, fails on console/page errors, and runs key interactions. Run from the app folder:
python3 tests/smoke.py

SMOKE_DATA_SOURCE=api runs only the modules switched to the API (Tasks), against a local API it
starts (shared/testing/local_api.py); with SMOKE_API=remote, against the API that FOREVER_API_URL names,
signed in with FOREVER_SESSION (see README: "Mock or API").

SMOKE_DATA_SOURCE=api SMOKE_AUTH=signed-out starts the local API with nobody signed in and checks sign-in
(the sign-in screen, the privacy link, landing back on the asked-for page), sign-out and an expired session,
at desktop and mobile width.

SMOKE_DATA_SOURCE=api SMOKE_AUTH=invite-only does the same with a stranger (no invite, not allowed to
create a workspace): signing in shows the invite-only screen, and its Sign out returns to the sign-in screen.

SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=fresh starts the local API signed in as Joel to a new, empty workspace and
checks Onboarding (#37) end to end: sent there from any route, step 1 (Functions and The wedding), step 2 (dates,
times and venues, "not fixed yet"), step 3 (the combined Target, template categories with planned amounts, the
personal Target), step 4 (Sources and Contributions), saving as it goes, Back, step 5 (inviting Tara, #39), step 6
(personal prep, each pick a Visible goal), finishing, the budget sheet afterwards, and never again; at mobile width first.

SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=invited starts the local API signed in as Tara, who has just joined by invite,
and checks her own two steps of Onboarding (#39): her personal Target, then personal prep, never the couple's steps;
at mobile width first, then end to end at desktop.

SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=names gives the two Partners names the demo doesn't have (SMOKE_PARTNERS="First,Second"
for others) and checks the screens name and colour both of them.

SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=coordinator (or =helper) starts the local API signed in as someone invited in that
role, to a workspace with one of everything, and checks they see only what docs/access.md allows, on every route."""
import csv, io, json, os, re, struct, zlib, subprocess, sys, time, socket, signal, tempfile
import hashlib, hmac, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'shared', 'testing'))
from local_api import use_local_api  # API mode runs on a local API unless SMOKE_API=remote

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'screenshots'
SHOTS.mkdir(parents=True, exist_ok=True)
def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
# A port and scratch folder of its own, so several runs (one per worktree) can go at once.
PORT = int(os.environ.get('SMOKE_PORT') or free_port())
BASE = f'http://127.0.0.1:{PORT}'
SCRATCH = Path(tempfile.mkdtemp(prefix='tfp-smoke-'))
DATA_SOURCE = os.environ.get('SMOKE_DATA_SOURCE', 'mock')
INVITE_ONLY = os.environ.get('SMOKE_AUTH') == 'invite-only'
SIGNED_OUT = os.environ.get('SMOKE_AUTH') == 'signed-out' or INVITE_ONLY  # both start with nobody signed in
STRANGER = 'stranger@forever.localhost'
FRESH = os.environ.get('SMOKE_WORKSPACE') == 'fresh'
INVITED = os.environ.get('SMOKE_WORKSPACE') == 'invited'
# The Partners' names when they aren't the demo couple's (SMOKE_WORKSPACE=names).
NAMES = [n.strip() for n in os.environ.get('SMOKE_PARTNERS', 'Arun,Divya').split(',')] if os.environ.get('SMOKE_WORKSPACE') == 'names' else None
AS_ROLE = os.environ.get('SMOKE_WORKSPACE') if os.environ.get('SMOKE_WORKSPACE') in ('coordinator', 'helper') else None
ROUTES = ['/onboarding', '/', '/events', '/events/wedding', '/events/wedding/programme', '/tasks', '/budget', '/guests', '/logistics', '/checkin',
          '/vendors', '/vendors/v4', '/documents', '/vault', '/challenge', '/challenge/setup', '/grooming', '/goals', '/journal', '/shopping',
          '/inspiration', '/journey', '/honeymoon', '/decisions', '/assistant', '/members', '/settings', '/after']
DESKTOP = {'width': 1440, 'height': 900}
MOBILE = {'width': 390, 'height': 844}
TABLET = {'width': 900, 'height': 1000}
def tiny_png(path):
    def chunk(t, d): c = struct.pack('>I', len(d)) + t + d; return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    raw = b''.join(b'\x00' + b'\xc9\xa1\x5b' * 8 for _ in range(8))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
PNG = str(SCRATCH / 'tfp-test.png'); tiny_png(PNG)
results = {'pass': 0, 'fail': 0}
failures = []

def check(name, fn):
    try:
        fn(); results['pass'] += 1; print('  ok  ', name)
    except Exception as e:  # noqa
        results['fail'] += 1; failures.append((name, (str(e).splitlines() or [repr(e)])[0][:300])); print('  FAIL', name, '->', (str(e).splitlines() or [repr(e)])[0][:300])

def port_open():
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(('127.0.0.1', PORT)) == 0

def start_server():
    # Always build: the data source is fixed at build time.
    subprocess.check_call(['npm', 'run', 'build'], cwd=ROOT, env={**os.environ, 'VITE_DATA_SOURCE': DATA_SOURCE})
    p = subprocess.Popen(['npx', 'vite', 'preview', '--host', '127.0.0.1', '--port', str(PORT), '--strictPort'], cwd=ROOT, stdin=subprocess.PIPE, stdout=open(SCRATCH / 'vite-preview.log', 'w'), stderr=subprocess.STDOUT, preexec_fn=os.setsid)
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
            assert h <= 2 or label == 'desktop', f'horizontal overflow {h}px'
        check(f'{label} {r}', go)
    ctx.close()

def show_list(page):
    """Tasks opens on the board (#64); the list is a click away, and a reload is back on the board."""
    page.get_by_role('tab', name='List', exact=True).click()

def tasks_flow(browser):
    """One task end to end through the screens: add, open, edit, tick, subtask, comment, reload, delete.
    The reload proves where it was saved: localStorage in mock mode, the API in api mode."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    title = f'Smoke task {int(time.time())}'
    def row():
        return page.get_by_test_id('task-row').filter(has_text=title)
    def detail():
        return page.get_by_role('dialog', name='Task detail')
    def open_detail():
        row().first.click(); expect(detail()).to_be_visible()
    def add():
        page.goto(BASE + '/tasks'); settle(page); show_list(page)
        page.get_by_label('New task title').fill(title); page.get_by_label('New task title').press('Enter')
        expect(row()).to_have_count(1)
    check('tasks: add a task', add)
    def edit():
        open_detail()
        detail().get_by_label('Due date').fill('2027-01-25')
        detail().get_by_role('button', name='Mark done').click()
        expect(detail().get_by_role('button', name='Reopen task')).to_be_visible()
        detail().get_by_label('Add a subtask').fill('Call the florist'); detail().get_by_label('Add a subtask').press('Enter')
        expect(detail().get_by_role('checkbox', name='Subtask Call the florist')).to_be_visible()
        detail().get_by_role('checkbox', name='Subtask Call the florist').click()
        expect(detail().get_by_role('checkbox', name='Subtask Call the florist')).to_have_attribute('aria-checked', 'true')
        detail().get_by_label('Write a comment').fill('Booked for Friday'); detail().get_by_label('Write a comment').press('Enter')
        expect(detail()).to_contain_text('Booked for Friday')
        page.screenshot(path=str(SHOTS / f'tasks-detail-{DATA_SOURCE}.png'))
        page.wait_for_timeout(1200)  # let debounced edits go out
        page.keyboard.press('Escape')
    check('tasks: edit, done, subtask, comment', edit)
    def saved():
        page.reload(); settle(page); show_list(page); page.wait_for_timeout(800)
        open_detail()
        expect(detail().get_by_label('Due date')).to_have_value('2027-01-25')
        expect(detail().get_by_role('button', name='Reopen task')).to_be_visible()
        expect(detail().get_by_role('checkbox', name='Subtask Call the florist')).to_have_attribute('aria-checked', 'true')
        expect(detail()).to_contain_text('Booked for Friday')
    check('tasks: edits survive a reload', saved)
    def delete():
        detail().get_by_role('button', name='Delete task').click()
        page.get_by_test_id('confirm-yes').click()
        expect(row()).to_have_count(0)
        page.wait_for_timeout(800); page.reload(); settle(page); show_list(page); page.wait_for_timeout(800)
        expect(row()).to_have_count(0)
    check('tasks: delete', delete)
    assert not errors, errors
    ctx.close()

def board_flow(browser):
    """Both modes (#64). Tasks opens on the board; a card is moved by mouse, keyboard, its Move button and touch, and stays
    moved; a move that can't be saved goes back and says so; a swipe still scrolls. Leaves nothing behind in api mode."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp, on_api, made = int(time.time()), DATA_SOURCE == 'api', []
    name = lambda what: f'Board {what} {stamp}'
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def saved(what): return next(t for t in api('GET', '/tasks') if t['title'] == name(what))
    def goto(p=page): p.goto(BASE + '/tasks'); settle(p); p.wait_for_timeout(500)
    def col(id, p=page): return p.get_by_test_id(f'task-col-{id}')
    def card(what, p=page): return p.locator('[data-task-card]').filter(has_text=name(what))
    def titles(id): return page.get_by_test_id(f'task-col-{id}').locator('.tk-title').all_inner_texts()
    def add(to, what):
        page.get_by_role('button', name=f'Add task to {to}').click(); box = page.get_by_label(f'Task to add to {to}')
        box.fill(name(what)); box.press('Enter'); expect(box).to_have_value(''); box.press('Escape')
        if on_api: made.append(saved(what)['id'])
    def toast(text, p=page): expect(p.locator('.toast')).to_contain_text(text)
    def drag(what, to, drop=True):
        card(what).evaluate("e => e.scrollIntoView({block: 'center'})"); a, b = card(what).bounding_box(), col(to).bounding_box()
        y = a['y'] + 40; page.mouse.move(a['x'] + 60, y); page.mouse.down(); page.mouse.move(a['x'] + 90, y + 5, steps=4)
        page.mouse.move(b['x'] + b['width'] / 2, y, steps=15); page.wait_for_timeout(150)
        if drop: page.mouse.up(); page.wait_for_timeout(100)  # dnd-kit ignores clicks for the moment after a drop
    def opens():
        goto(); expect(page.get_by_role('tab', name='Board')).to_have_attribute('aria-selected', 'true')
        expect(page.get_by_test_id('board')).to_be_visible(); expect(page.get_by_test_id('task-row')).to_have_count(0)
        for t in ('List', 'By event', 'Calendar', 'Board'): page.get_by_role('tab', name=t, exact=True).click()
        expect(page.get_by_test_id('board')).to_be_visible()
    check('board: Tasks opens on it, and the other views stay', opens)
    def adds():
        add('Doing', 'one'); expect(col('doing')).to_contain_text(name('one')); expect(page.get_by_role('button', name='Add task to Doing')).to_be_focused()
        assert titles('doing')[-1] == name('one'), titles('doing')  # undated goes last
        if on_api: assert (saved('one')['status'], saved('one').get('due')) == ('doing', None), saved('one')
        card('one').get_by_role('button', name=name('one'), exact=True).click(); d = page.get_by_role('dialog', name='Task detail'); expect(d.get_by_label('Status')).to_have_value('doing')
        d.get_by_label('Due date').fill('2020-01-01'); page.wait_for_timeout(1200); page.keyboard.press('Escape'); expect(d).to_have_count(0)
        assert titles('doing')[0] == name('one'), titles('doing'); expect(card('one')).to_contain_text('d overdue')
    check('board: adds a task in a column, sorted by due date', adds)
    def mouse():
        drag('one', 'done', drop=False); expect(col('done')).to_have_class(re.compile(r'\bover\b')); page.screenshot(path=str(SHOTS / f'tasks-board-drag-{DATA_SOURCE}.png')); page.mouse.up()
        toast('Moved to Done'); expect(card('one')).to_have_attribute('data-status', 'done'); assert titles('done')[0] == name('one'), titles('done')
        expect(page.get_by_role('dialog')).to_have_count(0)
        page.reload(); settle(page); page.wait_for_timeout(500); expect(card('one')).to_have_attribute('data-status', 'done')
        if on_api: assert saved('one')['completedAt']
        drag('one', 'done'); page.wait_for_timeout(700); expect(card('one')).to_have_attribute('data-status', 'done')
    check('board: a card dragged to Done stays there, first', mouse)
    def keyboard():
        grip = card('one').get_by_role('button', name=f'Drag {name("one")}'); live = page.locator('[id^=DndLiveRegion]')
        grip.focus(); page.keyboard.press('Space'); expect(live).to_contain_text(f'{name("one")}, in Done'); page.wait_for_timeout(100)
        page.keyboard.press('ArrowLeft'); expect(live).to_contain_text('is over Doing'); page.wait_for_timeout(100)
        page.keyboard.press('ArrowLeft'); expect(live).to_contain_text('is over To do'); page.wait_for_timeout(100)
        page.keyboard.press('Escape'); expect(live).to_contain_text('stays in Done'); expect(card('one')).to_have_attribute('data-status', 'done'); page.wait_for_timeout(300)
        grip.focus(); page.keyboard.press('Space'); page.wait_for_timeout(100); page.keyboard.press('ArrowLeft'); expect(live).to_contain_text('is over Doing'); page.wait_for_timeout(100); page.keyboard.press('Space')
        expect(card('one')).to_have_attribute('data-status', 'doing'); toast('Moved to Doing'); page.wait_for_timeout(400)
        assert page.evaluate('document.activeElement.closest("[data-task-card]")?.innerText.includes(%s)' % json.dumps(name('one'))), 'focus was lost'
        move = card('one').get_by_role('button', name=f'Move {name("one")}'); move.focus(); page.keyboard.press('Enter'); expect(move).to_have_attribute('aria-expanded', 'true')
        card('one').get_by_role('button', name='To do', exact=True).press('Enter'); expect(card('one')).to_have_attribute('data-status', 'todo'); expect(move).to_be_focused(); toast('Moved to To do')
    check('board: moves from the keyboard, by the handle and by the Move button', keyboard)
    def back():
        down = lambda r: r.abort() if r.request.method in ('PATCH', 'GET') else r.continue_()
        page.route(re.compile('/api/v1/tasks'), down)
        try:
            drag('one', 'done'); expect(card('one')).to_have_attribute('data-status', 'done')
            expect(card('one')).to_have_attribute('data-status', 'todo'); toast("so it's back in To do"); page.wait_for_timeout(500); toast("so it's back in To do")
        finally: page.unroute(re.compile('/api/v1/tasks'), down)
        assert saved('one')['status'] == 'todo'
        drag('one', 'doing'); toast('Moved to Doing'); assert saved('one')['status'] == 'doing'
    if on_api: check('board: a move that is not saved goes back and says so, even offline', back)
    def told():
        """The failure outlasts the next card's success, the focus stays on the card that went back, and a retry replaces it."""
        add('To do', 'alpha'); add('To do', 'beta'); lost = f"**/api/v1/tasks/{saved('alpha')['id']}"
        page.route(lost, lambda r: r.abort() if r.request.method == 'PATCH' else r.continue_())
        by_keys = lambda what: (card(what).get_by_role('button', name=f'Move {name(what)}').press('Enter'), card(what).get_by_role('button', name='Doing', exact=True).press('Enter'))
        by_keys('alpha'); toast("so it's back in To do. Check your connection"); expect(card('alpha')).to_have_attribute('data-status', 'todo'); expect(card('alpha').locator('[data-move]')).to_be_focused()
        with page.expect_response(lambda r: r.request.method == 'PATCH'): by_keys('beta')
        page.wait_for_timeout(1500); toast(f'Couldn\'t move “{name("alpha")}”'); assert saved('beta')['status'] == 'doing'
        page.unroute(lost); by_keys('alpha'); toast('Moved to Doing'); assert saved('alpha')['status'] == 'doing'
    if on_api: check('board: a failed move is still told after the next one is saved, and keeps the focus', told)
    def leaves():
        drag('one', 'todo'); page.reload(); settle(page); page.wait_for_timeout(600)
        assert saved('one')['status'] == 'todo'; page.reload(); settle(page); expect(card('one')).to_have_attribute('data-status', 'todo'); drag('one', 'doing'); toast('Moved to Doing')
    if on_api: check('board: a card dropped just before a reload is saved', leaves)
    def slow():
        def late(r):
            if r.request.method == 'POST': time.sleep(1.2)
            r.continue_()
        page.route('**/api/v1/tasks', late)
        try:
            page.get_by_role('button', name='Add task to Doing').click(); box = page.get_by_label('Task to add to Doing')
            box.fill(name('first')); box.press('Enter'); box.fill(name('second')); expect(card('first')).to_have_count(1); expect(box).to_have_value(name('second'))
            box.press('Enter'); box.fill(name('third')); box.press('Enter'); expect(card('third')).to_have_count(1); expect(card('second')).to_have_count(1); expect(box).to_have_value('')
            box.fill(name('fourth')); box.press('Enter'); box.press('Escape'); expect(card('fourth')).to_have_count(1); page.wait_for_timeout(200); expect(box).to_have_count(0)
        finally: page.unroute('**/api/v1/tasks', late)
    if on_api: check('board: tasks typed while one saves are kept, and Escape stays closed', slow)
    def outside():
        page.evaluate('scrollTo(0, 0)'); add('To do', 'stay'); was = card('stay').get_attribute('data-status'); drag('stay', 'doing', drop=False); expect(col('doing')).to_have_class(re.compile(r'\bover\b'))
        b = page.get_by_test_id('board').bounding_box(); page.mouse.move(b['x'] + b['width'] / 2, b['y'] - 30, steps=8); page.wait_for_timeout(150); page.mouse.up(); page.wait_for_timeout(700)
        expect(card('stay')).to_have_attribute('data-status', was)
    check('board: a card let go outside it stays put', outside)
    def long():
        """In a column taller than the screen: its name stays in view, and a card moved by keyboard is scrolled to."""
        page.set_viewport_size({'width': 1440, 'height': 420}); page.evaluate('scrollTo(0, 0)')
        try:
            c = card('stay'); c.evaluate("e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200)"); page.wait_for_timeout(200)
            head, bar = col('todo').locator('.tk-head').bounding_box(), page.locator('.topbar').bounding_box(); assert head['y'] >= bar['height'] - 1, (head, bar)
            c.get_by_role('button', name=f'Move {name("stay")}').press('Enter'); c.get_by_role('button', name='Done', exact=True).press('Enter'); expect(c).to_have_attribute('data-status', 'done'); page.wait_for_timeout(200)
            b = c.bounding_box(); assert bar['height'] + head['height'] <= b['y'] and b['y'] + b['height'] <= 420, (b, bar, head); expect(c.locator('[data-move]')).to_be_focused()
        finally: page.set_viewport_size(DESKTOP)
    check('board: a long column keeps its name, and a card moved by keyboard stays in view', long)
    def filtered():
        fn = page.get_by_label('Filter by event'); fn.select_option(index=1); label = fn.locator('option').nth(1).inner_text()
        add('To do', 'two'); expect(card('two')).to_contain_text(label)
        drag('two', 'doing'); toast('Moved to Doing'); expect(card('two')).to_have_attribute('data-status', 'doing'); expect(card('one')).to_have_count(0)
        assert all(label in t for t in page.locator('[data-task-card]').all_inner_texts())
        top = page.get_by_label('New task title'); top.fill(name('top')); top.press('Enter'); expect(top).to_have_value(''); expect(card('top')).to_contain_text(label)
        if on_api: made.append(saved('top')['id'])
        fn.select_option('all'); expect(card('two')).to_have_count(1)
    check('board: keeps to the filters while adding and moving', filtered)
    def recent():
        for i in range(6): add('Done', f'done {i}')
        assert titles('done') == [name(f'done {i}') for i in (5, 4, 3, 2, 1)], titles('done')
        n = int(page.get_by_test_id('task-count-done').inner_text()); page.get_by_role('button', name=f'Show all {n}').click(); assert len(titles('done')) == n
        page.get_by_role('button', name='Show recent only').click(); assert len(titles('done')) == 5
    check('board: Done shows the latest five, then all', recent)
    def shots():
        for theme in ('light', 'dark'):
            page.evaluate("t => document.documentElement.dataset.theme = t", theme); page.wait_for_timeout(300); page.screenshot(path=str(SHOTS / f'tasks-board-{theme}-{DATA_SOURCE}.png'), full_page=True)
        bad = [e for e in errors if 'Failed to load resource' not in e]; assert not bad, bad
    check('board: no errors, light and dark', shots)
    state = ctx.storage_state()
    phone = browser.new_context(viewport=MOBILE, has_touch=True, is_mobile=True, device_scale_factor=2, storage_state=state); m = phone.new_page(); cdp = phone.new_cdp_session(m)
    m.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    def touch(kind, x=0, y=0): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y}]})
    def swipe(x, y, dx, dy):
        touch('touchStart', x, y)
        for i in range(1, 11): touch('touchMove', x + dx * i / 10, y + dy * i / 10); m.wait_for_timeout(16)
        touch('touchEnd'); m.wait_for_timeout(700)
    scrolled = lambda: m.evaluate("[document.querySelector('[data-testid=board]').scrollLeft, scrollY]")
    def swipes():
        goto(m); m.get_by_test_id('board').scroll_into_view_if_needed(); m.evaluate("scrollTo(0, document.querySelector('[data-testid=board]').getBoundingClientRect().top + scrollY - 160)"); m.wait_for_timeout(300)
        before = scrolled(); swipe(150, 500, 0, -250); down = scrolled(); assert down[1] > before[1] + 100, (before, down)
        doing, statuses = m.get_by_role('button', name=re.compile('^Doing')), "Array.from(document.querySelectorAll('[data-task-card]'), e => e.dataset.taskCard + e.dataset.status).sort().join()"
        was = m.evaluate(statuses); swipe(300, 400, -220, 0); assert scrolled()[0] > 150, scrolled(); expect(doing).to_have_attribute('aria-current', 'true')
        assert m.evaluate(statuses) == was; expect(m.get_by_role('dialog')).to_have_count(0)
        h = m.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert h <= 2, f'horizontal overflow {h}px'
        m.get_by_role('button', name=re.compile('^Done')).click(); m.wait_for_timeout(700); expect(m.get_by_role('button', name=re.compile('^Done'))).to_have_attribute('aria-current', 'true')
    check('mobile board: a swipe scrolls the page and the columns, and moves no card', swipes)
    def held():
        goto(m); doing = m.get_by_role('button', name=re.compile('^Doing')); doing.click(); m.wait_for_timeout(700)
        c = card('two', m); c.evaluate("e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)"); m.wait_for_timeout(300); b = c.bounding_box(); x, y = b['x'] + 120, b['y'] + 40
        touch('touchStart', x, y); m.wait_for_timeout(350)
        for i in range(1, 13): touch('touchMove', x + (375 - x) * i / 12, y); m.wait_for_timeout(16)
        expect(col('done', m)).to_have_class(re.compile(r'\bover\b')); m.wait_for_timeout(300); m.screenshot(path=str(SHOTS / f'mobile-tasks-board-drag-{DATA_SOURCE}.png'))
        touch('touchEnd'); expect(c).to_have_attribute('data-status', 'done'); toast('Moved to Done', m)
        if on_api: assert saved('two')['status'] == 'done'
        goto(m); m.screenshot(path=str(SHOTS / f'mobile-tasks-board-{DATA_SOURCE}.png'))
        bad = [e for e in errors if 'Failed to load resource' not in e]; assert not bad, bad
    check('mobile board: a card held, then dragged, moves', held)
    if on_api:
        for id in {*made, *(t['id'] for t in api('GET', '/tasks') if t['title'].startswith('Board ') and t['title'].endswith(str(stamp)))}: api('DELETE', f'/tasks/{id}')
    phone.close(); ctx.close()

def calendar_feed_flow(browser):
    """Api mode only (#22). Subscribe to calendar makes the viewer's private link;
    a calendar app's fetch (no cookies) gets iCalendar; after a reload only the
    link's dates show; revoking it turns the link into a 404."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    app = browser.new_context()  # a calendar app: no session cookie
    made = {}
    def open_dialog():
        page.goto(BASE + '/events'); settle(page)
        page.get_by_role('button', name='Subscribe to calendar').click()
        return page.get_by_role('dialog', name='Subscribe to calendar')
    try:
        def make():
            dialog = open_dialog()
            expect(dialog.get_by_text('Loading…')).to_have_count(0)  # wait for the link to load
            if dialog.get_by_role('button', name='Revoke link').count():  # left over from an earlier run
                dialog.get_by_role('button', name='Revoke link').click()
            dialog.get_by_role('button', name='Make my link').click()
            url = dialog.get_by_label('Calendar link').input_value()
            assert url.endswith('.ics'), url
            made['url'] = url
            r = app.request.get(url)
            assert r.status == 200, r.status
            assert r.headers['content-type'].startswith('text/calendar'), r.headers['content-type']
            assert r.text().startswith('BEGIN:VCALENDAR'), r.text()[:80]
        check('calendar feed: Subscribe makes a link a calendar app can fetch', make)
        def shown_once():
            dialog = open_dialog()
            expect(dialog.get_by_text('You have a link')).to_be_visible()
            expect(dialog.get_by_label('Calendar link')).to_have_count(0)
        check('calendar feed: after a reload the link itself is not shown again', shown_once)
        def revoke():
            dialog = open_dialog()
            dialog.get_by_role('button', name='Revoke link').click()
            expect(dialog.get_by_role('button', name='Make my link')).to_be_visible()
            assert app.request.get(made['url']).status == 404
            assert not errors, errors  # no link is a 204, so nothing is logged
        check('calendar feed: a revoked link is a 404', revoke)
    finally:
        app.close(); ctx.close()

IST = timezone(timedelta(hours=5, minutes=30))

def slack_event(text):
    """Api mode: `text` sent to the bot in a direct message, signed as Slack signs (backend/scripts/local_api.py has the secret)."""
    body = json.dumps({'type': 'event_callback', 'team_id': 'T1', 'event_id': f'Ev{time.time_ns()}',
                       'event': {'type': 'message', 'channel_type': 'im', 'channel': 'D1', 'user': 'U1', 'text': text}}).encode()
    stamp = str(int(time.time()))
    signature = 'v0=' + hmac.new(b'local-signing-secret', f'v0:{stamp}:'.encode() + body, hashlib.sha256).hexdigest()
    request = urllib.request.Request(os.environ['FOREVER_API_URL'] + '/api/v1/slack/events', data=body, headers={
        'Content-Type': 'application/json', 'X-Slack-Request-Timestamp': stamp, 'X-Slack-Signature': signature})
    with urllib.request.urlopen(request) as answered:
        assert answered.status == 200, answered.status

def slack_flow(browser):
    """The Slack check-in on Members & settings (#64), for Partners: what it says a language model reads, a one-time
    code, the hour, unlinking, and the notes when it isn't set up or can't load. In api mode the code goes to the local
    API as Slack would send it, and an answer shows on the challenge page."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    api_mode = DATA_SOURCE == 'api'
    section = page.get_by_test_id('slack-checkin')
    def open_section():
        page.goto(BASE + '/members'); settle(page)
        section.scroll_into_view_if_needed()
        expect(section.get_by_text('Loading…')).to_have_count(0)
    def linking():
        open_section()
        expect(section.get_by_text(re.compile('language model'))).to_be_visible()
        section.get_by_role('button', name='Link Slack').press('Enter')
        # Each step takes the keyboard with it.
        expect(section.get_by_label('Message to send the bot')).to_be_focused()
        message = section.get_by_label('Message to send the bot').input_value()
        assert re.fullmatch(r'link [A-Z2-9]{8}', message), message
        if api_mode:
            section.get_by_role('button', name="I've sent it").press('Enter')
            expect(section.get_by_text('Not linked yet.')).to_be_visible()
            expect(section.get_by_role('button', name="I've sent it")).to_be_focused()
            page.screenshot(path=str(SHOTS / 'slack-code.png'))
            slack_event(message); page.wait_for_timeout(500)  # it's dealt with after the response
        section.get_by_role('button', name="I've sent it").press('Enter')
        expect(section.get_by_text('Your Slack account is linked')).to_be_visible()
        assert section.evaluate("s => document.activeElement.innerText.startsWith('Your Slack account is linked') && s.contains(document.activeElement)")
        expect(section.get_by_label('Message to send the bot')).to_have_count(0)
        expect(section.get_by_label('Hour to ask at')).to_have_value('21')
    check('slack: a one-time code links the account', linking)
    def hour():
        section.get_by_label('Hour to ask at').select_option('1')
        expect(section.get_by_text('it asks about the day before')).to_be_visible()
        section.get_by_label('Hour to ask at').select_option('20')
        expect(section.get_by_text('Only on challenge days')).to_be_visible()
        page.wait_for_timeout(600); open_section()
        expect(section.get_by_label('Hour to ask at')).to_have_value('20')
    check('slack: the hour is kept', hour)
    def fast_hours():
        # Three hours picked while the first is still saving: the last one is kept, and the select keeps the keyboard.
        if api_mode: page.route('**/api/v1/me/slack', lambda r: (page.wait_for_timeout(200), r.continue_())[1])
        select = section.get_by_label('Hour to ask at'); select.focus()
        for h in ('21', '22', '23'): select.select_option(h)
        expect(page.get_by_text('It will ask at 11 PM')).to_be_visible()
        expect(select).to_have_value('23'); expect(select).to_be_focused()
        if api_mode:
            page.unroute('**/api/v1/me/slack')
            assert page.request.get(BASE + '/api/v1/me/slack').json()['link']['askHour'] == 23
    check('slack: hours picked quickly keep the last one', fast_hours)
    def offline_hour():
        page.route('**/api/v1/me/slack', lambda r: r.abort())
        section.get_by_label('Hour to ask at').select_option('5')
        expect(section.get_by_text("Couldn't save the hour. Check your connection and try again.")).to_be_visible()
        expect(section.get_by_label('Hour to ask at')).to_have_value('23')
        page.unroute('**/api/v1/me/slack')
        errors[:] = [e for e in errors if 'ERR_FAILED' not in e]
    if api_mode: check('slack: an hour that could not be saved says so and goes back', offline_hour)
    def answer():
        url = BASE + '/api/v1/me/challenge'
        started = page.request.get(url).json()['startDate']
        # Until 4 AM the bot logs the day before (docs/slack-check-in.md), which has to be a challenge day too.
        now = datetime.now(timezone(timedelta(hours=5, minutes=30))); day = (now - timedelta(hours=4)).date()
        assert page.request.patch(url, data={'startDate': str(day - timedelta(days=2))}).ok
        try:
            before = page.request.get(f'{url}/days/{day}').json()['waterMl']
            slack_event('another 500 ml'); page.wait_for_timeout(500)
            assert page.request.get(f'{url}/days/{day}').json()['waterMl'] == before + 500
            page.goto(BASE + '/challenge'); settle(page)
            if day == now.date(): expect(page.get_by_test_id('water')).to_contain_text(f'{(before + 500) / 1000:.2f} L')
            assert page.request.put(f'{url}/days/{day}', data={'waterMl': before}).ok
        finally:
            page.request.patch(url, data={'startDate': started})
    if api_mode: check('slack: an answer to the bot shows on the challenge page', answer)
    def unlinking():
        open_section()
        section.get_by_role('button', name='Unlink').press('Enter'); page.get_by_test_id('confirm-yes').press('Enter')
        expect(section.get_by_role('button', name='Link Slack')).to_be_focused()
        page.wait_for_timeout(400); open_section()
        expect(section.get_by_role('button', name='Link Slack')).to_be_visible()
    check('slack: unlinking asks first, then stops it', unlinking)
    def stopped():
        open_section()
        section.get_by_role('button', name='Link Slack').click()
        slack_event(section.get_by_label('Message to send the bot').input_value())
        page.wait_for_timeout(400); section.get_by_role('button', name="I've sent it").click()
        expect(section.get_by_text('Your Slack account is linked')).to_be_visible()
        slack_event('stop'); page.wait_for_timeout(400)
        section.get_by_label('Hour to ask at').select_option('7')
        expect(section.get_by_text("Your Slack account isn't linked any more")).to_be_visible()
        expect(section.get_by_role('button', name='Link Slack')).to_be_visible()
        expect(section.get_by_role('alert')).to_have_count(0)
        errors[:] = [e for e in errors if 'status of 404' not in e]
    if api_mode: check('slack: "stop" in Slack shows on a page that was open', stopped)
    def failed_check():
        open_section()
        section.get_by_role('button', name='Link Slack').click()
        page.route('**/api/v1/me/slack', lambda r: r.abort())
        section.get_by_role('button', name="I've sent it").click()
        expect(section.get_by_role('alert')).to_contain_text("Couldn't check just now")
        section.get_by_role('button', name='Get a new code').click()
        expect(section.get_by_role('alert')).to_have_count(0)
        page.unroute('**/api/v1/me/slack')
        errors[:] = [e for e in errors if 'ERR_FAILED' not in e]
    if api_mode: check('slack: a new code clears a check that failed', failed_check)
    def fits():
        page.set_viewport_size(MOBILE); open_section()
        section.get_by_role('button', name='Link Slack').click()
        expect(section.get_by_label('Message to send the bot')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 2
        page.screenshot(path=str(SHOTS / 'mobile-slack-code.png'))
        page.set_viewport_size(DESKTOP)
    check('slack: the code fits at 390 px', fits)
    def states():
        page.route('**/api/v1/me/slack', lambda r: r.fulfill(json={'available': False, 'link': None}))
        open_section()
        expect(section.get_by_test_id('slack-not-set-up')).to_be_visible()
        expect(section.get_by_role('button', name='Link Slack')).to_have_count(0)
        expect(section.get_by_role('link', name='the challenge page')).to_have_attribute('href', '/challenge')
        page.unroute('**/api/v1/me/slack')
        page.route('**/api/v1/me/slack', lambda r: r.abort())
        page.goto(BASE + '/members'); settle(page)
        expect(section.get_by_text("Couldn't load your Slack check-in.")).to_be_visible()
        section.get_by_role('button', name='Try again').press('Enter')
        expect(section.get_by_role('button', name='Try again')).to_be_focused()
        page.unroute('**/api/v1/me/slack')
        section.get_by_role('button', name='Try again').click()
        expect(section.get_by_role('button', name='Link Slack')).to_be_visible()
        errors[:] = [e for e in errors if 'ERR_FAILED' not in e]
    if api_mode: check('slack: says when it is not set up, and offers a retry when it cannot load', states)
    check('slack: no console errors', lambda: (_ for _ in ()).throw(AssertionError(errors)) if errors else None)
    ctx.close()

def calendar_flow(browser):
    """Api mode only. A function and run-sheet item made through the API show on
    the Events page; an appointment is added, survives a reload, and is deleted
    through the screens; the countdown follows the workspace. Leaves nothing behind."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    # Dated from today, in the month the calendar opens on (its grid runs past the month's end).
    today = datetime.now(IST).date(); fn_day = today + timedelta(days=4)
    name, appt, on = f'Smoke function {stamp}', f'Smoke appointment {stamp}', today.isoformat()
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    made = {}
    def seed():
        r = api('POST', '/functions', data={'name': name, 'date': fn_day.isoformat(), 'time': '10:00', 'venue': 'Smoke Hall'})
        assert r.status == 201, r.text(); made['fn'] = r.json()['id']
        r = api('POST', f"/functions/{made['fn']}/run-sheet", data={'time': '10:30', 'segment': 'Smoke segment', 'status': 'confirmed'})
        assert r.status == 201, r.text()
    def day_view():
        page.goto(BASE + '/events'); settle(page); page.wait_for_timeout(800)
        page.locator(f'[data-date="{on}"]').first.click()
    def listed():
        return page.get_by_test_id('day-events').get_by_text(appt)
    try:
        check('calendar: seed a function and run-sheet through the API', seed)
        def functions():
            page.goto(BASE + '/events'); settle(page)
            page.locator(f'[data-date="{fn_day}"]').first.click()
            expect(page.get_by_test_id('day-events').get_by_text(name)).to_be_visible()  # on the calendar too
            page.get_by_test_id('timeline').get_by_text(name).click()
            expect(page.get_by_test_id('runsheet')).to_contain_text('Smoke segment')
        check('events: the function and its run-sheet come from the API', functions)
        def countdown():
            ws = api('GET', '/workspace').json()
            page.goto(BASE + '/'); settle(page); page.wait_for_timeout(800)
            cd = page.get_by_test_id('countdown')
            at = ws.get('weddingDateTime')
            if not at:
                expect(cd).to_contain_text('Set your wedding date'); return
            left = datetime.fromisoformat(at) - datetime.now(timezone.utc)
            if left.total_seconds() <= 0:
                expect(cd).to_contain_text('Married'); return
            shown = int(cd.locator('[data-unit=days]').inner_text())
            assert abs(shown - left.days) <= 1, (shown, left.days, at)
        check('dashboard: the countdown follows the workspace', countdown)
        made['wedding'] = api('GET', '/workspace').json().get('weddingFunctionId')
        def mark_the_wedding():
            page.goto(BASE + f"/events/{made['fn']}"); settle(page)
            page.get_by_role('button', name='Mark as The wedding').click()
            expect(page.get_by_test_id('the-wedding')).to_be_visible()
            page.wait_for_timeout(800)
            assert api('GET', '/workspace').json()['weddingFunctionId'] == made['fn']
            page.goto(BASE + '/'); settle(page)
            expect(page.get_by_test_id('wedding-line')).to_contain_text('Smoke Hall')
            expect(page.get_by_test_id('wedding-line')).to_contain_text(f'{fn_day.day} {fn_day:%B}')
            page.goto(BASE + '/events'); settle(page)
            expect(page.get_by_test_id('timeline').get_by_test_id('the-wedding')).to_have_count(1)
        check('events: a partner marks The wedding; the dashboard shows its date and venue', mark_the_wedding)
        def undated_wedding():
            r = api('PATCH', f"/functions/{made['fn']}", data={'date': None, 'time': None})
            assert r.status == 200, r.text()
            page.goto(BASE + '/'); settle(page); page.wait_for_timeout(800)
            expect(page.get_by_test_id('countdown')).to_contain_text('Set your wedding date')
            page.goto(BASE + '/events'); settle(page)
            expect(page.get_by_test_id('timeline').locator('.tl-item', has_text=name)).to_contain_text('Date not fixed yet')
        check('dashboard: an undated wedding shows "Set your wedding date"', undated_wedding)
        def appointment():
            day_view()
            page.get_by_role('button', name='Add event').first.click()
            editor = page.get_by_test_id('event-editor')
            editor.get_by_label('Event title').fill(appt); editor.get_by_label('Event time').fill('16:00')
            editor.get_by_role('button', name='Save').click()
            expect(listed()).to_be_visible()
            page.wait_for_timeout(1000); day_view()
            expect(listed()).to_be_visible()
            listed().click()
            page.get_by_test_id('event-editor').get_by_role('button', name='Delete').click()
            expect(listed()).to_have_count(0)
            page.wait_for_timeout(1000); day_view()
            expect(listed()).to_have_count(0)
        check('calendar: add, reload, delete an appointment', appointment)
    finally:
        if 'fn' in made: api('DELETE', f"/functions/{made['fn']}")
        if made.get('wedding'): api('PATCH', '/workspace', data={'weddingFunctionId': made['wedding']})
    assert not errors, errors
    ctx.close()

def today_flow(browser):
    """Api mode only (#41). Pages and form defaults count from the real date in India, not the mock's fixed
    8 December: checked with the browser's clock three weeks on, at an hour when India is already a day ahead of UTC."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    now = (datetime.now(timezone.utc) + timedelta(days=21)).replace(hour=20, minute=0, second=0, microsecond=0)
    today = now.astimezone(IST).date()
    day = lambda n: (today + timedelta(days=n)).isoformat()
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def make(path, **data):
        r = api('POST', path, data=data); assert r.status == 201, r.text()
        made.append(f"{path}/{r.json()['id']}")
    def goto(path):
        page.goto(BASE + path); settle(page); page.wait_for_timeout(500)
    made, starters = [], set()
    task, fn, habit = f'Smoke overdue {stamp}', f'Smoke function {stamp}', f'Smoke habit {stamp}'
    try:
        make('/tasks', title=task, due=day(-6)); make('/functions', name=fn, date=day(3)); make('/me/habits', title=habit, cadence='daily', startDate=day(-30))
        page.clock.set_fixed_time(now)
        def counts():
            goto('/tasks'); show_list(page); expect(page.get_by_test_id('task-row').filter(has_text=task)).to_contain_text('6d overdue')
            goto('/events'); expect(page.get_by_test_id('timeline').locator('.tl-item', has_text=fn)).to_contain_text(re.compile('in 3 days', re.I))
            nxt = min((f for f in api('GET', '/functions').json() if f['status'] == 'upcoming' and f['date']), key=lambda f: f['date'])
            left = (datetime.fromisoformat(nxt['date']).date() - today).days
            goto('/')
            if left > 1: expect(page.locator('.hero')).to_contain_text(f'in {left} days')
            ws = api('GET', '/workspace').json()
            if ws['weddingFunctionId'] == nxt['id'] and left > 1:
                assert 0 <= left - int(page.locator('[data-unit=days]').inner_text()) <= 1
        check('today: overdue tasks and days to functions count from the real date', counts)
        def calendars():
            goto('/events')
            cell = page.locator(f'[data-date="{today}"]')
            expect(cell).to_have_class(re.compile(r'\btoday\b')); expect(cell).to_have_class(re.compile(r'\bsel\b'))
            for _ in range(4): page.get_by_role('button', name='Next month').click()
        check('today: the calendar opens on it and goes months ahead', calendars)
        def habits():
            goto('/goals')
            strip = page.get_by_role('group', name=f'{habit} history').get_by_role('button')
            expect(strip.last).to_have_attribute('aria-label', f'{habit} {today:%a} {today.day}')
            page.get_by_test_id('add-habit').click(); expect(page.get_by_label('Start date')).to_have_value(day(0)); page.get_by_role('button', name='Cancel').click()
            page.get_by_test_id('add-goal').click(); expect(page.get_by_label('Goal start date')).to_have_value(day(0))
            assert page.get_by_label('Goal target date').input_value() > day(0)
        check('today: habits end on it, and new habits and goals start on it', habits)
        def defaults():
            goto('/grooming'); page.get_by_test_id('add-appointment').click(); expect(page.get_by_label('Appointment date')).to_have_value(day(0))
            goto('/'); page.get_by_role('button', name='Task', exact=True).click()
            expect(page.get_by_role('dialog').locator('input[type=date]')).to_have_value(day(7))
        check('today: new appointments and quick-added tasks are dated from it', defaults)
        def starter():
            before = {t['id'] for t in api('GET', '/tasks').json()}
            wedding = api('GET', '/workspace').json().get('weddingDateTime')
            goto('/tasks'); page.get_by_role('button', name='Add to plan').last.click(); page.wait_for_timeout(1500)
            new = [t for t in api('GET', '/tasks').json() if t['id'] not in before]; starters.update(t['id'] for t in new)
            assert new and all(t['bucket'] == 'Wedding week' for t in new), new
            if wedding and wedding[:10] > day(0):
                assert all(day(0) < t['due'] <= wedding[:10] for t in new), (new, wedding)
            else: assert all(not t.get('due') for t in new), new
        check('today: starter tasks are due before the wedding, never in the past', starter)
    finally:
        for path in made + [f'/tasks/{i}' for i in starters]: api('DELETE', path)
    # The habit's tick, on the real clock: it lands on today, as the server counts days.
    ctx.close(); ctx, page = new_page(browser, DESKTOP, errors); made = []
    try:
        real = datetime.now(IST).date(); make('/me/habits', title=habit, cadence='daily', startDate=(real - timedelta(days=30)).isoformat())
        def tick():
            goto('/goals'); page.get_by_role('group', name=f'{habit} history').get_by_role('button').last.click(); page.wait_for_timeout(800)
            h = next(x for x in api('GET', '/me/habits').json() if x['title'] == habit)
            assert [x['date'] for x in h['history'] if x['done']] == [real.isoformat()] and h['streak'] == 1, h
        check('today: ticking a habit saves today and starts its streak', tick)
    finally:
        for path in made: api('DELETE', path)
    assert not errors, errors
    ctx.close()

def targets_flow(browser):
    """Api mode only (#35). The combined Target, a line made Joel's own and his
    personal Target are set on the budget page, saved, and totalled by the
    server; the dashboard shows planned against the combined Target."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    line = f'Smoke attire {int(time.time())}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    joel = api('GET', '/me').json()['member']['id']
    before = api('GET', '/budget').json()['targets']
    made = api('POST', '/budget/categories', data={'name': line, 'budget': 40000}).json()
    def targets():
        return api('GET', '/budget').json()['targets']
    def mine(t):
        return next(p for p in t['partners'] if p['memberId'] == joel)
    def set_target(label, value):
        page.get_by_role('button', name=re.compile(f'^{label}:')).click()
        page.get_by_label(label, exact=True).fill(value); page.keyboard.press('Enter')
    try:
        def combined():
            page.goto(BASE + '/budget?view=sheet'); settle(page); page.wait_for_timeout(1000)
            set_target('Combined Target', '2500000')
            page.wait_for_timeout(2500)
            t = targets()
            assert t['combined']['target'] == 2500000, t
            expect(page.get_by_test_id('target-combined')).to_contain_text('25,00,000')
        check('targets: the combined Target is set on the budget page and saved', combined)
        def owned():
            planned_before = mine(targets())['planned']
            page.get_by_label(f'Whose budget is {line}').select_option('joel')
            page.wait_for_timeout(2500)
            got = [c for c in api('GET', '/budget').json()['categories'] if c['id'] == made['id']][0]
            assert got['ownerId'] == joel, got
            assert mine(targets())['planned'] == planned_before + 40000, targets()
            expect(page.get_by_test_id('budget-sheet').locator('[data-testid="owner-tag"]').first).to_be_visible()
            set_target('My personal Target', '150000')
            page.wait_for_timeout(2500)
            assert mine(targets())['target'] == 150000, targets()
            page.reload(); settle(page); page.wait_for_timeout(1000)
            expect(page.get_by_test_id('target-joel')).to_contain_text('1,50,000')
            expect(page.get_by_test_id('target-joel')).to_contain_text(line)
        check('targets: a line made Joel\'s own and his personal Target, totalled by the server', owned)
        def dashboard():
            page.goto(BASE + '/'); settle(page); page.wait_for_timeout(1000)
            expect(page.get_by_test_id('dashboard-target')).to_contain_text('of ₹25,00,000 target')
        check('targets: the dashboard shows planned against the combined Target', dashboard)
    finally:
        api('DELETE', f"/budget/categories/{made['id']}")
        api('PATCH', '/budget/targets', data={'combined': before['combined']['target'], 'personal': mine(before)['target']})
    assert not errors, errors
    ctx.close()

def budget_flow(browser):
    """Api mode only. A line, item, payment and custom column made through the
    grid are saved, totalled by the server, survive a reload, and are removed."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    line, item, col, src = f'Smoke line {stamp}', f'Smoke item {stamp}', f'Smoke col {stamp}', f'Smoke source {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def sheet():
        return page.get_by_test_id('budget-sheet')
    def open_budget():
        page.goto(BASE + '/budget?view=sheet'); settle(page); page.wait_for_timeout(1000)
    def edit(cell, text):
        cell.click(); page.keyboard.press('Enter'); page.keyboard.type(text); page.keyboard.press('Enter')
    def cell_of(row_text, key):
        rid = sheet().locator('td[data-cell$=":item"]', has_text=row_text).first.get_attribute('data-cell').split(':')[0]
        return sheet().locator(f'td[data-cell="{rid}:{key}"]')
    def server_line():
        found = [c for c in api('GET', '/budget').json()['categories'] if c['name'] == line]
        return found[0] if found else None
    def settled():
        page.wait_for_timeout(2500)
    try:
        def build():
            open_budget()
            page.get_by_role('button', name='Add category').click()
            edit(sheet().locator('td[data-cell^="cat-"][data-cell$=":item"]', has_text='New category').last, line)
            edit(cell_of(line, 'amount'), '84000')
            page.get_by_role('button', name=f'Add item to {line}').first.click()
            expect(sheet().locator('td[data-cell^="item-"][data-cell$=":item"]:focus')).to_have_count(1)  # the grid focuses the new row a frame later
            page.keyboard.press('Enter'); page.keyboard.type(item); page.keyboard.press('Enter')
            edit(cell_of(item, 'amount'), '47000')
            edit(cell_of(item, 'spent'), '2000')
            settled()
            saved = server_line()
            assert saved and saved['totals'] == {'budget': 84000, 'committed': 47000, 'spent': 2000, 'left': 82000}, saved
            expect(sheet().locator(f'td[data-cell="sub-{cell_of(line, "item").get_attribute("data-cell").split(":")[0][4:]}:amount"]')).to_contain_text('47,000')
        check('budget: a line, item and payment through the grid, totalled by the server', build)
        def custom_column():
            page.get_by_role('button', name='Columns').click()
            page.get_by_label('New column name').fill(col)
            page.get_by_role('button', name='Add', exact=True).click()
            page.keyboard.press('Escape')
            expect(sheet().locator('th', has_text=col)).to_be_visible()
            names = [t.strip() for t in sheet().locator('tr.names th').all_inner_texts()]
            row = cell_of(item, 'item').get_attribute('data-cell').split(':')[0]
            custom_cell = sheet().locator(f'tr[data-row="{row}"] td[data-cell]').nth(names.index(col) - 1)
            edit(custom_cell, 'Paid by Joel')
            page.get_by_role('button', name='Columns').click()
            page.get_by_label(f'Rename column {col}').click()
            page.get_by_label(f'New name for column {col}').fill(col + ' x')
            page.get_by_role('button', name='Save').click(); page.keyboard.press('Escape')
            settled()
            assert [c for c in api('GET', '/budget').json()['columns'] if c['label'] == col + ' x'], 'rename not saved'
        check('budget: add, fill and rename a custom column', custom_column)
        def sources():
            page.get_by_label('New source name').fill(src)
            page.get_by_role('button', name='Add source').click()
            row = page.get_by_test_id('source-row').filter(has_text=src)
            expect(row).to_be_visible()
            cell_of(item, 'source').click(); page.keyboard.press('Enter')
            page.get_by_label('Edit Source').select_option(label=src)
            expect(cell_of(item, 'source')).to_have_text(src)
            page.get_by_label(f'Pledged by {src}').fill('10000'); page.keyboard.press('Enter')
            settled()
            saved = [x for x in api('GET', '/budget/sources').json() if x['name'] == src]
            assert saved and saved[0]['totals'] == {'pledged': 10000, 'paid': 2000}, saved
            expect(row).to_contain_text('2,000 paid of ₹10,000 pledged')
            page.get_by_label(f'Remove source {src}').click()
            expect(page.get_by_role('status')).to_contain_text('still used by 1 payment and 1 contribution')
            expect(row).to_be_visible()
            page.get_by_label(f'Move {src} up').click(); settled()
            names = [x['name'] for x in api('GET', '/budget/sources').json()]
            assert names.index(src) == len(names) - 2, names
        check('budget: add a source, pay and pledge from it, totals per source, removal refused while in use', sources)
        def survives():
            open_budget()
            expect(cell_of(line, 'amount')).to_contain_text('84,000')
            expect(cell_of(item, 'spent')).to_contain_text('2,000')
            expect(sheet().locator('th', has_text=col + ' x')).to_be_visible()
            expect(sheet()).to_contain_text('Paid by Joel')
            expect(cell_of(item, 'source')).to_have_text(src)
            payment = server_line()['items'][0]['payments'][0]
            assert list(payment['custom'].values()) == ['Paid by Joel'], payment
        check('budget: it all survives a reload', survives)
        def remove():
            page.get_by_role('button', name='Columns').click()
            page.get_by_label(f'Remove column {col} x').click(); page.keyboard.press('Escape')
            page.get_by_role('button', name=f'Delete category {line}').click()
            page.get_by_test_id('confirm-yes').click()
            settled(); open_budget()
            expect(sheet().locator('th', has_text=col)).to_have_count(0)
            expect(sheet()).not_to_contain_text(line)
            assert server_line() is None
        check('budget: remove the column and the line', remove)
    finally:
        left = server_line()
        if left: api('DELETE', f"/budget/categories/{left['id']}")
        for c in api('GET', '/budget').json()['columns']:
            if c['label'].startswith(col): api('DELETE', f"/budget/columns/{c['id']}")
        for x in api('GET', '/budget/sources').json():
            if x['name'].startswith(src):
                for k in api('GET', '/budget/contributions').json():
                    if k['sourceId'] == x['id']: api('DELETE', f"/budget/contributions/{k['id']}")
                api('DELETE', f"/budget/sources/{x['id']}")
    assert not errors, errors
    ctx.close()

def budget_dashboard_flow(browser):
    """Both modes (#64). The budget opens as a dashboard whose figures are the
    sheet's (in api mode, the server's totals), in parts that add up to
    Combined; a line, a Source or a part filters the rest; either Partner says
    who is the bride and who the groom, which names the parts; at desktop and phone width."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    on_api = DATA_SOURCE == 'api'; stamp = int(time.time()); made = []; src = None; people = []
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def rupees(el):
        found = re.findall(r'₹([\d,]+)', el.inner_text()); return [int(x.replace(',', '')) for x in found]
    def head(): return tuple(rupees(page.get_by_test_id(f'head-{k}'))[0] for k in ('planned', 'committed', 'paid'))
    def open_it():
        page.goto(BASE + '/budget'); settle(page); expect(page.get_by_test_id('budget-headline')).to_be_visible(); page.wait_for_timeout(900)
    def line(name): return page.get_by_test_id('budget-line').filter(has_text=name)
    def filters(): return page.get_by_test_id('budget-filters')
    def sides(joel, tara):
        page.get_by_test_id('wedding-sides').click()
        for who, side in (('Joel', joel), ('Tara', tara)):
            choice = page.get_by_role('group', name=f'{who} is the').get_by_role('button', name=side, exact=True); choice.click(); page.wait_for_timeout(500); expect(choice).to_be_focused()  # also once saved
        page.keyboard.press('Escape'); expect(page.get_by_role('dialog', name='Bride and groom')).to_have_count(0)
    switch = page.get_by_role('tablist', name='Whose part')
    if on_api:
        people = [m for m in api('GET', '/members') if m['role'] == 'partner']; ids = {m['short']: m['id'] for m in people}
        src = api('POST', '/budget/sources', data={'name': f'Dash source {stamp}'})['id']
        for amount in (90000, 25000): api('POST', '/budget/contributions', data={'sourceId': src, 'amount': amount})  # a Source may pledge more than once
        other = next(x['id'] for x in api('GET', '/budget/sources') if x['id'] != src)
        # name, owner, planned, item, paid: one of Joel's within its plan, one of Tara's over it, one shared and unpaid.
        for name, owner, planned, amount, paid in (('Suit', 'Joel', 40000, 30000, 12000), ('Saree', 'Tara', 60000, 75000, 20000), ('Food', None, 400000, 0, 0)):
            c = api('POST', '/budget/categories', data={'name': f'{name} {stamp}', 'budget': planned, 'ownerId': owner and ids[owner]}); made.append(c['id'])
            if amount:
                i = api('POST', f"/budget/categories/{c['id']}/items", data={'name': f'{name} item', 'amount': amount})
                api('POST', f"/budget/items/{i['id']}/payments", data={'spent': paid, 'sourceId': src if name == 'Suit' else None})
                if name == 'Suit': api('POST', f"/budget/items/{i['id']}/payments", data={'spent': 3000, 'sourceId': other})  # one line, two Sources
        T, H, S, payer = f'Suit {stamp}', f'Saree {stamp}', f'Food {stamp}', f'Dash source {stamp}'
    else:
        T, H, S, payer = 'Outfits and grooming', 'Bridal looks', 'Catering', 'Joint account'  # the same three cases, in the demo's own lines
    OVER = '₹15,000' if on_api else '₹11,000'
    try:
        def figures():
            open_it()
            if on_api:
                t = api('GET', '/budget')['totals']; assert head() == (t['budget'], t['committed'], t['spent']), (head(), t)
                assert rupees(page.get_by_test_id('head-left')) == [abs(t['left'])]
            else: assert head() == (1337000, 742000, 277150), head()
            rows = [rupees(page.get_by_test_id(f'part-{p}')) for p in ('joel', 'tara', 'shared')]
            assert tuple(sum(x) for x in zip(*rows)) == head() == tuple(rupees(page.get_by_test_id('part-total'))), (rows, head())
            paid = sum(rupees(r.locator('.fig'))[0] for r in page.get_by_test_id('budget-payer').all()); assert paid == head()[2], paid
            if on_api:
                t = next(x['totals'] for x in api('GET', '/budget/sources') if x['id'] == src); assert t == {'pledged': 115000, 'paid': 12000}, t
                expect(page.get_by_test_id('budget-payer').filter(has_text=payer)).to_contain_text('₹12,000of ₹1,15,000')
            page.screenshot(path=str(SHOTS / f'budget-dashboard-{DATA_SOURCE}.png'), full_page=True)
        check('budget dashboard: headline figures are the sheet\'s, and the parts and who pays add up to them (#64)', figures)
        def over():
            expect(line(H)).to_contain_text(f'{OVER} over'); expect(page.get_by_test_id('panel-over')).to_contain_text(H); expect(page.get_by_test_id('panel-over')).not_to_contain_text(S)
        check('budget dashboard: a line past its plan is marked and listed (#64)', over)
        def cross():
            expect(filters()).to_have_count(0)
            line(T).scroll_into_view_if_needed(); was = line(T).bounding_box()['y']; line(T).click(); expect(line(T)).to_have_attribute('aria-pressed', 'true'); expect(filters()).to_contain_text(T)
            page.wait_for_timeout(300); assert abs(line(T).bounding_box()['y'] - was) < 2, 'the picked line moved'
            expect(filters()).to_be_in_viewport(ratio=1)
            assert head() == ((40000, 30000, 15000) if on_api else (90000, 70000, 36150)), head()
            assert rupees(page.get_by_test_id('part-shared')) == [0, 0, 0]
            page.get_by_role('button', name=f'Remove filter: {T}').click(); expect(filters()).to_have_count(0)
            page.get_by_test_id('budget-payer').filter(has_text=payer).click(); expect(filters()).to_contain_text(f'Paid by {payer}')
            expect(line(T)).to_have_count(1); expect(line(S)).to_have_count(0)
            expect(page.get_by_test_id('budget-headline')).to_contain_text(f"{'₹12,000' if on_api else '₹64,150'} from {payer}")
            expect(page.get_by_test_id('panel-lines')).to_contain_text(f'Lines {payer} has paid into')
            page.get_by_test_id('part-joel').click(); expect(filters().get_by_role('button', name=re.compile('^Remove filter'))).to_have_count(2)
            filters().get_by_role('button', name='Clear').click(); expect(filters()).to_have_count(0); expect(line(S)).to_have_count(1)
            page.get_by_test_id('part-shared').click(); expect(switch.locator('[aria-selected=true]')).to_have_count(0); expect(line(T)).to_have_count(0); expect(line(S)).to_have_count(1)
            expect(page.get_by_test_id('panel-upcoming')).not_to_contain_text('Invalid')
            filters().get_by_role('button', name='Clear').click()
        check('budget dashboard: a line, a Source and a part filter the rest, with chips and Clear (#64)', cross)
        def focused(): return page.evaluate("(document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim()")
        def kept():
            page.get_by_test_id('budget-payer').filter(has_text=payer).click(); switch.get_by_role('tab').nth(1).click(); line(T).click()
            expect(filters().get_by_role('button', name=re.compile('^Remove filter'))).to_have_count(3)
            expect(line(T).get_by_test_id('line-figures')).to_contain_text('Paid ₹15,000' if on_api else 'Paid ₹36,150')
            page.get_by_role('tab', name='Sheet', exact=True).click(); expect(page.get_by_test_id('budget-sheet')).to_be_visible()
            page.get_by_role('tab', name='Dashboard', exact=True).click(); expect(filters().get_by_role('button', name=re.compile('^Remove filter'))).to_have_count(3)
            # On the keyboard, taking them off one by one never loses the place.
            filters().get_by_role('button', name=re.compile('^Remove filter')).first.focus()
            page.keyboard.press('Enter'); expect(filters().get_by_role('button', name=re.compile('^Remove filter'))).to_have_count(2); assert focused() == f'Remove filter: {T}', focused()
            page.keyboard.press('Enter'); expect(filters().get_by_role('button', name=re.compile('^Remove filter'))).to_have_count(1); assert focused() == f'Remove filter: Paid by {payer}', focused()
            page.keyboard.press('Enter'); expect(filters()).to_have_count(0); assert focused() == 'Combined', focused()
            line(T).click(); filters().get_by_role('button', name='Clear').focus(); page.keyboard.press('Enter'); expect(filters()).to_have_count(0); assert focused() == 'Combined', focused()
            page.get_by_test_id('wedding-sides').focus(); page.keyboard.press('Enter'); page.keyboard.press('Tab'); page.keyboard.press('Escape')
            expect(page.get_by_role('dialog', name='Bride and groom')).to_have_count(0); assert focused() == 'Bride and groom', focused()
            target = page.get_by_role('button', name=re.compile('^Combined Target:')); target.focus(); page.keyboard.press('Enter'); expect(page.get_by_role('textbox', name='Combined Target')).to_be_focused()
            page.keyboard.press('Escape'); expect(target).to_be_focused()
        check('budget dashboard: filters last through the sheet, and the keyboard keeps its place (#64)', kept)
        def overspent():
            # Paid past the plan while committed isn't: the note is under Paid. And two lines over: each stays to be picked.
            c = api('POST', '/budget/categories', data={'name': f'Cake {stamp}', 'budget': 10000}); made.append(c['id'])
            i = api('POST', f"/budget/categories/{c['id']}/items", data={'name': 'Cake item', 'amount': 5000}); api('POST', f"/budget/items/{i['id']}/payments", data={'spent': 20000})
            open_it(); panel = page.get_by_test_id('panel-over'); cake = panel.get_by_role('button', name=re.compile(f'^Cake {stamp}')); cake.click(); expect(cake).to_have_attribute('aria-pressed', 'true')
            def tile(k): return page.get_by_test_id('budget-headline').locator('dl > div').filter(has=page.get_by_test_id(f'head-{k}'))
            expect(tile('paid')).to_contain_text('₹10,000 more than planned'); expect(tile('committed')).to_contain_text("50% of what's planned"); expect(tile('committed')).not_to_contain_text('more than planned')
            panel.get_by_role('button', name=re.compile(f'^{H}')).click(); expect(cake).to_have_attribute('aria-pressed', 'false')
            line(S).click(); expect(cake).to_be_visible(); expect(panel).not_to_contain_text('past what\'s planned')
            filters().get_by_role('button', name='Clear').click()
        if on_api: check('budget dashboard: money paid past the plan is said under Paid, and every line over stays listed (#64)', overspent)
        def named():
            sides('Groom', 'Bride'); expect(switch.get_by_role('tab')).to_have_text(['Combined', "Groom's part", "Bride's part"])
            page.reload(); settle(page); page.wait_for_timeout(600); expect(switch.get_by_role('tab')).to_have_text(['Combined', "Groom's part", "Bride's part"])
            if on_api: assert {m['short']: m['weddingSide'] for m in api('GET', '/members') if m['role'] == 'partner'} == {'Joel': 'groom', 'Tara': 'bride'}
            switch.get_by_role('tab', name="Bride's part").click(); expect(line(H)).to_have_count(1); expect(line(T)).to_have_count(0)
            assert head() == tuple(rupees(page.get_by_test_id('part-tara'))), head()
            page.screenshot(path=str(SHOTS / f'budget-dashboard-part-{DATA_SOURCE}.png'), full_page=True)
            if on_api:  # said by the other Partner, seen on coming back to the page
                api('PATCH', f"/members/{ids['Joel']}", data={'weddingSide': None}); side = page.get_by_role('navigation', name='Our space')
                side.get_by_role('link', name='Vendors', exact=True).click(); expect(page.get_by_test_id('budget-headline')).to_have_count(0); page.wait_for_timeout(1600)
                side.get_by_role('link', name='Budget', exact=True).click(); expect(switch.get_by_role('tab')).to_have_text(['Combined', "Joel's part", "Bride's part"])
            sides('Bride', 'Bride'); expect(switch.get_by_role('tab')).to_have_text(['Combined', "Joel's part", "Tara's part"])
            sides('Not said', 'Not said'); expect(switch.get_by_role('tab')).to_have_text(['Combined', "Joel's part", "Tara's part"])
            switch.get_by_role('tab', name='Combined').click()
        check('budget dashboard: the bride and groom name the parts, and names do without them (#64)', named)
        def exact():
            line(H).hover(); expect(page.get_by_test_id('budget-tip')).to_contain_text(OVER); page.mouse.move(5, 5); expect(page.get_by_test_id('budget-tip')).to_have_count(0)
            page.get_by_role('button', name='Show as table').focus(); page.keyboard.press('Tab')
            expect(page.get_by_test_id('budget-tip')).to_be_visible(); page.keyboard.press('Escape'); expect(page.get_by_test_id('budget-tip')).to_have_count(0)
            page.get_by_role('button', name='Show as table').click()
            row = page.get_by_role('region', name='Budget lines as a table').get_by_role('row').filter(has_text=H); expect(row).to_contain_text('₹1,36,000' if not on_api else '₹75,000')
            page.evaluate('scrollTo(0, 0)'); switch.get_by_role('tab').nth(1).click(); page.wait_for_timeout(300); assert page.evaluate('scrollY') == 0, 'the part switch moved the page'
            switch.get_by_role('tab', name='Combined').click(); page.get_by_role('button', name='Show as chart').click()
        check('budget dashboard: exact figures on hover, on keyboard focus and as a table (#64)', exact)
        def views():
            page.get_by_role('tab', name='Sheet', exact=True).click(); expect(page.get_by_test_id('budget-sheet')).to_be_visible(); expect(page.get_by_test_id('budget-headline')).to_have_count(0)
            page.go_back(); expect(page.get_by_test_id('budget-headline')).to_be_visible()
            page.get_by_role('link', name='Edit sources').click(); expect(page.get_by_label('New source name')).to_be_in_viewport()
            # With a line picked too: the pick stays in the address, and mustn't pull the sheet to that line.
            open_it(); line(T).click(); page.get_by_role('link', name='Edit sources').click(); page.wait_for_timeout(500); expect(page.get_by_label('New source name')).to_be_in_viewport()
        check('budget dashboard: the sheet, Targets and Sources are a click away (#64)', views)
        def phone():
            for width in (390, 360):
                page.set_viewport_size({'width': width, 'height': 844}); open_it(); fits_screen(page, f'/budget at {width}')
                assert page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 1, 'the page scrolls sideways'
            page.screenshot(path=str(SHOTS / 'mobile-budget-dashboard.png'), full_page=True)
            line(T).click(); expect(filters()).to_be_in_viewport(ratio=1); expect(line(T).get_by_test_id('line-figures')).to_be_in_viewport(); page.set_viewport_size(DESKTOP)
        check('budget dashboard: fits a phone, where a tapped line shows its filter and figures (#64)', phone)
        def room():
            # Figures of a crore and more keep to their columns at every width (in api mode the lines are made that large).
            if on_api: api('PATCH', f'/budget/categories/{made[2]}', data={'budget': 14440000})
            for width in (320, 390, 768, 1024, 1100, 1181, 1280, 1440):
                page.set_viewport_size({'width': width, 'height': 900}); open_it()
                bad = page.evaluate('''() => { const out = [], text = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
                    for (const dd of document.querySelectorAll('.bd-head dd:not(.note)')) if (text(dd).right > dd.getBoundingClientRect().right + 1) out.push('headline ' + dd.textContent);
                    for (const row of document.querySelectorAll('.bd-parts > *')) { const at = [...row.children].filter(c => c.textContent).map(text);
                        at.forEach((a, i) => { for (const b of at.slice(i + 1)) if (a.right > b.left && b.right > a.left && a.bottom > b.top + 1 && b.bottom > a.top + 1) out.push('part ' + row.textContent); }); }
                    for (const f of document.querySelectorAll('.bd-line .fig')) if (f.scrollWidth > f.clientWidth + 1) out.push('line ' + f.textContent);
                    return out; }''')
                assert not bad, (width, bad)
            page.set_viewport_size(DESKTOP)
        check('budget dashboard: no figure runs into another, from a phone to a desktop (#64)', room)
        def empty():
            def none(r):
                res = r.fetch(); body = res.json(); r.fulfill(response=res, json={**body, 'categories': [], 'totals': {**body['totals'], 'budget': 0, 'committed': 0, 'spent': 0, 'left': 0}})
            page.route('**/api/v1/budget', none)
            try:
                open_it(); expect(page.get_by_text('No budget lines yet')).to_be_visible(); assert head() == (0, 0, 0); expect(page.get_by_test_id('panel-lines')).to_have_count(0)
                expect(page.get_by_role('link', name='Open the sheet to add one')).to_be_visible()
                page.screenshot(path=str(SHOTS / 'budget-dashboard-empty.png'), full_page=True)
            finally: page.unroute('**/api/v1/budget')
        if on_api: check('budget dashboard: a sheet with no lines says how to start (#64)', empty)
    finally:
        for c in made: api('DELETE', f'/budget/categories/{c}')
        if src:
            for k in api('GET', '/budget/contributions'):
                if k['sourceId'] == src: api('DELETE', f"/budget/contributions/{k['id']}")
            api('DELETE', f'/budget/sources/{src}')
        for m in people: api('PATCH', f"/members/{m['id']}", data={'weddingSide': m['weddingSide']})
    assert not errors, errors
    ctx.close()

def quick_add_flow(browser):
    """Both modes (#44): each kind of Quick add is really saved before "added" shows; a failed save keeps the form and
    its text; an expense needs a category. Leaves nothing behind."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp, on_api = int(time.time()), DATA_SOURCE == 'api'
    made = []
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def dlg(): return page.get_by_role('dialog', name=re.compile('^Quick add'))
    def open_kind(kind):
        page.get_by_role('button', name='Quick add', exact=True).click(); page.get_by_role('menuitem', name=kind).click()
        expect(page.get_by_role('dialog', name=f'Quick add · {kind}')).to_be_visible()
    def submit(kind): dlg().get_by_role('button', name=f'Add {kind.lower()}').click()
    def added(kind):
        expect(page.locator('.toast')).to_have_text(f'{kind} added'); expect(dlg()).to_have_count(0)
    def title(kind): return f'Quick {kind.lower()} {stamp}'
    PATHS = {'Task': ('/tasks', 'title'), 'Guest': ('/guests', 'name'), 'Note': ('/me/journal', 'text'), 'Memory': ('/memories', 'title')}
    def saved(kind):
        path, key = PATHS[kind]; body = api('GET', path)
        rows = body if isinstance(body, list) else next(v for v in body.values() if isinstance(v, list))
        found = [r for r in rows if r.get(key) == title(kind)]; made.extend((path, r['id']) for r in found)
        return found
    def kinds():
        page.goto(BASE + '/'); settle(page)
        for kind in PATHS:
            open_kind(kind); dlg().get_by_role('textbox').first.fill(title(kind)); submit(kind); added(kind)
            if on_api: assert len(saved(kind)) == 1, kind
        if on_api:
            today = page.evaluate("new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'})")
            m = next(x for x in api('GET', '/memories') if x['title'] == title('Memory')); assert m['date'] == today and not m.get('place'), m
        page.goto(BASE + '/journey'); settle(page)
        row = page.get_by_test_id('memory').filter(has_text=title('Memory')); expect(row).to_have_count(1); expect(row).not_to_contain_text('Mayilkara')
    def expense():
        if on_api: made.append(('/budget/categories', api('POST', '/budget/categories', data={'name': f'Quick line {stamp}'})['id']))
        page.goto(BASE + '/'); settle(page); open_kind('Expense')
        dlg().get_by_role('textbox').first.fill(title('Expense')); dlg().get_by_label('Amount').fill('lots')
        pick = dlg().get_by_role('combobox')
        if on_api:
            submit('Expense'); expect(dlg().get_by_role('alert')).to_have_text('Choose a category.')
            pick.select_option(label=f'Quick line {stamp}')
        submit('Expense'); expect(dlg().get_by_role('alert')).to_contain_text('Enter an amount in rupees')
        dlg().get_by_label('Amount').fill('5,000'); submit('Expense'); added('Expense')
        if on_api:
            line = next(c for c in api('GET', '/budget')['categories'] if c['name'] == f'Quick line {stamp}')
            assert [(i['name'], i['amount']) for i in line['items']] == [(title('Expense'), 5000)], line
        else:
            page.goto(BASE + '/budget?view=sheet'); settle(page); expect(page.get_by_test_id('budget-sheet')).to_contain_text(title('Expense'))
    def failures_kept():
        fail = lambda r: r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if r.request.method == 'POST' else r.continue_()
        page.route('**/api/v1/**', fail)
        page.goto(BASE + '/'); settle(page)
        for kind in ('Task', 'Guest', 'Note', 'Memory', 'Expense'):
            open_kind(kind); box = dlg().get_by_role('textbox').first; box.fill('Keep me')
            if kind == 'Expense': dlg().get_by_role('combobox').select_option(label=f'Quick line {stamp}')
            submit(kind); expect(dlg().get_by_role('alert')).to_be_visible(); expect(box).to_have_value('Keep me')
            expect(page.locator('.toast', has_text='added')).to_have_count(0)
            dlg().get_by_role('button', name='Cancel').click(); expect(dlg()).to_have_count(0)
        page.unroute('**/api/v1/**')
    def no_category():
        def empty(r):
            res = r.fetch(); r.fulfill(response=res, json={**res.json(), 'categories': []})
        page.route('**/api/v1/budget', empty)
        page.goto(BASE + '/'); settle(page); open_kind('Expense')
        expect(dlg().get_by_role('button', name='Add expense')).to_be_disabled()
        page.screenshot(path=str(SHOTS / 'quick-add-no-category.png'))
        dlg().get_by_role('link', name='Add one in Budget').click(); page.wait_for_url('**/budget?view=sheet'); expect(dlg()).to_have_count(0)
        page.unroute('**/api/v1/budget')
    try:
        check('quick add: tasks, guests, notes and memories are saved before it says so (#44)', kinds)
        check('quick add: an expense asks for its category and a readable amount (#44)', expense)
        if on_api:
            check('quick add: a failed save keeps the form and its text (#44)', failures_kept)
            check('quick add: with no budget categories it says one is needed (#44)', no_category)
    finally:
        if on_api:
            for path, i in dict.fromkeys(made): api('DELETE', f'{path}/{i}')
    ctx.close()

def functions_flow(browser):
    """Both modes (#42): a partner adds a function; deleting one that tasks, vendors, shopping and RSVPs link to asks
    first, stays closed while a slow delete runs, and every page still opens afterwards. Leaves nothing behind."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    name = f'Linked party {int(time.time())}'
    made = {}
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def add():
        if DATA_SOURCE == 'api':  # its guests: one, so the list shows its columns
            home = made['/households'] = api('POST', '/households', data={'name': name, 'side': 'bride'})['id']
            made['/guests'] = api('POST', '/guests', data={'name': name, 'householdId': home})['id']
        page.goto(BASE + '/events'); settle(page); page.get_by_test_id('add-function').click()
        page.get_by_label('Function name').fill(name); page.get_by_label('Function date').fill('2027-02-20')
        page.get_by_test_id('save-function').click()
        expect(page.get_by_test_id('timeline').get_by_text(name)).to_be_visible()
        page.goto(BASE + '/guests'); settle(page); expect(page.get_by_test_id('guest-table').locator('th', has_text=name.split()[0])).to_be_visible()
    def delete_linked():
        fid, held = 'reception', []  # mock mode: everything links to it
        if DATA_SOURCE == 'api':
            fid = next(f['id'] for f in api('GET', '/functions') if f['name'] == name)
            for path, body in (('/tasks', {'title': name, 'functionId': fid}), ('/vendors', {'name': name, 'category': 'Decor', 'functionIds': [fid]}),
                               ('/shopping', {'title': name, 'list': 'Gifts', 'functionId': fid})):
                made[path] = api('POST', path, data=body)['id']
            api('POST', f'/functions/{fid}/run-sheet', data={'time': '10:30', 'segment': 'Welcome'})
            api('PUT', f"/guests/{made['/guests']}/rsvp/{fid}", data={'rsvp': 'yes'})
            page.route(f'**/api/v1/functions/{fid}', lambda r: held.append(r) if r.request.method == 'DELETE' else r.continue_())
        page.goto(BASE + f'/events/{fid}'); settle(page); page.get_by_test_id('edit-function').click()
        title = page.get_by_label('Function name').input_value()
        page.get_by_role('dialog', name='Edit function').get_by_role('button', name='Delete').click()
        expect(page.get_by_role('dialog', name=re.compile('^Delete '))).to_contain_text('RSVPs'); page.get_by_test_id('confirm-yes').click()
        if DATA_SOURCE == 'api':
            page.wait_for_timeout(700); assert len(held) == 1 and fid in page.url, (held, page.url)
            expect(page.get_by_role('dialog')).to_have_count(0); held[0].continue_()  # no Edit form while it's deleted
        page.wait_for_url(BASE + '/events'); page.wait_for_timeout(500)
        page.reload(); settle(page); expect(page.get_by_test_id('timeline').get_by_text(title, exact=True)).to_have_count(0)  # gone for good
        for path in ('/', '/events', '/tasks', '/guests', '/checkin', '/vendors', '/shopping', '/logistics', '/grooming', '/inspiration'):
            page.goto(BASE + path); settle(page)
            assert not errors, (path, errors)
        if DATA_SOURCE == 'api':
            assert not next(t for t in api('GET', '/tasks') if t['id'] == made['/tasks']).get('functionId')
            page.goto(BASE + f"/vendors/{made['/vendors']}"); settle(page); assert not errors, errors
    try:
        check('events: a partner adds a function and it gets an RSVP column (#42)', add)
        check('events: a function with links can be deleted and every page still opens (#42)', delete_linked)
    finally:
        if DATA_SOURCE == 'api':
            for path, i in reversed(made.items()): api('DELETE', f'{path}/{i}')
            for f in api('GET', '/functions'):
                if f['name'] == name: api('DELETE', f"/functions/{f['id']}")
    ctx.close()

def shared_fixes_flow(browser):
    """Both modes. Shopping keeps to the workspace's functions and members and a failed save keeps the form (#45);
    registration is mock only (#47); no control that does nothing in api mode, and Export is a real CSV (#48);
    Partners invite and revoke from Members (#49). Leaves nothing behind."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp, on_api = int(time.time()), DATA_SOURCE == 'api'
    made = []
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def make(path, **data):
        got = api('POST', path, data=data); made.append(f"{path}/{got['id']}"); return got['id']
    def fits(shot):
        for w in (360, 390):
            page.set_viewport_size({'width': w, 'height': 844}); page.wait_for_timeout(300)
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert h <= 2, f'{w}px: overflow {h}px'
        page.screenshot(path=str(SHOTS / shot))
    def wide(): page.set_viewport_size(DESKTOP)
    odd = f'=Party, "{stamp}"'  # a function name a spreadsheet would run, with a comma and quotes
    def shop_event():
        if on_api:
            made_fn = make('/functions', name=odd, date='2027-02-01', guestEvent=True)
            def renamed(r):  # a partner whose name isn't one of the mock's
                res = r.fetch(); r.fulfill(response=res, json=[{**m, 'short': 'Zelda'} if m.get('short') == 'Tara' or m['name'] == 'Tara' else m for m in res.json()])
            page.route('**/api/v1/members', renamed)
        page.goto(BASE + '/shopping'); settle(page); page.get_by_test_id('add-shop-item').click()
        dlg = page.get_by_role('dialog', name='Shopping item form')
        dlg.get_by_label('Item title').fill(f'Shared item {stamp}')
        event = dlg.get_by_label('Event')
        if on_api:
            offered = event.locator('option').all_inner_texts(); assert set(offered) == {'No event', *(f['name'] for f in api('GET', '/functions'))}, offered
            event.select_option(label=odd); dlg.get_by_label('For whom').select_option(label='Zelda')
        else: event.select_option(label='Reception')
        page.get_by_test_id('save-shop').click(); expect(dlg).to_have_count(0)
        card = page.get_by_test_id('shop-card').filter(has_text=f'Shared item {stamp}')
        expect(card).to_contain_text(f'For Zelda · {odd}' if on_api else 'Reception')
        if on_api:
            it = next(i for i in api('GET', '/shopping') if i['title'] == f'Shared item {stamp}'); made.append(f"/shopping/{it['id']}")
            assert it['functionId'] == made_fn, it
            page.unroute('**/api/v1/members')
    def shop_failure():
        page.goto(BASE + '/shopping'); settle(page); page.get_by_test_id('add-shop-item').click()
        page.route('**/api/v1/shopping', lambda r: r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if r.request.method == 'POST' else r.continue_())
        dlg = page.get_by_role('dialog', name='Shopping item form')
        dlg.get_by_label('Item title').fill('Keep me'); dlg.get_by_label('Price').fill('1200'); page.get_by_test_id('save-shop').click()
        expect(dlg.get_by_role('alert')).to_contain_text('Server down')
        expect(dlg.get_by_label('Item title')).to_have_value('Keep me'); expect(dlg.get_by_label('Price')).to_have_value('1200')
        expect(page.locator('.toast', has_text='added')).to_have_count(0)
        fits('mobile-shopping-failed-save.png'); wide(); page.unroute('**/api/v1/shopping')
        dlg.get_by_role('button', name='Cancel').click(); expect(dlg).to_have_count(0)
    def registration():
        if on_api:  # what an older version of the app saved in this browser is dropped too
            page.evaluate("""() => { const k = 'tfp-variant-a-v2', s = JSON.parse(localStorage.getItem(k)); s.state.regSteps = [{ name: 'Old mock step', date: '2026-12-01', done: false }]; s.state.regDocs = [{ name: 'Old mock paper', uploaded: false }]; localStorage.setItem(k, JSON.stringify(s)); }""")
        page.goto(BASE + '/documents'); settle(page)
        expect(page.get_by_role('heading', name='Marriage registration')).to_have_count(0 if on_api else 1)
        if on_api:
            expect(page.locator('main, .main').first).not_to_contain_text(re.compile('Mayilkara|Old mock|Witnesses|banns', re.I))
            page.get_by_role('tab', name='My private vault').click(); page.wait_for_timeout(300)
            kept = page.evaluate("localStorage.getItem('tfp-variant-a-v2')"); assert 'regSteps' not in kept and 'Old mock' not in kept, kept[:300]
        page.goto(BASE + '/documents'); settle(page); page.screenshot(path=str(SHOTS / 'documents-registration.png'), full_page=True)
    def dead_controls():
        page.goto(BASE + '/members'); settle(page)
        for name in ('Reset demo data', 'Export data'): expect(page.get_by_role('button', name=name)).to_have_count(0 if on_api else 1)
        expect(page.get_by_label('Weekly digest')).to_have_count(0)
        if on_api: assert '(mock)' not in page.content(), 'a (mock) text on Members'
    def export():
        if on_api:
            home = make('/households', name=f'Home {stamp}', side='bride')
            fn = next(f['id'] for f in api('GET', '/functions') if f['name'] == odd)
            for name, extra in ((f'=1+1 {stamp}', {}), (f'Comma, "Quote" {stamp}', {'phone': '+91 98470 12345', 'notes': 'line one\nline two', 'relation': '@cousin', 'city': '-Kochi'})):
                gid = api('POST', '/guests', data={'name': name, 'householdId': home, **extra})['id']
                if extra: api('PUT', f'/guests/{gid}/rsvp/{fn}', data={'rsvp': 'yes'})
            names = [f'=1+1 {stamp}', f'Comma, "Quote" {stamp}']
        page.goto(BASE + '/guests'); settle(page); page.wait_for_timeout(800)
        table = page.get_by_test_id('guest-table')
        if not on_api: names = [t.strip() for t in table.locator('tbody td:nth-child(2) > b').all_inner_texts()[:2]]
        for n in names: table.get_by_label(f'Select {n}').check()
        page.get_by_label('Search guests').fill('nobody at all')  # the selection outlives a filter
        with page.expect_download() as d: page.get_by_role('button', name='Export', exact=True).click()
        assert re.fullmatch(r'guests-\d{4}-\d\d-\d\d\.csv', d.value.suggested_filename), d.value.suggested_filename
        raw = Path(d.value.path()).read_bytes(); assert raw.startswith(b'\xef\xbb\xbf'), raw[:10]
        expect(page.locator('.toast')).to_have_text('Exported 2 guests')
        rows = list(csv.reader(io.StringIO(raw.decode('utf-8-sig'), newline=''))); head = rows[0]
        assert len(rows) == 3 and all(len(r) == len(head) for r in rows), rows
        assert not [c for r in rows for c in r if c[:1] in ('=', '+', '-', '@', '\t', '\r')], rows
        got = {r[0]: dict(zip(head, r)) for r in rows[1:]}
        if on_api:
            guest_fns = [f['name'] for f in api('GET', '/functions') if f['guestEvent']]
            assert [h for h in head if h.startswith('RSVP: ')] == [f'RSVP: {n}' for n in guest_fns], head
            assert set(got) == {"'" + names[0], names[1]}, got
            g = got[names[1]]
            assert (g['phone'], g['notes'], g['relation'], g['city'], g[f'RSVP: {odd}'], g['household']) == ("'+91 98470 12345", 'line one\nline two', "'@cousin", "'-Kochi", 'Yes', f'Home {stamp}'), g
        else: assert set(got) == set(names) and any(h.startswith('RSVP: ') for h in head), rows
        # On a phone the cards can be picked too, so Export is within reach.
        page.get_by_role('button', name='Clear', exact=True).click(); page.get_by_label('Search guests').fill('')
        page.set_viewport_size({'width': 360, 'height': 844}); page.get_by_test_id('guest-cards').get_by_label(f'Pick {names[0]}').check()
        button = page.get_by_role('button', name='Export', exact=True); button.scroll_into_view_if_needed(); box = button.bounding_box()
        assert box['x'] >= 0 and box['x'] + box['width'] <= 360, box
        fits('mobile-guests-export.png'); wide()
    mail = lambda who: f'{who}-{stamp}@example.com'
    def rows(): return page.get_by_test_id('invite-row')
    def invites():
        page.goto(BASE + '/members'); settle(page); page.get_by_test_id('invite-someone').click()
        dlg = page.get_by_role('dialog', name='Invite someone')
        expect(dlg.get_by_role('tab')).to_have_text(['Family coordinator', 'Helper'])  # there are two Partners already
        expect(dlg).to_contain_text('They join when they sign in with Google on this email.')
        dlg.get_by_label('Their email').fill('aunt@'); page.get_by_test_id('save-invite').click()
        expect(dlg.get_by_role('alert')).to_have_text('Enter a valid email address.')
        dlg.get_by_label('Their email').fill(mail('aunt')); page.get_by_test_id('save-invite').click()
        expect(dlg.get_by_role('alert')).to_contain_text('at least one side or function')
        dlg.get_by_role('button', name="Bride's side").click()
        fn = odd if on_api else 'Reception'
        dlg.get_by_role('button', name=fn, exact=True).click(); dlg.get_by_label('Note').fill('Looks after the hall')
        page.screenshot(path=str(SHOTS / 'members-invite.png')); fits('mobile-members-invite.png'); wide()
        if on_api:
            page.route('**/api/v1/invites', lambda r: r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if r.request.method == 'POST' else r.continue_())
            page.get_by_test_id('save-invite').click(); expect(dlg.get_by_role('alert')).to_have_text('Server down')
            expect(dlg.get_by_label('Their email')).to_have_value(mail('aunt')); page.unroute('**/api/v1/invites')
        page.get_by_test_id('save-invite').click(); expect(dlg).to_have_count(0)
        expect(rows().filter(has_text=mail('aunt'))).to_contain_text(f"Not joined yet · Bride's side · {fn} · Looks after the hall")
        page.get_by_test_id('invite-someone').click(); dlg.get_by_role('tab', name='Helper').click()
        if on_api:
            dlg.get_by_label('Their email').fill(mail('aunt')); page.get_by_test_id('save-invite').click()
            expect(dlg.get_by_role('alert')).to_have_text('That email has been invited already.')
        dlg.get_by_label('Their email').fill(mail('helper')); page.get_by_test_id('save-invite').click(); expect(dlg).to_have_count(0)
        expect(rows()).to_have_count(2)
        if on_api:
            page.reload(); settle(page); expect(rows()).to_have_count(2)
            saved = {i['email']: i for i in api('GET', '/invites')}; aunt = saved[mail('aunt')]
            fid = next(f['id'] for f in api('GET', '/functions') if f['name'] == odd)
            assert aunt['role'] == 'coordinator' and aunt['scope'] == {'sides': ['bride'], 'functionIds': [fid], 'note': 'Looks after the hall'}, aunt
            assert saved[mail('helper')]['role'] == 'helper', saved
            assert '@example.com' not in page.evaluate('JSON.stringify(localStorage)'), 'an invite is kept in localStorage'
        page.screenshot(path=str(SHOTS / 'members-invites.png')); fits('mobile-members-invites.png'); wide()
    def revoke():
        for who in ('aunt', 'helper'):
            page.get_by_label(f'Revoke the invite for {mail(who)}').click(); page.get_by_test_id('confirm-yes').click()
            expect(rows().filter(has_text=mail(who))).to_have_count(0)
        expect(page.get_by_text('No pending invites.')).to_be_visible()
        if on_api: assert api('GET', '/invites') == [], 'an invite is left'
    def partners_only():
        asked = []; me = api('GET', '/me')['member']['id']
        def coordinator(r):
            res = r.fetch(); r.fulfill(response=res, json=[{**m, 'role': 'coordinator'} if m['id'] == me else m for m in res.json()])
        page.route('**/api/v1/members', coordinator); page.on('request', lambda q: asked.append(q.url) if q.url.endswith('/invites') else None)
        page.goto(BASE + '/members'); settle(page)
        expect(page.get_by_role('heading', name='Members', exact=True)).to_be_visible(); expect(page.get_by_test_id('member-count')).to_be_visible()
        expect(page.get_by_test_id('invites')).to_have_count(0); expect(page.get_by_test_id('invite-someone')).to_have_count(0)
        assert not asked, asked
        page.unroute('**/api/v1/members')
    def guest_filters():
        wide(); page.goto(BASE + '/guests'); settle(page)
        rows = page.get_by_test_id('guest-table').get_by_test_id('guest-row'); everyone = rows.count()
        city, tag = page.get_by_label('City filter'), page.get_by_label('Tag filter')
        expect(page.get_by_label('Relation filter')).to_be_visible(); expect(page.get_by_role('button', name='Clear filters')).to_have_count(0)
        left = lambda sel: {m[1]: int(m[2]) for o in sel.locator('option').all_inner_texts() if (m := re.fullmatch(r'(.*) \((\d+)\)', o))}
        kochi = left(city)['Kochi']; assert 0 < kochi < everyone, (kochi, everyone)
        city.select_option(label=f'Kochi ({kochi})'); expect(rows).to_have_count(kochi)
        for t in rows.all_inner_texts(): assert 'Kochi' in t, t
        vip = left(tag)['VIP']; assert 0 < vip < kochi, 'the tag counts follow the city'
        tag.select_option(label=f'VIP ({vip})'); expect(rows).to_have_count(vip)
        expect(page.get_by_test_id('guests-shown')).to_contain_text(f'{vip} households shown')
        page.screenshot(path=str(SHOTS / 'desktop-guests-filtered.png'))
        page.set_viewport_size({'width': 360, 'height': 844}); fits('mobile-guests-filtered.png'); wide()
        page.get_by_role('button', name='Clear filters').click(); expect(rows).to_have_count(everyone)
    try:
        check("shopping: Event and names are the workspace's own (#45)", shop_event)
        if on_api: check('shopping: a failed save keeps the drawer and its contents (#45)', shop_failure)
        check('documents: marriage registration is mock only, and nothing of it is kept (#47)', registration)
        check('members: no control that does nothing on the API (#48)', dead_controls)
        check('guests: Export downloads the selected guests as a safe CSV (#48)', export)
        if not on_api: check('guests: City, Relation and Tag filters combine, count and clear', guest_filters)
        check('members: Partners invite a coordinator or helper, with their scope (#49)', invites)
        check('members: pending invites can be revoked (#49)', revoke)
        if on_api: check('members: only Partners see the invites (#49)', partners_only)
    finally:
        if on_api:
            for i in api('GET', '/invites'):
                if i['email'].endswith(f'-{stamp}@example.com'): api('DELETE', f"/invites/{i['id']}")
            for path in reversed(made): api('DELETE', path)  # a household takes its guests with it
    left = [e for e in errors if 'Failed to load resource' not in e]  # the refusals above, which the browser logs
    assert not left, left
    ctx.close()

def loading_flow(browser):
    """API mode (#56). Each page asks only for what it shows, once; loading is not empty; a failed load says so and
    offers a retry; an edit survives a refresh under way; and quick adds wait for what they read. Leaves nothing behind."""
    errors, asked, stamp, made = [], [], int(time.time()), []
    ctx, page = new_page(browser, DESKTOP, errors)
    page.on('request', lambda r: asked.append(r.method + ' ' + r.url.split('/api/v1', 1)[1]) if '/api/v1/' in r.url else None)
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    pages = {'Home': '/', 'Tasks': '/tasks', 'Guests': '/guests', 'Events': '/events', 'Vendors': '/vendors', 'Budget': '/budget', 'Guest logistics': '/logistics', 'Check-in': '/checkin',
             'Documents': '/documents', 'Shopping': '/shopping', 'Our Journey': '/journey', 'Honeymoon': '/honeymoon', 'Decisions': '/decisions', 'Forever Challenge': '/challenge', 'Grooming': '/grooming',
             'Goals & habits': '/goals', 'Private journal': '/journal', 'Members & settings': '/members'}
    most = {'Home': 12, 'Tasks': 4, 'Guests': 6, 'Events': 4, 'Vendors': 5}
    def rest(): page.wait_for_load_state('networkidle'); page.wait_for_timeout(500)
    def cold():
        wrong = []
        for name, path in pages.items():
            asked.clear(); page.goto(BASE + path); settle(page); rest()
            print(f'       {name}: {len(asked)} requests')
            wrong += [f'{name}: twice {a}' for a in sorted(set(asked)) if asked.count(a) > 1]
            wrong += [f'{name}: {len(asked)} requests {asked}'] if len(asked) > most.get(name, 8) else []
            wrong += [f'{name}: {a}' for a in asked if '/run-sheet' in a]
        assert not wrong, wrong
    check('loading: opening any page asks once, only for what it shows', cold)
    def clicked():
        page.goto(BASE + '/'); settle(page); wrong = []
        side = page.get_by_role('navigation', name='Our space')
        for again in (False, True):
            for name in ('Tasks', 'Guests', 'Events', 'Vendors', 'Budget', 'Home'):
                asked.clear(); side.get_by_role('link', name=name, exact=True).click(); page.wait_for_timeout(60)
                if again: assert page.get_by_test_id('loading').count() == 0, f'{name} loads again from nothing'
                rest(); wrong += [f'{name}: twice {a}' for a in sorted(set(asked)) if asked.count(a) > 1]
                # Budget asks for the members again: the other Partner may have said who is the bride and who the groom (#64).
                assert not any(a.split()[1] in (('/me',) if name == 'Budget' else ('/me', '/members')) for a in asked), (name, asked)
        assert not wrong, wrong
    check('loading: moving between pages asks once, and shows what is already here at once', clicked)
    def run_sheets():
        fid = api('GET', '/functions')[0]['id']; asked.clear()
        page.goto(BASE + f'/events/{fid}'); settle(page); rest()
        assert [a for a in asked if '/run-sheet' in a] == [f'GET /functions/{fid}/run-sheet'], asked
    check('loading: a function asks for its own run-sheet only', run_sheets)

    held, holding = [], []
    def on_hold(url, but=None):
        """Keeps the answers to these GETs back until let_go."""
        def keep(route):
            held.append(route) if holding and route.request.method == 'GET' and not (but and route.request.url.endswith(but)) else route.continue_()
        holding.append((url, keep)); page.route(url, keep)
    def let_go(send=lambda route: route.continue_()):
        url, keep = holding.pop()
        while held: send(held.pop(0))
        page.unroute(url, keep)  # last: it lets go of whatever is still held
    def me_first():
        on_hold('**/api/v1/**')
        try:
            page.goto(BASE + '/'); expect(page.get_by_role('status')).to_have_text(re.compile('Loading The Forever Project'))
        finally: let_go()
        expect(page.get_by_test_id('countdown')).to_be_visible()
    check('loading: something shows while /me is on its way', me_first)
    empties = ['No guests match', 'No hotels yet', 'No tasks match', 'Nothing here', 'Nothing due this week', 'Nothing planned for this day', 'Nothing to measure yet', 'A quiet day', 'No categories yet',
               'Set your wedding date', 'Mark one of your functions', 'No apps connected', 'No memories yet', 'No decisions logged', 'No days planned', 'Nothing bought yet', 'not found', 'No run-sheet yet', 'takes RSVPs', 'No one found', 'Not started', '0 functions', '0 households']
    def waits():
        for name, path in {**pages, 'a function': f"/events/{api('GET', '/functions')[0]['id']}"}.items():
            on_hold('**/api/v1/**', but='/api/v1/me')
            try:
                page.goto(BASE + path); expect(page.get_by_test_id('loading').first).to_be_visible(); page.wait_for_timeout(250)
                text = page.locator('.main').inner_text(); seen = [e for e in empties if e.lower() in text.lower()]
                assert not seen, (name, 'looks empty while loading', seen)
            finally: let_go()
            expect(page.get_by_test_id('loading')).to_have_count(0)
    check('loading: no page looks empty before its data arrives', waits)
    def fails():
        broken = lambda route: route.fulfill(status=500, content_type='application/problem+json', body='{"title": "Broken for the test", "status": 500}')
        for path, what in (('/guests', 'guests'), ('/vendors', 'vendors'), ('/logistics', 'hotels'), ('/tasks', 'tasks'), ('/budget', 'budget')):
            url = '**/api/v1/' + ('hotels' if what == 'hotels' else what)
            page.route(url, broken); page.goto(BASE + path)
            failed = page.get_by_test_id('load-failed'); expect(failed).to_contain_text(f"Couldn't load {'the ' if what == 'budget' else ''}{what}.")
            text = page.locator('.main').inner_text(); assert not [e for e in empties if e in text], (path, text)
            if path == '/guests': page.screenshot(path=str(SHOTS / 'loading-failed.png'))
            page.unroute(url, broken); failed.get_by_role('button', name='Try again').click()
            expect(failed).to_have_count(0); expect(page.get_by_test_id('loading')).to_have_count(0)
        page.route('**/api/v1/tasks', broken); page.goto(BASE + '/'); expect(page.get_by_test_id('load-failed').first).to_contain_text('tasks')
        expect(page.get_by_test_id('dashboard-target')).to_be_visible(); page.unroute('**/api/v1/tasks', broken)
    check('loading: a failed load says so and can be tried again, and Home keeps its other sections', fails)
    def edit_stays():
        task = api('POST', '/tasks', data={'title': f'Load task {stamp}'}); made.append(f"/tasks/{task['id']}")
        page.goto(BASE + '/tasks'); settle(page); page.wait_for_timeout(1600)
        side = page.get_by_role('navigation', name='Our space'); side.get_by_role('link', name='Documents', exact=True).click(); rest()
        on_hold('**/api/v1/tasks'); side.get_by_role('link', name='Tasks', exact=True).click(); show_list(page)
        row = page.get_by_test_id('task-row').filter(has_text=f'Load task {stamp}'); expect(row).to_be_visible()
        page.wait_for_timeout(300); assert held, 'the list was not refreshed'
        old = {r: r.fetch() for r in held}  # answered before the edit, arrives after it
        row.get_by_role('checkbox').click(); expect(row.get_by_role('checkbox')).to_have_attribute('aria-checked', 'true')
        let_go(lambda r: r.fulfill(response=old[r])); page.wait_for_timeout(250)
        expect(row.get_by_role('checkbox')).to_have_attribute('aria-checked', 'true'); rest()
        assert api('GET', f"/tasks/{task['id']}")['status'] == 'done'
    check('loading: an edit survives a refresh that was already on its way', edit_stays)
    def quick():
        def add(kind, title):
            page.get_by_role('button', name='Quick add', exact=True).click(); page.get_by_role('menuitem', name=kind).click()
            dlg = page.get_by_role('dialog', name=f'Quick add · {kind}'); dlg.get_by_label('Title').fill(title); return dlg
        fn = api('POST', '/functions', data={'name': f'Load function {stamp}', 'date': '2027-03-01', 'guestEvent': True}); made.append(f"/functions/{fn['id']}")
        page.goto(BASE + '/documents'); settle(page)  # a page that needs neither functions nor the budget
        down = lambda route: route.fulfill(status=500, content_type='application/problem+json', body='{"title": "Broken for the test", "status": 500}')
        page.route('**/api/v1/functions', down); dlg = add('Guest', f'Load guest {stamp}'); dlg.get_by_role('button', name='Add guest').click()
        expect(dlg.get_by_role('alert')).to_contain_text("Couldn't load the functions"); expect(dlg.get_by_label('Title')).to_have_value(f'Load guest {stamp}')
        page.unroute('**/api/v1/functions', down); dlg.get_by_role('button', name='Add guest').click(); expect(dlg).to_have_count(0)
        guest = next(g for g in api('GET', '/guests') if g['name'] == f'Load guest {stamp}'); made.insert(0, f"/guests/{guest['id']}")
        assert guest['rsvp'].get(fn['id']) == 'pending', guest['rsvp']
        cat = api('POST', '/budget/categories', data={'name': f'Load line {stamp}', 'budget': 1000}); made.append(f"/budget/categories/{cat['id']}")
        page.route('**/api/v1/budget', down); dlg = add('Expense', f'Load expense {stamp}'); expect(dlg.get_by_test_id('load-failed')).to_contain_text('the budget')
        page.unroute('**/api/v1/budget', down); dlg.get_by_role('button', name='Try again').click()
        dlg.get_by_label('Category').select_option(label=f'Load line {stamp}'); dlg.get_by_label('Amount').fill('500'); dlg.get_by_role('button', name='Add expense').click(); expect(dlg).to_have_count(0)
        line = next(c for c in api('GET', '/budget')['categories'] if c['id'] == cat['id']); assert [i['name'] for i in line['items']] == [f'Load expense {stamp}'], line
        # The run-sheet and guests pages open right after, with everything there.
        page.get_by_role('navigation', name='Our space').get_by_role('link', name='Guests', exact=True).click()
        expect(page.get_by_test_id('guest-row').filter(has_text=f'Load guest {stamp}')).to_be_visible()
    try: check('loading: a guest or expense added from any page waits for what it reads', quick)
    finally:
        for path in made: page.request.delete(BASE + '/api/v1' + path)
    def quiet():
        bad = [e for e in errors if 'Failed to load resource' not in e]; assert not bad, bad
        for w in (390, 360):
            page.set_viewport_size({'width': w, 'height': 844}); on_hold('**/api/v1/guests'); page.goto(BASE + '/guests'); expect(page.get_by_test_id('loading')).to_be_visible()
            page.screenshot(path=str(SHOTS / f'loading-guests-{w}.png'))
            let_go()
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert h <= 2, f'{w}px: overflow {h}px'
    check('loading: no errors, and it fits a phone', quiet)
    ctx.close()

def alerts_flow(browser):
    """Both modes (#64). A member's email alerts: off at first, each choice saved as it's made with a word, and other days
    for one task or instalment. The local API can't send, so what "set up" looks like there comes from the test."""
    errors, stamp, on_api, made = [], int(time.time()), DATA_SOURCE == 'api', []
    ctx, page = new_page(browser, DESKTOP, errors)
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def set_up(route):
        if route.request.method == 'DELETE' or '/items/' in route.request.url: return route.continue_()
        got = route.fetch(); route.fulfill(response=got, json={**got.json(), 'available': True})
    section = page.get_by_test_id('email-alerts')
    kind = lambda k: page.get_by_test_id(f'alert-kind-{k}')
    test, switch, toast = section.get_by_role('button', name='Send me a test'), section.get_by_role('switch'), page.locator('.toast')
    def members(): page.goto(BASE + '/members'); settle(page); expect(section).to_contain_text('One email a day')
    def fits(shot, look):
        for theme in ('light', 'dark'):
            page.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            for size in (DESKTOP, MOBILE):
                page.set_viewport_size(size); page.wait_for_timeout(250); look.evaluate("e => e.scrollIntoView({ block: 'center' })"); page.wait_for_timeout(500)
                h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert h <= 2, f"{size['width']}px: overflow {h}px"
                box = look.bounding_box(); assert box['x'] >= 0 and box['x'] + box['width'] <= size['width'], (size['width'], box)
                page.screenshot(path=str(SHOTS / f"alerts-{shot}-{DATA_SOURCE}-{theme}-{size['width']}.png"))
        page.evaluate("document.documentElement.dataset.theme = 'light'"); page.set_viewport_size(DESKTOP)
    def not_set_up():
        members(); expect(page.get_by_test_id('alerts-not-set-up')).to_be_visible(); expect(test).to_be_disabled()
        fits('not-set-up', section.get_by_role('switch'))
    if on_api: check('alerts: says so when email is not set up', not_set_up); page.route('**/api/v1/me/alerts', set_up)
    def choose():
        members(); expect(page.get_by_test_id('alerts-not-set-up')).to_have_count(0)
        on = section.get_by_role('switch', name='Email me about dates coming up'); expect(on).to_have_attribute('aria-checked', 'false')
        expect(kind('vendor_payment').get_by_test_id('alert-days-text')).to_have_text('14, 7 and 1 day before')
        on.click(); expect(toast).to_have_text('Email alerts are on'); task = kind('task')
        task.get_by_role('button', name='7 days').click(); task.get_by_role('button', name='On the day').click()
        expect(task.get_by_test_id('alert-days-text')).to_have_text('1 day before, and on the day')
        other = task.get_by_label('Other days ahead: Tasks', exact=True); other.fill('91'); other.press('Enter'); expect(task.get_by_role('alert')).to_contain_text('0 to 90')
        other.fill('21'); other.press('Enter'); expect(task.get_by_role('button', name='21 days')).to_have_attribute('aria-pressed', 'true')
        for name in ('3 days', '30 days'): task.get_by_role('button', name=name).click()
        expect(task).to_contain_text("the most you can choose"); expect(task.get_by_role('button', name='14 days')).to_be_disabled()
        task.get_by_role('button', name='30 days').click()
        for name in ('7 days', '1 day'): kind('shopping').get_by_role('button', name=name, exact=True).click()
        expect(kind('shopping').get_by_test_id('alert-days-text')).to_have_text('No alerts'); expect(toast).to_have_text('Email alerts saved')
        fits('members', kind('function')); page.wait_for_load_state('networkidle'); page.wait_for_timeout(400); page.reload(); settle(page); expect(on).to_have_attribute('aria-checked', 'true')
        expect(kind('task').get_by_test_id('alert-days-text')).to_have_text('21, 3 and 1 day before, and on the day')
        if on_api: got = api('GET', '/me/alerts'); assert got['enabled'] and got['days'] == {'task': [21, 3, 1, 0], 'vendor_payment': [14, 7, 1], 'function': [7, 1], 'shopping': []}, got
    check('alerts: turned on, with days for each kind, and still there after a reload', choose)
    def on_a_phone():
        # The switch alone is enough, straight before leaving (the first review's must-fix).
        members(); page.set_viewport_size(MOBILE); before = switch.get_attribute('aria-checked') == 'true'; switch.click()
        page.locator('.tabbar').get_by_role('link', name='Tasks').click(); page.wait_for_url('**/tasks'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(400)
        if on_api: assert api('GET', '/me/alerts')['enabled'] is not before
        members(); expect(switch).to_have_attribute('aria-checked', str(not before).lower()); switch.click(); page.set_viewport_size(DESKTOP); page.wait_for_load_state('networkidle')
    check('alerts: on a phone the switch is saved as it is tapped', on_a_phone)
    def typed():
        members(); fn = kind('function'); other = fn.get_by_label('Other days ahead: Functions', exact=True)
        other.fill('45'); section.get_by_text('Email me about dates coming up').hover(); page.get_by_role('heading', name='Email alerts').click()
        expect(fn.get_by_role('button', name='45 days')).to_have_attribute('aria-pressed', 'true'); expect(toast).to_have_text('Email alerts saved')
        other.fill('60'); fn.get_by_role('button', name='30 days').click()  # neither the number nor the click is lost
        expect(fn.get_by_test_id('alert-days-text')).to_have_text('60, 45, 30, 7 and 1 day before')
        for n in ('60', '45', '30'): fn.get_by_role('button', name=f'{n} days').click()
        page.wait_for_load_state('networkidle')
    check('alerts: a number typed and left is saved', typed)
    def each_their_own():
        members(); page.get_by_role('tab', name='Tara', exact=True).click()
        expect(section).to_contain_text('tara@example.com'); expect(switch).to_have_attribute('aria-checked', 'false')
        page.get_by_role('tab', name='Joel', exact=True).click(); expect(section).to_contain_text('joel@example.com'); expect(switch).to_have_attribute('aria-checked', 'true')
    if not on_api: check('alerts: each Partner has their own in the demo', each_their_own)
    def failed():
        broken = lambda route: route.fulfill(status=500, content_type='application/problem+json', body='{"title": "Server down", "status": 500}') if route.request.method == 'PUT' else route.fallback()
        page.route('**/api/v1/me/alerts', broken); kind('function').get_by_role('button', name='3 days').click(); expect(toast).to_contain_text('Server down')
        expect(kind('function').get_by_role('button', name='3 days')).to_have_attribute('aria-pressed', 'false'); page.unroute('**/api/v1/me/alerts', broken)
    if on_api: check('alerts: a failed save says so and shows what is saved', failed)
    def sends():
        if not on_api:
            test.click(); expect(section.get_by_role('status')).to_contain_text('demo sends no email'); return
        answers = [(204, ''), (429, '{"title": "You asked for a test a moment ago; try again in a minute", "status": 429}')]
        def answer(route): status, body = answers.pop(0); route.fulfill(status=status, content_type='application/problem+json', body=body)
        page.route('**/api/v1/me/alerts/test', answer); email = api('GET', '/me/alerts')['email']
        test.click(); expect(section.get_by_role('status')).to_contain_text(f'Sent to {email}')
        test.click(); expect(section.get_by_role('alert')).to_contain_text('try again in a minute'); page.unroute('**/api/v1/me/alerts/test', answer)
        r = page.request.post(BASE + '/api/v1/me/alerts/test'); assert r.status == 503, r.status
    check('alerts: a test says where it went, or why not', sends)
    people, you = section.get_by_test_id('alert-recipient'), section.get_by_test_id('alert-recipient-you')
    person = lambda name: people.filter(has=page.get_by_text(name, exact=True))
    dialog = page.get_by_role('dialog'); save = page.get_by_test_id('save-recipient')
    def clear():
        if on_api:
            for r in api('GET', '/me/alerts')['recipients']: api('DELETE', f"/me/alerts/recipients/{r['id']}")
    def recipients():
        clear(); members(); expect(you).to_contain_text('You'); before = people.count(); assert before == (0 if on_api else 2), before
        add = section.get_by_role('button', name='Add someone'); add.focus(); page.keyboard.press('Enter'); expect(dialog.get_by_label('Name')).to_be_focused()
        page.keyboard.press('Enter'); expect(dialog.get_by_role('alert')).to_have_text(["Name can't be empty", 'Enter a valid email address'])
        dialog.get_by_label('Name').fill('see evil.com/x'); dialog.get_by_label('Email').fill('Ammachi@Example.com'); save.click(); expect(dialog.get_by_role('alert')).to_contain_text("can't have a link")
        fits('recipient-form', dialog); dialog.get_by_label('Name').fill('Ammachi'); page.keyboard.press('Enter'); expect(dialog).to_have_count(0); expect(add).to_be_focused()
        row = person('Ammachi'); expect(row).to_contain_text('ammachi@example.com'); expect(row).to_contain_text('Waiting for confirmation')
        if on_api: expect(row).to_contain_text("hasn't gone out"); row.get_by_role('button', name='Ask Ammachi again').click(); expect(row.get_by_role('alert')).to_contain_text("aren't set up")
        add.click(); dialog.get_by_label('Name').fill('Twice'); dialog.get_by_label('Email').fill('ammachi@example.com'); save.click(); expect(dialog.get_by_role('alert')).to_contain_text('on the list already')
        page.keyboard.press('Escape'); expect(dialog).to_have_count(0); expect(people).to_have_count(before + 1)
        edit = row.get_by_role('button', name='Edit Ammachi'); edit.click(); expect(dialog.get_by_label('Email')).to_have_value('ammachi@example.com')
        dialog.get_by_label('Name').fill('Valyammachi'); dialog.get_by_label('Email').fill('v@example.com'); save.click(); expect(person('Valyammachi')).to_contain_text('v@example.com')
        page.wait_for_load_state('networkidle'); page.wait_for_timeout(400); page.reload(); settle(page); expect(person('Valyammachi')).to_contain_text('v@example.com')
        person('Valyammachi').get_by_role('button', name='Remove Valyammachi').click(); page.get_by_test_id('confirm-yes').click(); expect(people).to_have_count(before); expect(add).to_be_focused()
        if on_api: assert api('GET', '/me/alerts')['recipients'] == []
    check('alerts: someone can be added, put right and removed, by keyboard too', recipients)
    def not_to_me():
        members(); you.get_by_role('button', name='Pause alerts to you').click(); expect(you).to_contain_text('You, paused'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(400)
        page.reload(); settle(page); expect(you).to_contain_text('You, paused'); expect(switch).to_have_attribute('aria-checked', 'true')
        if on_api: assert api('GET', '/me/alerts')['toSelf'] is False; expect(section).to_contain_text('Nobody gets your alerts right now')
        you.get_by_role('button', name='Resume alerts to you').click(); expect(you).not_to_contain_text('paused'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(300)
    check('alerts: a Partner can leave their own address out', not_to_me)
    def every_state():
        one = lambda i, name, state, by=None: {'id': f'r{i}', 'name': name, 'email': f'{name.lower().replace(" ", ".")}@a-rather-long-domain-for-a-phone.example.com', 'state': state, 'paused': state == 'paused', 'confirmBy': by}
        some = [one(1, 'Amma', 'receiving'), one(2, 'Appa', 'paused'), one(3, 'Nevin', 'waiting', '2099-01-01T09:00:00+05:30'), one(4, 'Late', 'waiting', '2020-01-01T09:00:00+05:30'), one(5, 'Uncle Kurian', 'unsubscribed')]
        def five(route): got = route.fetch(); route.fulfill(response=got, json={**got.json(), 'available': True, 'recipients': some})
        def changed(route): some[0].update(route.request.post_data_json, state='paused'); route.fulfill(json=some[0])
        page.route('**/api/v1/me/alerts', five); page.route('**/api/v1/me/alerts/recipients/r1', changed)
        page.route('**/api/v1/me/alerts/recipients/r4/confirmation', lambda r: r.fulfill(status=429, content_type='application/problem+json', body='{"title": "That address was emailed a moment ago; try again in 9 minutes", "status": 429}'))
        members(); expect(people).to_have_count(5); expect(section.get_by_role('button', name='Add someone')).to_be_disabled()
        for name, text in (('Amma', 'Receiving'), ('Appa', 'Paused'), ('Nevin', 'works until 1 Jan 2099'), ('Late', 'has expired'), ('Uncle Kurian', 'Unsubscribed')): expect(person(name)).to_contain_text(text)
        person('Late').get_by_role('button', name='Ask Late again').click(); expect(person('Late').get_by_role('alert')).to_contain_text('try again in 9 minutes'); fits('recipients', section.get_by_test_id('alert-recipients'))
        person('Amma').get_by_role('button', name='Pause alerts to Amma').click(); expect(person('Amma').get_by_role('button', name='Resume alerts to Amma')).to_be_visible()
        page.unroute('**/api/v1/me/alerts', five); page.unroute('**/api/v1/me/alerts/recipients/r1', changed); page.unroute('**/api/v1/me/alerts/recipients/r4/confirmation')
    if on_api: check('alerts: each state shows, with what can be done about it', every_state)
    def slow():
        """The API can wait half a minute for an email to go. Meanwhile nothing else is held up, and nothing is lost."""
        clear(); some = [{'id': f'r{i}', 'name': n, 'email': f'{n.lower()}@example.com', 'state': s, 'paused': False, 'confirmBy': None} for i, (n, s) in enumerate((('Amma', 'waiting'), ('Appa', 'receiving'), ('Nevin', 'receiving')))]
        held, deleted, url = [], [], '**/api/v1/me/alerts/recipients**'
        def four(route): got = route.fetch(); route.fulfill(response=got, json={**got.json(), 'available': True, 'recipients': some})
        def people_api(route):
            r = route.request
            if r.method == 'DELETE': deleted.append(r.url.rsplit('/', 1)[1]); return route.fulfill(status=204)
            held.append(route)
        def answer(status, body): held.pop(0).fulfill(status=status, content_type='application/json' if status < 400 else 'application/problem+json', body=json.dumps(body))
        def holding(n):
            for _ in range(40):
                if len(held) == n: return
                page.wait_for_timeout(50)
            raise AssertionError(f'{len(held)} requests held, not {n}')
        new = lambda n: {'id': n, 'name': n, 'email': f'{n.lower()}@example.com', 'state': 'waiting', 'paused': False, 'confirmBy': '2099-01-01T09:00:00+05:30'}
        def fill(name): dialog.get_by_label('Name').fill(name); dialog.get_by_label('Email').fill(f'{name.lower()}@example.com')
        page.route('**/api/v1/me/alerts', four); page.route(url + '/*', people_api); page.route(url, people_api); members(); expect(people).to_have_count(3)
        # Someone else is removed while the first is being asked, and so is the one being asked.
        ask = person('Amma').get_by_role('button', name='Ask Amma again'); ask.focus(); page.keyboard.press('Enter'); holding(1); expect(ask).to_be_focused(); expect(ask).to_be_disabled(); expect(ask).to_have_text('Sending…')
        for name in ('Appa', 'Amma'): person(name).get_by_role('button', name=f'Remove {name}').click(); page.get_by_test_id('confirm-yes').click(); expect(person(name)).to_have_count(0); expect(dialog).to_have_count(0)
        assert deleted == ['r1', 'r0'], deleted
        answer(200, {**some[0], 'confirmBy': '2099-01-01T09:00:00+05:30'}); page.wait_for_timeout(300); expect(person('Amma')).to_have_count(0); expect(toast).not_to_contain_text('emailed')
        # As the API answers when they went meanwhile: not news to whoever removed them.
        person('Nevin').get_by_role('button', name='Pause alerts to Nevin').click(); holding(1); person('Nevin').get_by_role('button', name='Remove Nevin').click(); page.get_by_test_id('confirm-yes').click(); expect(toast).to_have_text('Nevin removed')
        answer(404, {'title': 'No such item', 'status': 404}); page.wait_for_timeout(300); expect(page.get_by_text('another tab')).to_have_count(0)
        del some[:2]; members(); expect(people).to_have_count(1)
        # The keyboard keeps its place.
        pause = person('Nevin').get_by_role('button', name='Pause alerts to Nevin'); pause.focus(); page.keyboard.press('Enter'); holding(1)
        answer(200, {**some[0], 'paused': True, 'state': 'paused'}); expect(person('Nevin').get_by_role('button', name='Resume alerts to Nevin')).to_be_focused()
        # The dialog says it's saving; closed early, it leaves the next one alone, and a failure is still told.
        add = section.get_by_role('button', name='Add someone'); add.click(); fill('First'); save.click(); holding(1); expect(save).to_have_text('Adding…'); expect(save).to_be_disabled(); fits('recipient-saving', dialog)
        page.keyboard.press('Escape'); expect(dialog).to_have_count(0); add.click(); dialog.get_by_label('Name').fill('Second'); answer(201, new('First'))
        expect(person('First')).to_be_visible(); expect(dialog.get_by_label('Name')).to_have_value('Second'); fill('Second'); save.click(); holding(1)
        page.keyboard.press('Escape'); expect(dialog).to_have_count(0); answer(500, {'title': 'Server down', 'status': 500}); expect(toast).to_have_text("Second wasn't added: Server down")
        some[:] = [some[0], new('First'), new('Second'), new('Third')]; members(); expect(people).to_have_count(4)
        add.click(); fill('Fifth'); page.keyboard.press('Enter'); holding(1); answer(201, new('Fifth')); expect(people).to_have_count(5); expect(dialog).to_have_count(0); expect(add).to_be_disabled(); expect(add).to_be_focused()
        page.keyboard.press('Enter'); expect(dialog).to_have_count(0)
        # What went wrong, in words.
        person('Nevin').get_by_role('button', name='Pause alerts to Nevin').click(); holding(1); held.pop(0).abort(); expect(person('Nevin').get_by_role('alert')).to_contain_text("Couldn't reach the server")
        person('First').get_by_role('button', name='Edit First').click(); dialog.get_by_label('Email').fill('a..b@example.com'); save.click(); expect(dialog.get_by_role('alert')).to_have_text(['Enter a valid email address'])
        fill('Firstly'); save.click(); holding(1); answer(404, {'title': 'No such item', 'status': 404}); expect(dialog.get_by_role('alert')).to_contain_text('no longer on your list'); page.keyboard.press('Escape')
        page.unroute('**/api/v1/me/alerts', four); page.unroute(url + '/*', people_api); page.unroute(url, people_api)
    if on_api: check('alerts: while an email is slow to go, nothing else is held up or lost', slow)
    def one_task():
        title = f'Alert task {stamp}' if on_api else 'Finalise reception lunch menu'
        if on_api: made.append(f"/tasks/{api('POST', '/tasks', data={'title': title, 'due': '2027-01-20', 'owners': [api('GET', '/me')['member']['id']]})['id']}")
        def drawer():
            page.goto(BASE + '/tasks'); settle(page); show_list(page); page.get_by_test_id('task-row').filter(has_text=title).first.click()
            d = page.get_by_role('dialog', name='Task detail'); expect(d.get_by_test_id('alert-me')).to_be_visible(); return d, d.get_by_role('combobox', name=re.compile('^Email alert for'))
        d, pick = drawer(); expect(pick).to_have_value('usual'); expect(d.get_by_test_id('alert-me')).to_contain_text('21, 3 and 1 day before, and on the day')
        pick.select_option('off'); expect(pick).to_have_value('off'); pick.select_option('own')
        for name in ('21 days', '3 days', '14 days'): d.get_by_role('button', name=name, exact=True).click()
        fits('task', d.get_by_test_id('alert-me')); page.wait_for_load_state('networkidle'); page.wait_for_timeout(400)
        d, pick = drawer(); expect(pick).to_have_value('own'); expect(d.get_by_role('button', name='14 days')).to_have_attribute('aria-pressed', 'true')
        if on_api:
            assert [i['days'] for i in api('GET', '/me/alerts')['items']] == [[14, 1, 0]]
            down = lambda route: route.fulfill(status=500, content_type='application/problem+json', body='{"title": "Server down", "status": 500}')
            page.route('**/api/v1/me/alerts/items/**', down); pick.select_option('off')
            expect(page.locator('.toast')).to_contain_text('Server down'); expect(pick).to_have_value('own'); page.unroute('**/api/v1/me/alerts/items/**', down)
        for name in ('14 days', '1 day', 'On the day'): d.get_by_role('button', name=name, exact=True).click()
        expect(pick).to_have_value('own'); expect(d).to_contain_text('No days chosen, so no alert'); expect(d.get_by_role('button', name='On the day')).to_be_focused()
        pick.select_option('usual')
        d.get_by_label('Due date').fill('2026-12-01'); expect(d).to_contain_text("This date has passed, so there's no alert"); expect(pick).to_have_count(0)
        d.get_by_label('Due date').fill('2027-01-20'); expect(pick).to_be_visible(); page.wait_for_load_state('networkidle'); page.wait_for_timeout(300)
        if on_api: assert api('GET', '/me/alerts')['items'] == []
    check('alerts: one task takes days of its own, none, or the usual ones again', one_task)
    def popovers(last, other):
        # The last row's opens in view, one at a time, says whose it is, and gives the focus back.
        page.set_viewport_size(DESKTOP); page.evaluate('window.scrollTo(0, 0)'); pop = page.locator('.popover'); bell = lambda n: page.get_by_role('button', name=re.compile(f'^Email alert for {n}'))
        bell(last).click(); expect(pop).to_contain_text(last); page.wait_for_timeout(900)
        box = pop.bounding_box(); assert box['y'] >= 0 and box['y'] + box['height'] <= DESKTOP['height'], box
        bell(other).click(); expect(pop).to_have_count(1); expect(pop).to_contain_text(other); bell(other).click(); expect(pop).to_have_count(0)
        bell(last).focus(); page.keyboard.press('Enter'); page.keyboard.press('Tab'); expect(pop.get_by_role('combobox')).to_be_focused()
        page.keyboard.press('Escape'); expect(pop).to_have_count(0); expect(bell(last)).to_be_focused()
        page.keyboard.press('Enter'); expect(pop).to_have_count(1)
        for _ in range(12):
            page.keyboard.press('Tab')
            if not page.evaluate("!!document.activeElement.closest('.popover')"): break
        expect(pop).to_have_count(0)
    def mock_instalment():
        page.goto(BASE + '/vendors/v4'); settle(page); bells = page.get_by_role('button', name=re.compile('^Email alert for')); assert bells.count() > 1; popovers('Final settlement', 'Booking advance')
        bells.last.click(); pick = page.get_by_role('combobox', name='Email alert for Final settlement'); pick.select_option('own'); fits('instalment', page.get_by_test_id('alert-me'))
        pick.select_option('off'); expect(page.get_by_role('button', name='Email alert for Final settlement, off')).to_be_visible(); page.keyboard.press('Escape'); expect(pick).to_have_count(0)
    def one_instalment():
        v = api('POST', '/vendors', data={'name': f'Alert florist {stamp}', 'category': 'Flowers'}); made.append(f"/vendors/{v['id']}")
        for n, paid in (('Advance', '2026-12-01'), ('Overdue', None), ('Second', None), ('Balance', None)): api('POST', f"/vendors/{v['id']}/payments", data={'instalment': n, 'amount': 40000, 'due': '2026-12-01' if n == 'Overdue' else '2027-01-20', 'paidOn': paid})
        page.goto(BASE + f"/vendors/{v['id']}"); settle(page); bells = page.get_by_role('button', name=re.compile('^Email alert for')); expect(bells).to_have_count(3); popovers('Balance', 'Second')
        bells.first.click(); expect(page.locator('.popover')).to_contain_text('This date has passed'); bells.first.click()
        page.get_by_role('button', name='Email alert for Balance').click(); pick = page.get_by_role('combobox', name='Email alert for Balance'); pick.select_option('own'); fits('instalment', page.get_by_test_id('alert-me'))
        pick.select_option('off'); page.keyboard.press('Escape'); expect(pick).to_have_count(0)
        expect(page.get_by_role('button', name='Email alert for Balance, off')).to_be_visible(); page.wait_for_timeout(700)
        assert [(i['kind'], i['days']) for i in api('GET', '/me/alerts')['items']] == [('vendor_payment', [])]
    check('alerts: an unpaid instalment has a bell of its own', one_instalment if on_api else mock_instalment)
    def leads_there():
        if on_api: api('PUT', '/me/alerts', data={'enabled': False, 'days': {'task': [7, 1], 'vendor_payment': [14, 7, 1], 'function': [7, 1], 'shopping': [7, 1]}})
        else: members(); switch.click(); expect(switch).to_have_attribute('aria-checked', 'false'); page.wait_for_timeout(400)
        page.goto(BASE + '/tasks'); settle(page); show_list(page); page.get_by_test_id('task-row').filter(has_text=f'Alert task {stamp}' if on_api else 'Finalise reception lunch menu').first.click()
        page.get_by_role('dialog', name='Task detail').get_by_role('link', name='Turn them on').click(); page.wait_for_url('**/members#email-alerts'); page.wait_for_timeout(1500)
        top = section.bounding_box()['y']; assert 0 <= top < 300, top
    check('alerts: off, a task links to where they are turned on', leads_there)
    if on_api:
        for path in made: page.request.delete(BASE + '/api/v1' + path)
        api('PUT', '/me/alerts', data={'enabled': False, 'days': {'task': [7, 1], 'vendor_payment': [14, 7, 1], 'function': [7, 1], 'shopping': [7, 1]}})
    def quiet(): bad = [e for e in errors if 'Failed to load resource' not in e]; assert not bad, bad
    check('alerts: no errors', quiet)
    ctx.close()

def names_flow(browser):
    """SMOKE_WORKSPACE=names. The Partners aren't called what the demo couple is, so the screens know them by their API ids:
    every route opens, both are named, each has their own colour, and what is owned or decided by one is theirs."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    me, other = NAMES
    TEAL, PLUM = 'rgb(47, 111, 115)', 'rgb(123, 75, 122)'
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    ids = {m['short']: m['id'] for m in api('GET', '/members')}
    def colour(who, on=None): return (on or page).locator(f'.avatar[title="{who}"]').first.evaluate('e => [getComputedStyle(e).backgroundColor, e.textContent]')
    def routes():
        for r in [r for r in ROUTES if not r.startswith(('/events/', '/vendors/'))]:  # those are the demo's own ids
            errors.clear(); page.goto(BASE + r); settle(page); text = page.locator('body').inner_text()
            assert not errors, (r, errors)
            assert not [w for w in ('Joel', 'Tara', 'Susan', 'Nevin') if re.search(rf'\b{w}\b', text)], (r, 'names the demo couple')
            assert not re.search(r'undefined|NaN', text), r
            assert not [i for i in ids.values() if i in text], (r, 'shows a member id')
    check('names: every route opens, and none names the demo couple', routes)
    def members():
        page.goto(BASE + '/members'); settle(page)
        for who, c in ((me, TEAL), (other, PLUM)): assert colour(who) == [c, who[0]], (who, colour(who))
    check('names: each Partner has their own colour and initial', members)
    def budget():
        made = [api('POST', '/budget/categories', data={'name': f'{who} line', 'budget': n, 'ownerId': ids[who]})['id'] for who, n in ((me, 30000), (other, 50000))]
        try:
            page.goto(BASE + '/budget'); settle(page); page.wait_for_timeout(600)
            for who, n in ((me, '30,000'), (other, '50,000')): expect(page.get_by_test_id(f'part-{ids[who]}')).to_contain_text(n); expect(page.get_by_test_id(f'part-{ids[who]}')).to_contain_text(who)
            expect(page.get_by_role('tablist', name='Whose part').get_by_role('tab')).to_have_text(['Combined', f"{me}'s part", f"{other}'s part"])
            page.goto(BASE + '/budget?view=sheet'); settle(page)
            expect(page.get_by_label(f'Whose budget is {other} line')).to_have_value(ids[other])
            page.get_by_label(f'Whose budget is {me} line').select_option(label=f"{other}'s"); page.wait_for_timeout(1200)
            assert next(c for c in api('GET', '/budget')['categories'] if c['id'] == made[0])['ownerId'] == ids[other]
        finally:
            for c in made: api('DELETE', f'/budget/categories/{c}')
    check('names: budget lines, parts and owners are theirs', budget)
    def tasks():
        t = api('POST', '/tasks', data={'title': 'Named task', 'owners': [ids[other]]})
        page.goto(BASE + '/tasks'); settle(page); card = page.locator('[data-task-card]').filter(has_text='Named task'); expect(card).to_be_visible()
        assert colour(other, card)[0] == PLUM; api('DELETE', f"/tasks/{t['id']}")
    check("names: a task shows its owner's colour", tasks)
    def together():
        page.goto(BASE + '/'); settle(page); expect(page.get_by_test_id('partner-ring')).to_contain_text(other)
        page.goto(BASE + '/goals'); settle(page); expect(page.get_by_role('heading', name=f"{other}'s goals & habits")).to_be_visible()
        page.goto(BASE + '/decisions'); settle(page); page.get_by_role('button', name=re.compile('decision', re.I)).first.click()
        form = page.get_by_role('dialog', name='Decision form')
        for who in NAMES: expect(form.get_by_role('button', name=who, exact=True)).to_be_visible()
    check('names: home, goals and decisions name both', together)
    ctx.close()

def role_flow(browser):
    """SMOKE_WORKSPACE=coordinator|helper. Someone invited in that role opens every route: nothing is asked for that they'd
    be refused, nothing outside docs/access.md shows, and pages that aren't theirs say so. What they may do works."""
    errors, asked, refused = [], [], []
    ctx, page = new_page(browser, DESKTOP, errors)
    page.on('response', lambda r: (asked.append(r.url.split('/api/v1', 1)[1]), refused.append((r.status, r.url)) if r.status >= 400 else None) if '/api/v1/' in r.url else None)
    helper, stamp = AS_ROLE == 'helper', int(time.time())
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    mine = ['/', '/events', '/tasks', '/members', '/settings'] + ([] if helper else ['/guests', '/logistics', '/checkin', '/budget'])
    # Named in the workspace, and never theirs to see: the couple's My space included.
    secrets = ['Secret', 'Swim twice a week', 'Write my vows']
    never = ['/budget', '/vendors', '/documents', '/shopping', '/memories', '/trip', '/decisions', '/me/challenge', '/me/slack', '/me/goals', '/me/habits', '/me/journal', '/me/grooming', '/partner', '/invites'] + (['/guests', '/hotels', '/pickups', '/checkin'] if helper else [])
    # A coordinator's part of the budget: their side's source and its contributions, never the sheet around them.
    theirs = () if helper else ('/budget/sources', '/budget/contributions')
    def outside(): return [a for a in asked if not a.startswith(theirs) and any(a == n or a.startswith((n + '/', n + '?')) for n in never)]
    fns = api('GET', '/functions')
    def visit(route, width):
        errors.clear(); asked.clear(); refused.clear(); page.goto(BASE + route); settle(page); page.wait_for_timeout(300)
        text = page.locator('body').inner_text(); main = page.locator('.main').inner_text()
        assert len(main.strip()) > 40, f'blank page: {main!r}'
        assert not refused, refused; assert not errors, errors
        assert not outside(), outside()
        assert not [x for x in secrets if x in text], [x for x in secrets if x in text]
        assert not re.search(r'undefined|NaN|null', main), main[:300]
        assert page.get_by_test_id('load-failed').count() == 0 and page.locator('.toast').count() == 0, main[:200]
        assert '/onboarding' not in page.url, page.url
        assert (page.get_by_test_id('not-yours').count() == 0) == (route in mine or route in ('/onboarding', '/assistant') or route.startswith('/events/')), f'{route}: {main[:160]}'
        h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert h <= 2, f'{width}px: overflow {h}px'
    routes = [r for r in ROUTES if not r.startswith(('/events/', '/vendors/'))] + ['/vendors/anything'] + [f"/events/{f['id']}{end}" for f in fns for end in ('', '/programme')]
    for size in (DESKTOP, MOBILE, {'width': 360, 'height': 844}):
        def everywhere(size=size):
            page.set_viewport_size(size); wrong = []
            for route in routes:
                try: visit(route, size['width'])
                except Exception as e: wrong.append(f'{route}: {str(e)[:200]}')
                if route in ('/', '/events', '/tasks', '/guests', '/budget', '/members'):
                    page.screenshot(path=str(SHOTS / f"{AS_ROLE}-{size['width']}{route.replace('/', '-').rstrip('-')}.png"), full_page=True)
            for w in wrong: print('        ', w)
            assert not wrong, wrong
        check(f"{AS_ROLE} {size['width']}: every route is safe", everywhere)
    page.set_viewport_size(DESKTOP)
    def menus():
        page.goto(BASE + '/'); settle(page)
        shown = page.locator('.sidebar [data-module]').evaluate_all('xs => xs.map(x => x.dataset.module)')
        want = ['Home', 'Events', 'Tasks'] + ([] if helper else ['Contributions', 'Guests', 'Guest logistics']) + ['Members & settings']
        assert shown == want, shown; expect(page.get_by_test_id('space-my')).to_have_count(0)
        page.set_viewport_size(MOBILE); expect(page.locator('.tabbar').get_by_role('link', name='Challenge')).to_have_count(0)
        page.get_by_role('button', name='More').click()
        more = page.get_by_role('dialog', name='More').locator('[data-module]').evaluate_all('xs => xs.map(x => x.dataset.module)'); assert more == want, more
        page.set_viewport_size(DESKTOP); page.goto(BASE + '/'); settle(page)
        if helper: expect(page.get_by_role('button', name='Quick add', exact=True)).to_have_count(0)
        else:
            page.get_by_role('button', name='Quick add', exact=True).click(); assert page.get_by_role('menuitem').all_inner_texts() == ['Task', 'Guest']
        for route in ('/', '/events', f"/events/{fns[0]['id']}"):
            page.goto(BASE + route); settle(page)
            assert page.get_by_role('button', name=re.compile('^(Event|Add event|Add function|Mark as The wedding|Expense|Memory|Note)$')).count() == 0, f'{route} offers what only the couple do here'
            edits = page.get_by_role('button', name=re.compile('^(Edit function|Add a slot)$')); expect(edits).to_have_count(2 if route.startswith('/events/') and not helper else 0)
    check(f'{AS_ROLE}: only their pages and actions are offered', menus)
    def tasks():
        page.goto(BASE + '/tasks'); settle(page); show_list(page); refused.clear()
        shown = page.get_by_test_id('task-row').all_inner_texts(); assert len(shown) == (1 if helper else 2), shown
        row = page.get_by_test_id('task-row').filter(has_text='Collect the flowers'); row.click()
        d = page.get_by_role('dialog', name='Task detail'); expect(d).to_be_visible()
        if helper:
            for name in ('Add a subtask', 'Due date', 'Task title'): assert d.get_by_label(name).count() == 0, name
            expect(d.get_by_role('button', name='Delete task')).to_have_count(0); expect(page.get_by_label('New task title')).to_have_count(0); expect(page.get_by_role('button', name='Add to plan')).to_have_count(0)
        d.get_by_label('Write a comment').fill('On it'); d.get_by_role('button', name='Post').click(); expect(d).to_contain_text('On it')
        d.get_by_role('button', name='Mark done').click(); expect(d.get_by_role('button', name='Reopen task')).to_be_visible(); page.wait_for_load_state('networkidle'); page.wait_for_timeout(700)
        assert next(t for t in api('GET', '/tasks') if t['title'] == 'Collect the flowers')['status'] == 'done'; assert not refused, refused
    check(f'{AS_ROLE}: their tasks work', tasks)
    def board():
        page.goto(BASE + '/tasks'); settle(page); refused.clear()
        expect(page.get_by_test_id('board')).to_be_visible(); expect(page.get_by_role('button', name=re.compile('^Add task to '))).to_have_count(0 if helper else 3)
        card = page.locator('[data-task-card]').filter(has_text='Collect the flowers'); expect(card).to_have_attribute('data-status', 'done')
        card.get_by_role('button', name='Move Collect the flowers').click(); card.get_by_role('button', name='Doing', exact=True).click()
        expect(page.locator('.toast')).to_have_text('Moved to Doing'); expect(card).to_have_attribute('data-status', 'doing')
        assert next(t for t in api('GET', '/tasks') if t['title'] == 'Collect the flowers')['status'] == 'doing'; assert not refused, refused
        if not helper:
            page.get_by_role('button', name='Add task to Doing').click(); box = page.get_by_label('Task to add to Doing'); box.fill(f'Board {stamp}'); box.press('Enter')
            expect(page.get_by_test_id('task-col-doing')).to_contain_text(f'Board {stamp}'); assert not refused, refused
    check(f'{AS_ROLE}: moves their tasks on the board' + ('' if helper else ', and adds one'), board)
    def adds_tasks():
        page.goto(BASE + '/tasks'); settle(page); show_list(page); refused.clear(); before = len(api('GET', '/tasks'))
        page.get_by_label('New task title').fill(f'Role task {stamp}'); page.get_by_role('button', name='Add', exact=True).last.click(); expect(page.get_by_test_id('task-row').filter(has_text=f'Role task {stamp}')).to_have_count(1)
        page.get_by_role('button', name='Quick add', exact=True).click(); page.get_by_role('menuitem', name='Task').click()
        dlg = page.get_by_role('dialog', name='Quick add · Task'); dlg.get_by_label('Title').fill(f'Role quick {stamp}'); dlg.get_by_role('button', name='Add task').click(); expect(dlg).to_have_count(0)
        page.get_by_role('button', name='Add to plan').first.click(); expect(page.locator('.toast')).to_contain_text(re.compile(r'^\d+ tasks added'))
        page.reload(); settle(page); show_list(page); expect(page.get_by_test_id('task-row').filter(has_text='Role ')).to_have_count(2)
        assert len(api('GET', '/tasks')) > before + 2, 'the starter tasks were not saved'; assert not refused, refused
    if not helper: check('coordinator: adds tasks three ways', adds_tasks)
    def feed():
        page.goto(BASE + '/events'); settle(page); refused.clear()
        page.get_by_role('button', name='Subscribe to calendar').click(); expect(page.get_by_role('dialog')).to_be_visible(); page.wait_for_load_state('networkidle')
        page.screenshot(path=str(SHOTS / f'{AS_ROLE}-feed.png')); assert not refused, refused
    check(f'{AS_ROLE}: may open their calendar feed', feed)
    def guests():
        page.goto(BASE + '/'); settle(page); refused.clear()
        page.get_by_role('button', name='Quick add', exact=True).click(); page.get_by_role('menuitem', name='Guest').click()
        dlg = page.get_by_role('dialog', name='Quick add · Guest'); dlg.get_by_label('Title').fill(f'Role guest {stamp}'); dlg.get_by_role('button', name='Add guest').click(); expect(dlg).to_have_count(0)
        page.goto(BASE + '/guests'); settle(page); expect(page.get_by_test_id('guest-row')).to_have_count(2)
        page.get_by_test_id('add-guest').click(); d = page.get_by_role('dialog', name='Guest detail')
        assert d.get_by_label('Side', exact=True).locator('option').all_inner_texts() == ["Bride's side"]; page.keyboard.press('Escape')
        page.goto(BASE + '/logistics'); settle(page); expect(page.get_by_role('button', name='Add a hotel')).to_have_count(0)
        assert not refused, refused
    if not helper: check('coordinator: adds guests to their own side only', guests)
    def alerts():
        page.goto(BASE + '/members'); settle(page); refused.clear(); section = page.get_by_test_id('email-alerts')
        assert section.locator('[data-testid^=alert-kind-] b').all_inner_texts() == ['Tasks', 'Functions'], section.inner_text()
        section.get_by_role('switch').click(); expect(page.locator('.toast')).to_have_text('Email alerts are on')
        expect(section).to_contain_text('It goes only to you'); expect(section.get_by_test_id('alert-recipients')).to_have_count(0)
        assert api('GET', '/me/alerts')['enabled'] and not refused, refused
    check(f'{AS_ROLE}: chooses email alerts about tasks and functions only', alerts)
    fid = fns[0]['id']  # the one in their scope; the others they only see named
    def saved(text): expect(page.locator('.toast')).to_have_text(text)
    def edits_function():
        page.goto(BASE + f'/events/{fid}'); settle(page); refused.clear(); asked.clear()
        page.get_by_test_id('edit-function').click(); d = page.get_by_role('dialog', name='Edit function'); expect(d).to_be_visible()
        expect(d.get_by_role('button', name='Delete')).to_have_count(0)
        d.get_by_label('Function description').fill(f'Role words {stamp}'); d.get_by_label('Function venue').fill(f'Role hall {stamp}'); d.get_by_test_id('save-function').click(); saved('Function saved')
        page.reload(); settle(page); expect(page.locator('.main')).to_contain_text(f'Role hall {stamp}')
        f = api('GET', f'/functions/{fid}'); assert (f['venue'], f['subtitle'], f['name']) == (f'Role hall {stamp}', f'Role words {stamp}', fns[0]['name']), f
        other = next(f['id'] for f in fns[1:]); page.goto(BASE + f'/events/{other}'); settle(page)
        expect(page.get_by_role('heading', name='Function not found')).to_be_visible(); expect(page.get_by_test_id('edit-function')).to_have_count(0)
        assert not refused, refused; assert not outside(), outside()
    def edits_run_sheet():
        page.goto(BASE + f'/events/{fid}'); settle(page); refused.clear(); asked.clear()
        def sheet(): return [(r['segment'], r['status']) for r in api('GET', f'/functions/{fid}/run-sheet')]
        before = sheet()
        for what in ('Role first', 'Role second'):
            page.get_by_test_id('add-slot').click(); d = page.get_by_role('dialog', name='Add a slot'); d.get_by_label('Segment').fill(what); d.get_by_label('Slot time').fill('23:50')
            d.get_by_test_id('save-slot').click(); saved('Slot added'); expect(d).to_have_count(0)
        page.get_by_role('button', name='Move Role second up').click(); expect(page.get_by_test_id('slot').filter(has_text='Role ').first).to_contain_text('Role second'); page.wait_for_load_state('networkidle')
        page.get_by_role('button', name='Edit Role first').click(); d = page.get_by_role('dialog', name='Edit slot'); d.get_by_label('Slot status').select_option(label='Confirmed'); d.get_by_label('Slot owner').select_option(label='Rosamma'); d.get_by_test_id('save-slot').click(); saved('Slot saved')
        page.reload(); settle(page); expect(page.get_by_test_id('slot').filter(has_text='Role first')).to_contain_text('confirmed')
        assert sheet() == before + [('Role second', 'draft'), ('Role first', 'confirmed')], sheet()
        page.get_by_role('button', name='Delete Role second').click(); page.get_by_role('dialog').get_by_role('button', name='Delete').click(); saved('Slot deleted')
        page.reload(); settle(page); expect(page.get_by_test_id('slot').filter(has_text='Role second')).to_have_count(0); assert sheet() == before + [('Role first', 'confirmed')], sheet()
        assert not refused, refused; assert not outside(), outside()
    def source_page():
        page.goto(BASE + '/'); settle(page); refused.clear(); asked.clear(); page.locator('.sidebar [data-module="Contributions"]').click(); settle(page)
        expect(page.get_by_role('heading', level=1)).to_have_text('Contributions'); row = page.get_by_test_id('source-row'); expect(row).to_have_count(1)
        expect(row).to_contain_text("Bride's family"); expect(row.get_by_test_id('source-paid')).to_have_text('₹25,000')
        for name in (re.compile('^Add source$'), re.compile('^Remove source'), re.compile('^Move ')): expect(page.get_by_role('button', name=name)).to_have_count(0)
        for part in ('budget-sheet', 'budget-targets', 'formula-bar', 'budget-headline', 'panel-lines'): expect(page.get_by_test_id(part)).to_have_count(0)
        pledge = page.get_by_label("Pledged by Bride's family"); pledge.fill('300000'); pledge.press('Enter')  # records a contribution
        expect(row.get_by_test_id('source-pledged')).to_have_text('₹3,00,000')  # the server's figure, read again after the write
        pledge.fill('350000'); pledge.press('Enter'); expect(row.get_by_test_id('source-pledged')).to_have_text('₹3,50,000')
        page.get_by_role('button', name="Rename source Bride's family").click(); page.get_by_label("New name for Bride's family").fill("Rosamma's side"); page.get_by_role('button', name='Save', exact=True).click()
        expect(row).to_contain_text("Rosamma's side"); page.wait_for_load_state('networkidle')
        page.reload(); settle(page); expect(row).to_contain_text("Rosamma's side"); expect(row).to_contain_text('₹25,000 paid of ₹3,50,000 pledged')
        mine = api('GET', '/budget/sources'); assert [(s['name'], s['totals']) for s in mine] == [("Rosamma's side", {'pledged': 350000, 'paid': 25000})], mine
        assert [c['amount'] for c in api('GET', '/budget/contributions')] == [350000]
        assert not refused, refused; assert not outside(), outside()
        # A name one of the couple's other sources has: refused by the server, said, and put back.
        page.get_by_role('button', name="Rename source Rosamma's side").click(); page.get_by_label("New name for Rosamma's side").fill('Secret Couple'); page.get_by_role('button', name='Save', exact=True).click()
        expect(page.locator('.toast')).to_contain_text('already a source called'); expect(row).to_contain_text("Rosamma's side")
        assert [s for s, _ in refused] == [409], refused; errors.clear()
        page.screenshot(path=str(SHOTS / 'coordinator-contributions.png'))
    def scopes():
        # Other scopes than the one invited here, played over /me: both sides may be put in order past the sources they can't see; no family side, no page.
        sides, moved = [], []
        def me(r):
            res = r.fetch(); body = res.json(); body['member']['scope']['sides'] = sides; r.fulfill(response=res, json=body)
        two = [{'id': 'b', 'name': 'Bride side', 'side': 'bride', 'position': 1, 'totals': {'pledged': 0, 'paid': 0}}, {'id': 'g', 'name': 'Groom side', 'side': 'groom', 'position': 4, 'totals': {'pledged': 0, 'paid': 0}}]
        def sources(r):
            if r.request.method == 'GET': return r.fulfill(json=sorted(two, key=lambda s: s['position']))
            sid, to = r.request.url.rsplit('/', 1)[1], r.request.post_data_json['position']; moved.append((sid, to))
            for s in two: s['position'] = to if s['id'] == sid else to - 1
            r.fulfill(json=next(s for s in two if s['id'] == sid))
        page.route('**/api/v1/me', me); page.route('**/api/v1/budget/sources**', sources)
        try:
            sides[:] = ['bride', 'groom']; page.goto(BASE + '/budget'); settle(page); expect(page.get_by_test_id('source-row')).to_have_count(2)
            page.get_by_role('button', name='Move Groom side up').click(); expect(page.get_by_test_id('source-row').first).to_contain_text('Groom side'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(300)
            assert moved == [('b', 4)], moved; expect(page.get_by_test_id('source-row').first).to_contain_text('Groom side')
            for none in ([], ['friends']):
                sides[:] = none; page.goto(BASE + '/budget'); settle(page); expect(page.get_by_test_id('not-yours')).to_be_visible(); expect(page.locator('.sidebar [data-module="Contributions"]')).to_have_count(0)
        finally: page.unroute('**/api/v1/me'); page.unroute('**/api/v1/budget/sources**')
    if not helper:
        check('coordinator: edits their function, never deletes it, and no other', edits_function)
        check("coordinator: builds their function's run-sheet", edits_run_sheet)
        check("coordinator: manages their side's source, never the budget", source_page)
        check('coordinator: sources follow the sides in their scope', scopes)
    ctx.close()

def planning_flow(browser):
    """Both modes. Tasks belong to whoever adds them and unowned ones show on Home (#57); no page shows the mock couple's
    content in api mode, even to a couple with other names (#46); a partner builds, reorders and prints a run-sheet
    (#54). Leaves nothing behind in api mode."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp, on_api = int(time.time()), DATA_SOURCE == 'api'
    made, tasks_before = [], set()
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def goto(path):
        page.goto(BASE + path); settle(page); page.wait_for_timeout(500)
    def week(i): return page.locator('section', has=page.get_by_role('heading', name='This week')).locator('.cols > div').nth(i)
    def owners():
        title, loose = f'Own task {stamp}', f'Loose task {stamp}'
        goto('/tasks'); show_list(page); page.get_by_label('New task title').fill(title); page.get_by_label('New task title').press('Enter')
        page.get_by_test_id('task-row').filter(has_text=title).first.click()
        due = page.evaluate("new Date(Date.now() + 2 * 864e5).toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'})") if on_api else '2026-12-10'
        page.get_by_label('Due date').fill(due); page.wait_for_timeout(1200)
        if on_api:
            me = api('GET', '/me')['member']['id']
            got = next(t for t in api('GET', '/tasks') if t['title'] == title)['owners']; assert got == [me], (got, me)
            api('POST', '/tasks', data={'title': loose, 'due': due})
        goto('/'); expect(week(0)).to_contain_text(title); expect(week(2)).not_to_contain_text(title)
        if on_api: expect(week(2)).to_contain_text(loose)
    def starters():
        sent = []
        def second_fails(r):
            if r.request.method != 'POST': return r.continue_()
            sent.append(1)
            return r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if len(sent) == 2 else r.continue_()
        page.route('**/api/v1/tasks', second_fails)
        goto('/tasks'); page.get_by_role('button', name='Add to plan').last.click()
        expect(page.locator('.toast')).to_contain_text('2 of 3 tasks added')
        page.unroute('**/api/v1/tasks')
        goto('/tasks'); page.get_by_role('button', name='Add to plan').last.click(); expect(page.locator('.toast')).to_have_text('3 tasks added')
    PHRASES = ['Readiness ·', 'days together', 'lost quiz', 'Kozhikode', 'Hampi', 'On this day', 'pre-marriage course in December',
               'on 13 February', "Tara's family side", '(Susan)', 'Madhuram Vaikkal', '(mock)']
    def own_content():
        def renamed(r):
            res = r.fetch(); names = {'Joel': 'Arun', 'Tara': 'Divya'}
            r.fulfill(response=res, json=[{**m, 'name': names.get(m['name'], m['name']), 'short': names.get(m['name'], m['name']), 'initials': 'X'} for m in res.json()])
        made.append(f"/memories/{api('POST', '/memories', data={'title': f'Met {stamp}', 'date': '2021-05'})['id']}")
        for status in ('booked', 'quote'): made.append(f"/vendors/{api('POST', '/vendors', data={'name': f'{status} {stamp}', 'category': f'Type {stamp}', 'status': status})['id']}")
        types = {v['category'] for v in api('GET', '/vendors') if v['status'] != 'rejected'}; booked = {v['category'] for v in api('GET', '/vendors') if v['status'] == 'booked'}
        page.route('**/api/v1/members', renamed)
        try:
            for path in ('/', '/events', '/tasks', '/guests', '/journey', '/honeymoon', '/grooming', f"/events/{made[0].split('/')[-1]}"):
                goto(path)
                if path == '/guests':
                    page.get_by_label('View as Family coordinator').check(); expect(page.get_by_test_id('coord-banner')).to_contain_text("bride's side")
                text = page.locator('body').inner_text()
                for w in PHRASES + ['Joel', 'Tara']: assert w not in text, (path, w)
                if path == '/':
                    done, of = (len([t for t in api('GET', '/tasks') if t['status'] == 'done']), len(api('GET', '/tasks')))
                    expect(page.get_by_test_id('readiness')).to_contain_text(f'{done} of {of} tasks done'); expect(page.get_by_test_id('readiness')).to_contain_text(f'{len(booked)} of {len(types)}'); assert '% this week' not in text, 'an invented trend'
                    page.get_by_test_id('readiness').scroll_into_view_if_needed(); page.wait_for_timeout(1000); page.screenshot(path=str(SHOTS / 'planning-home.png'))
                if path == '/journey': expect(page.get_by_role('heading', level=1)).to_have_text(re.compile(r'^\d+ memor(y|ies) so far$')); page.screenshot(path=str(SHOTS / 'planning-journey.png'))
            expect(page.get_by_test_id('runsheet')).to_contain_text('Arun')
        finally: page.unroute('**/api/v1/members')
    fid = 'madhuram'
    def slot(text): return page.get_by_test_id('slot').filter(has_text=text)
    def order(): return [t.split('\n')[0] for t in page.locator('[data-testid=slot] .what').all_inner_texts()]
    def fill(what, at='', owner=None, other=None, note=None, status=None):
        dlg = page.get_by_role('dialog')
        dlg.get_by_label('Segment').fill(what); dlg.get_by_label('Slot time').fill(at)
        if owner is not None: dlg.get_by_label('Slot owner').select_option(label=owner)
        if other is not None: dlg.get_by_label("Owner's name").fill(other)
        if note is not None: dlg.get_by_label('Slot notes').fill(note)
        if status is not None: dlg.get_by_label('Slot status').select_option(label=status)
    def save(said):
        page.get_by_test_id('save-slot').click(); expect(page.locator('.toast')).to_have_text(said); expect(page.get_by_role('dialog')).to_have_count(0)
    def add(what, at='', **kw): page.get_by_test_id('add-slot').click(); fill(what, at, **kw); save('Slot added')
    def build():
        goto(f'/events/{fid}'); expect(page.get_by_test_id('print-programme')).to_have_count(0)
        page.get_by_test_id('add-slot').click(); page.get_by_test_id('save-slot').click()
        expect(page.get_by_role('dialog').get_by_role('alert')).to_be_visible(); page.get_by_role('button', name='Cancel').click()
        add('Dinner', '19:30', owner='Someone else', other='The caterer', note='Veg counter first'); add('Blessing', '18:30', owner='Joel', status='Confirmed')
        add('Send-off'); add('Toast', '19:30'); add('Music', '19:30')
        want = ['Blessing', 'Dinner', 'Toast', 'Music', 'Send-off']; assert order() == want, order()
        expect(slot('Dinner')).to_contain_text('7:30 PM'); expect(slot('Dinner')).to_contain_text('The caterer'); expect(slot('Blessing')).to_contain_text('Joel')
        page.get_by_label('Move Music up').click(); expect(page.locator('[data-testid=slot] .what').nth(2)).to_contain_text('Music')
        page.get_by_label('Move Music up').click(); expect(page.locator('[data-testid=slot] .what').nth(1)).to_contain_text('Music')
        expect(page.get_by_label('Move Blessing up')).to_have_count(0)
        goto(f'/events/{fid}'); assert order() == ['Blessing', 'Music', 'Dinner', 'Toast', 'Send-off'], order()
        page.screenshot(path=str(SHOTS / f'planning-runsheet-{DATA_SOURCE}.png'))
    def change():
        # A member's slot becomes someone else's, and the other way round; a new time moves it.
        page.get_by_label('Edit Blessing').click(); fill('Blessing', '18:30', owner='Someone else', other='The priest'); save('Slot saved')
        page.get_by_label('Edit Dinner').click(); expect(page.get_by_label("Owner's name")).to_have_value('The caterer')
        fill('Late dinner', '20:15', owner='Joel'); save('Slot saved')
        page.get_by_label('Delete Toast').click(); page.get_by_test_id('confirm-yes').click(); expect(page.locator('.toast')).to_have_text('Slot deleted')
        goto(f'/events/{fid}'); assert order() == ['Blessing', 'Music', 'Late dinner', 'Send-off'], order()
        expect(slot('Blessing')).to_contain_text('The priest'); expect(slot('Late dinner')).to_contain_text('Joel'); expect(slot('Late dinner')).to_contain_text('Veg counter first')
    def failed():
        page.route('**/api/v1/**', lambda r: r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if r.request.method != 'GET' else r.continue_())
        page.get_by_test_id('add-slot').click(); fill('Keep me', '21:00'); page.get_by_test_id('save-slot').click()
        expect(page.locator('.toast')).to_contain_text("Couldn't save"); expect(page.get_by_label('Segment')).to_have_value('Keep me')
        page.get_by_role('button', name='Cancel').click(); expect(slot('Keep me')).to_have_count(0)
        expect(page.locator('.toast')).to_have_count(0); page.get_by_label('Delete Music').click(); page.get_by_test_id('confirm-yes').click()
        expect(page.locator('.toast')).to_contain_text("Couldn't save"); expect(slot('Music')).to_have_count(1)
        page.unroute('**/api/v1/**')
    def printed():
        page.get_by_test_id('print-programme').click(); page.wait_for_url('**/programme')
        rows = page.get_by_test_id('programme').locator('.p-row'); expect(rows).to_have_count(4)
        assert [t.split('\n')[0] for t in rows.all_inner_texts()][:3] == ['6:30 PM', '7:30 PM', '8:15 PM'], rows.all_inner_texts()
        if on_api: expect(page.get_by_test_id('programme')).not_to_contain_text('Dress code')
        page.wait_for_timeout(500); page.screenshot(path=str(SHOTS / f'planning-programme-{DATA_SOURCE}.png'), full_page=True)
    def narrow():
        for width in (390, 360):
            page.set_viewport_size({'width': width, 'height': 844}); goto(f'/events/{fid}')
            assert page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 0, width
            for b in page.get_by_test_id('runsheet').get_by_role('button').all():
                box = b.bounding_box(); assert box['x'] >= 0 and box['x'] + box['width'] <= width, (width, box)
            page.get_by_test_id('runsheet').scroll_into_view_if_needed(); page.screenshot(path=str(SHOTS / f'planning-runsheet-{width}.png'), full_page=True)
            page.get_by_label('Edit Late dinner').click(); page.wait_for_timeout(300); page.screenshot(path=str(SHOTS / f'planning-slot-form-{width}.png'))
            page.get_by_role('button', name='Cancel').click()
        page.set_viewport_size(DESKTOP)
    def sample():  # mock mode: the sample's "1:15 PM" times sort with ones picked in the form
        goto('/events/reception'); add('Speeches', '13:20'); assert order()[1:4] == ['Cake cutting and toast', 'Speeches', 'Wedding lunch (sadya-style + biryani)'], order()
    try:
        if on_api:
            tasks_before = {t['id'] for t in api('GET', '/tasks')}
            fid = api('POST', '/functions', data={'name': f'Slots {stamp}', 'date': '2027-02-21', 'time': '18:00'})['id']; made.append(f'/functions/{fid}')
        check('planning: a task belongs to whoever adds it, and unowned ones show in This week (#57)', owners)
        if on_api: check('planning: the starter checklist says how many tasks were saved (#57)', starters)
        check('planning: a run-sheet is built and reordered, and keeps its order (#54)', build)
        check('planning: slots are edited and deleted (#54)', change)
        if on_api:
            check('planning: a failed slot save keeps the form, and a failed delete keeps the slot (#54)', failed)
            errors[:] = [e for e in errors if '500' not in e]  # the failures made above
        else: check('planning: new slots sort among the sample ones (#54)', sample)
        if not on_api: goto(f'/events/{fid}')
        check('planning: the order of service prints those slots (#54)', printed)
        check('planning: every run-sheet control is on screen at 390 and 360 wide (#54)', narrow)
        if on_api: check("planning: a couple with other names sees none of the mock couple's content (#46)", own_content)
    finally:
        if on_api:
            for path in made: api('DELETE', path)
            for t in api('GET', '/tasks'):
                if t['id'] not in tasks_before: api('DELETE', f"/tasks/{t['id']}")
    assert not errors, errors
    ctx.close()

def form_errors_flow(browser):
    """Both modes. Forms check dates, links, names and titles before sending and say what's wrong beside the field; "5:00 PM"
    is a time and bali.com a link; a cleared task title is never saved (#53). In api mode, an error the API finds names
    its field, and a save that fails keeps the form and what was typed. Leaves nothing behind in api mode."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp, on_api = int(time.time()), DATA_SOURCE == 'api'
    made, sent = [], []
    name = lambda what: f'Form {what} {stamp}'
    page.on('request', lambda q: sent.append((q.method, q.url.split('/api/v1')[1], q.post_data)) if '/api/v1/' in q.url and q.method != 'GET' else None)
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def make(path, **data):
        got = api('POST', path, data=data); made.append(f"{path}/{got['id']}"); return got['id']
    def goto(path):
        page.goto(BASE + path); settle(page); page.wait_for_timeout(500); sent.clear()
    def alert(box, text): expect(box.get_by_role('alert')).to_have_text(re.compile(text))
    def said(text): expect(page.locator('.toast', has_text=text)).to_be_visible()
    def quiet(): expect(page.locator('.toast')).to_have_count(0, timeout=8000)
    def shots(what):
        page.screenshot(path=str(SHOTS / f'form-{what}.png'))
        page.set_viewport_size(MOBILE); page.get_by_role('alert').first.evaluate("e => e.scrollIntoView({block: 'center'})"); page.wait_for_timeout(300)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{what} scrolls sideways at 390'
        page.screenshot(path=str(SHOTS / f'mobile-form-{what}.png')); page.set_viewport_size(DESKTOP)
    def one(path, title, key='title'):
        got = [x for x in api('GET', path) if x[key] == title]; assert len(got) == 1, (path, title, got); return got[0]
    def fails(path, status=500, **problem):
        """The next writes to `path` are refused; the page shows the title given, or "Server down"."""
        body = json.dumps({'title': 'Server down', 'status': status, **problem})
        page.route('**/api/v1' + path, lambda r: r.continue_() if r.request.method == 'GET' else r.fulfill(status=status, content_type='application/problem+json', body=body))
    def works(path): page.unroute('**/api/v1' + path)

    def appointment():
        goto('/grooming'); page.get_by_test_id('add-appointment').click(); dlg = page.get_by_role('dialog', name='Appointment')
        dlg.get_by_label('Appointment title').fill(name('visit')); dlg.get_by_label('Appointment time').fill('17:00')
        if on_api:
            fails('/me/grooming'); page.get_by_test_id('save-appointment').click(); said('Server down')
            expect(dlg.get_by_label('Appointment title')).to_have_value(name('visit')); works('/me/grooming')
        page.get_by_test_id('save-appointment').click(); expect(dlg).to_have_count(0); said('Appointment saved')
        expect(page.get_by_test_id('appointments').locator('.row', has_text=name('visit'))).to_contain_text('5:00 PM')
        if on_api: assert one('/me/grooming', name('visit'))['time'] == '17:00', api('GET', '/me/grooming')
    def event():
        goto('/events')
        page.get_by_role('button', name='Add event').first.click(); box = page.get_by_test_id('event-editor'); day = box.get_by_label('Event date').input_value()
        box.get_by_label('Event title').fill(name('event')); box.get_by_label('Event time').fill('5:00 PM'); box.get_by_label('Event date').fill('')
        box.get_by_role('button', name='Save').click(); alert(box, 'Pick a date'); assert not sent, sent
        shots('event'); box.get_by_label('Event date').fill(day)
        box.get_by_label('Event time').fill('25:00'); box.get_by_role('button', name='Save').click(); alert(box, 'a time'); assert not sent, sent
        box.get_by_label('Event time').fill('5:00 PM')
        if on_api:
            fails('/events'); box.get_by_role('button', name='Save').click(); said('Server down')
            expect(box.get_by_label('Event title')).to_have_value(name('event')); works('/events')
        box.get_by_role('button', name='Save').click(); expect(box).to_have_count(0)
        row = page.locator('button.row', has_text=name('event')); expect(row).to_have_count(1); expect(row).to_contain_text('5:00 PM')
        if on_api:
            assert one(f'/calendar?from={day}&to={day}', name('event'))['time'] == '17:00', 'the time was kept as words'
            # Moved to another day, the event would leave the list its form is in: the form must outlast a failed save.
            goto('/events'); row.click(); later = day[:8] + ('10' if day[8:] != '10' else '11')
            box.get_by_label('Event title').fill(name('event') + ' moved'); box.get_by_label('Event date').fill(later)
            fails('/events/*'); box.get_by_role('button', name='Save').click(); said('Server down'); page.wait_for_timeout(1000)
            expect(box.get_by_label('Event title')).to_have_value(name('event') + ' moved'); expect(box.get_by_label('Event date')).to_have_value(later); works('/events/*')
            box.get_by_role('button', name='Save').click(); expect(box).to_have_count(0); one(f'/calendar?from={later}&to={later}', name('event') + ' moved')
            made.append(f"/events/{one(f'/calendar?from={later}&to={later}', name('event') + ' moved')['id']}")
    def trip_day():
        goto('/honeymoon'); page.get_by_test_id('add-day').click(); dlg = page.get_by_role('dialog', name='Add a day')
        dlg.get_by_label('Day title').fill(name('day')); dlg.get_by_label('Day date').fill('')
        page.get_by_test_id('save-day').click(); alert(dlg, 'Pick a date'); assert not sent, sent
        shots('day'); dlg.get_by_label('Day date').fill('2027-02-06')
        if on_api:
            fails('/trip/days'); page.get_by_test_id('save-day').click(); said('Server down')
            expect(dlg.get_by_label('Day title')).to_have_value(name('day')); works('/trip/days')
        page.get_by_test_id('save-day').click(); expect(dlg).to_have_count(0)
        expect(page.get_by_test_id('trip-day').filter(has_text=name('day'))).to_have_count(1)
        page.get_by_test_id('edit-trip-plan').click(); dlg = page.get_by_role('dialog', name='Dates and budget'); sent.clear()
        dlg.get_by_label('Trip from').fill('2027-02-09'); dlg.get_by_label('Trip to').fill('2027-02-03'); dlg.get_by_label('Trip budget').fill('lots')
        page.get_by_test_id('save-trip-plan').click(); expect(dlg.get_by_role('alert')).to_have_count(2); assert not sent, sent
        dlg.get_by_role('button', name='Cancel').click()
    def link():
        goto('/honeymoon'); page.get_by_test_id('add-research').click(); dlg = page.get_by_role('dialog', name='Research form')
        dlg.get_by_label('Idea title').fill(name('idea'))
        for bad in ('javascript:alert(1)', 'data:text/html,hi', 'not a link'):
            dlg.get_by_label('Link').fill(bad); page.get_by_test_id('save-research').click(); alert(dlg, 'web address'); assert not sent, sent
        shots('link'); dlg.get_by_label('Link').fill('bali.example.com')
        if on_api:
            fails('/trip/research'); page.get_by_test_id('save-research').click(); said('Server down')
            expect(dlg.get_by_label('Idea title')).to_have_value(name('idea')); works('/trip/research')
        page.get_by_test_id('save-research').click(); expect(dlg).to_have_count(0)
        expect(page.get_by_test_id('research-item').filter(has_text=name('idea')).get_by_test_id('research-link')).to_have_attribute('href', 'https://bali.example.com')
    def milestone():
        goto('/goals'); page.get_by_test_id('add-goal').click(); dlg = page.get_by_role('dialog', name='Add a goal')
        dlg.get_by_label('Goal title').fill(name('goal')); dlg.get_by_role('button', name='Add milestone').click()
        expect(dlg.get_by_role('alert')).to_have_count(0)
        page.get_by_test_id('save-goal').click(); alert(dlg, 'Name this milestone'); assert not sent, sent
        dlg.get_by_role('alert').scroll_into_view_if_needed(); shots('milestone')
        dlg.get_by_label('Milestone 1 label').fill('Halfway'); page.get_by_test_id('save-goal').click(); expect(dlg).to_have_count(0)
        expect(page.get_by_test_id('goal-row').filter(has_text=name('goal'))).to_contain_text('Halfway')
    def amounts():
        """What a vendor, a purchase and a trip idea cost, as people write it: "3.8L" was saved as 38."""
        for where, add, form, save, field, label in (('/vendors', page.get_by_test_id('add-vendor'), 'Vendor form', 'save-vendor', 'Vendor name', 'Quote'),
                                                     ('/shopping', page.get_by_test_id('add-shop-item'), 'Shopping item form', 'save-shop', 'Item title', 'Price')):
            goto(where); add.click(); dlg = page.get_by_role('dialog', name=form)
            dlg.get_by_label(field).fill(name('amount')); dlg.get_by_label(label, exact=True).fill('about 4 lakhs'); page.get_by_test_id(save).click()
            expect(dlg.get_by_role('alert').first).to_have_text('Enter an amount in rupees, like 380000 or 3.8L.')
            dlg.get_by_label(label, exact=True).fill('3.8L'); page.get_by_test_id(save).click(); expect(dlg).to_have_count(0)
            if on_api:
                it = one(where, name('amount'), 'name' if where == '/vendors' else 'title')
                made.append(f"{where}/{it['id']}")
                assert it.get('quote' if where == '/vendors' else 'price') == 380000, it
            else:
                page.wait_for_function("([title, slice, key]) => JSON.parse(localStorage.getItem('tfp-variant-a-v2')).state[slice].some(x => (x.name ?? x.title) === title && x[key] === 380000)",
                                       arg=[name('amount'), where[1:], 'quote' if where == '/vendors' else 'price'], timeout=5000)
    def task_title():
        title = name('task'); goto('/tasks'); show_list(page)
        page.get_by_label('New task title').fill(title); page.get_by_label('New task title').press('Enter')
        page.get_by_test_id('task-row').filter(has_text=title).click(); dlg = page.get_by_role('dialog', name='Task detail'); box = dlg.get_by_label('Task title')
        titles = lambda: [json.loads(d)['title'] for m, p, d in sent if m == 'PATCH' and p.startswith('/tasks/') and 'title' in json.loads(d)]
        sent.clear(); box.fill(''); alert(dlg, 'needs a title'); page.wait_for_timeout(1000)
        expect(box).to_have_value(''); assert not titles(), titles()
        shots('task'); box.blur(); expect(box).to_have_value(title); expect(dlg.get_by_role('alert')).to_have_count(0)
        # Deleted letter by letter, slowly enough for a half-deleted title to be saved on the way: the old one still comes back.
        box.focus(); box.evaluate('e => e.setSelectionRange(e.value.length, e.value.length)')
        for i in range(len(title)): box.press('Backspace'); page.wait_for_timeout(600 if i == len(title) - 4 else 0)
        alert(dlg, 'needs a title'); box.blur(); expect(box).to_have_value(title); page.wait_for_timeout(1000)
        if on_api: assert '' not in titles() and one('/tasks', title), titles()
        box.fill(''); box.press_sequentially(title + ' two'); page.wait_for_timeout(1200); expect(box).to_have_value(title + ' two')
        if on_api: one('/tasks', title + ' two')
        page.keyboard.press('Escape'); expect(page.get_by_test_id('task-row').filter(has_text=title + ' two')).to_have_count(1)
    def named():
        goto('/goals'); page.get_by_test_id('add-habit').click(); dlg = page.get_by_role('dialog', name='Add a habit')
        dlg.get_by_label('Habit title').fill('x' * 201); page.get_by_test_id('save-habit').click()
        said('Title can be at most 200 characters'); expect(dlg.get_by_label('Habit title')).to_have_value('x' * 201)
        page.screenshot(path=str(SHOTS / 'form-named-error.png'))
        dlg.get_by_label('Habit title').fill(name('habit')); day = dlg.get_by_label('Start date').input_value(); dlg.get_by_label('Start date').fill(''); alert(dlg, 'Pick a date'); dlg.get_by_label('Start date').fill(day); page.get_by_test_id('save-habit').click(); expect(dlg).to_have_count(0); one('/me/habits', name('habit'))
        goto('/members'); page.get_by_test_id('invite-someone').click(); dlg = page.get_by_role('dialog', name='Invite someone')
        dlg.get_by_label('Their email').fill(f'form-{stamp}@example.com'); dlg.get_by_role('button', name="Bride's side").click()
        V = '/problems/validation'
        fails('/invites', 400, type=V, title='Every function id must name a function in this workspace')
        page.get_by_test_id('save-invite').click(); alert(dlg, 'One of those functions has been deleted'); works('/invites')
        fails('/invites', 400, type=V, title='The request is invalid', errors=[{'field': 'body.email', 'message': 'Value error, must be an email address'}])
        page.get_by_test_id('save-invite').click(); alert(dlg, 'Enter a valid email address'); works('/invites')
    def kept():
        """One-line forms and edits: a failed save leaves the text, never says it worked, and saves on the next try."""
        rule_id = lambda label: next(r['id'] for r in api('GET', '/me/challenge')['rules'] if r['label'] == label)
        def retry(path, box, submit, done):
            quiet(); fails(path); submit(); said('Server down'); expect(box).to_have_value(re.compile(str(stamp))); works(path); quiet(); submit(); done()
        goto('/honeymoon'); page.get_by_role('tab', name='Shared').click()
        for label, what, path, listed in (('Add a packing item', 'pack', '/trip/packing', 'packing-list'), ('Add a travel document', 'visa', '/trip/documents', 'trip-documents')):
            box = page.get_by_label(label); box.fill(name(what))
            retry(path, box, lambda: box.press('Enter'), lambda: expect(page.get_by_test_id(listed).get_by_text(name(what), exact=True)).to_have_count(1)); expect(box).to_have_value('')
        goto('/challenge'); page.get_by_test_id('edit-rules').click(); box = page.get_by_label('New rule label'); box.fill(name('rule'))
        retry('/me/challenge/rules', box, lambda: page.get_by_test_id('add-rule').click(), lambda: said('Rule added'))
        expect(page.get_by_test_id('rule-custom').filter(has=page.locator(f'input[value="{name("rule")}"]'))).to_have_count(1)
        # A rule being renamed outlasts a reload of My space (here, after a tick), and a failed save.
        rule = page.locator(f'''[data-rule="{rule_id(name('rule'))}"]'''); box = rule.get_by_label(re.compile('^Rule label'))
        box.fill(name('ruler'))
        with page.expect_response(lambda r: r.url.endswith('/me/challenge') and r.request.method == 'GET'): rule.get_by_role('checkbox').evaluate('e => e.click()')
        page.wait_for_timeout(500); expect(box).to_have_value(name('ruler')); assert not [x for x in sent if x[0] == 'PATCH' and '/rules/' in x[1]], sent
        retry('/me/challenge/rules/*', box, lambda: (box.focus(), box.blur()), lambda: page.wait_for_timeout(1000)); expect(box).to_have_value(name('ruler')); assert rule_id(name('ruler'))
        goto('/budget?view=sheet'); page.get_by_test_id('columns-menu').click(); box = page.get_by_label('New column name'); box.fill(name('col'))
        retry('/budget/columns', box, lambda: box.press('Enter'), lambda: said('Column added'))
        page.get_by_label(f"Rename column {name('col')}").click(); box = page.get_by_label(f"New name for column {name('col')}"); box.fill(name('column'))
        retry('/budget/columns/*', box, lambda: box.press('Enter'), lambda: said('Column renamed'))
        make('/me/journal', text=name('entry')); goto('/journal'); row = page.get_by_test_id('journal-list').locator('.row', has_text=name('entry'))
        row.get_by_label(re.compile('^Edit entry')).click(); box = page.get_by_label('Edit entry', exact=True); save = page.get_by_test_id('journal-list').get_by_role('button', name='Save')
        box.fill(' '); expect(save).to_be_disabled(); box.fill(name('entry') + ' again')
        retry('/me/journal/*', box, save.click, lambda: said('Entry updated')); one('/me/journal', name('entry') + ' again', 'text')
        goto('/documents'); page.get_by_test_id('doc-upload').set_input_files({'name': f'{name("doc")}.png', 'mimeType': 'image/png', 'buffer': Path(PNG).read_bytes()}); said('File uploaded')
        page.get_by_label(f"Rename {name('doc')}.png").click(); box = page.get_by_label('Document name'); box.fill(name('paper'))
        retry('/documents/*', box, lambda: box.press('Enter'), lambda: said('Document updated')); one('/documents', name('paper'), 'name')
    def others():
        goto('/journey'); page.get_by_test_id('add-memory').click(); dlg = page.get_by_role('dialog', name='Memory form')
        dlg.get_by_label('When').fill('31 Feb 2023'); page.get_by_test_id('save-memory').click()
        expect(dlg.get_by_role('alert')).to_have_text(['Give the memory a title.', re.compile('Write the date like')]); assert not sent, sent
        page.screenshot(path=str(SHOTS / 'form-memory.png'))
        goto('/shopping'); page.get_by_test_id('add-shop-item').click(); dlg = page.get_by_role('dialog', name='Shopping item form')
        dlg.get_by_role('radio', name='Rental').click(); dlg.get_by_label('Rental return date').fill('2026-01-01'); page.get_by_test_id('save-shop').click()
        expect(dlg.get_by_role('alert').filter(has_text='be before the pickup')).to_be_visible(); assert not sent, sent
        dlg.get_by_label('Rental return date').fill(''); expect(dlg.get_by_role('alert').filter(has_text='needs a pickup and a return')).to_be_visible()
        vid = make('/vendors', name=name('vendor'), category='Cake'); goto(f'/vendors/{vid}'); form = page.get_by_role('form', name='Add an instalment')
        form.get_by_label('Amount').fill('soon'); form.get_by_role('button', name='Add instalment').click(); alert(form, 'amount in rupees')
        form.get_by_label('Amount').fill('1.5L'); form.get_by_role('button', name='Add instalment').click(); alert(form, 'Pick the date'); assert not sent, sent
        form.get_by_label('Due').fill('2027-01-10'); form.get_by_role('button', name='Add instalment').click(); expect(page.get_by_test_id('instalments')).to_contain_text('1,50,000')
        page.get_by_role('button', name='Edit', exact=True).click(); dlg = page.get_by_role('dialog', name='Vendor form'); sent.clear()
        dlg.get_by_label('Category').fill(''); page.get_by_test_id('save-vendor').click(); alert(dlg, 'category'); assert not sent, sent
        dlg.get_by_role('button', name='Cancel').click(); fails('/vendors/*'); page.get_by_label('Vendor status').select_option('booked'); said('Server down')
        expect(page.locator('.toast', has_text='updated')).to_have_count(0); expect(page.get_by_label('Vendor status')).to_have_value('researching'); works('/vendors/*')
        goto('/budget?view=sheet'); row = page.locator('.row', has_text=name('vendor')); fails('/vendor-payments/*'); row.get_by_role('button', name='Mark paid').click(); said('Server down')
        expect(page.locator('.toast', has_text='marked paid')).to_have_count(0); expect(row.get_by_role('button', name='Mark paid')).to_be_visible(); works('/vendor-payments/*')
        goto('/guests'); page.get_by_role('button', name='Add guest').first.click(); dlg = page.get_by_role('dialog', name='Guest detail')
        dlg.get_by_role('radio', name='Needs a room').click(); dlg.get_by_label('Check-in').fill('2027-02-03'); dlg.get_by_label('Check-out').fill('2027-02-01')
        alert(dlg, 'before check-in'); page.get_by_test_id('save-guest').click(); page.wait_for_timeout(300); assert not sent, sent
    try:
        check('forms: an appointment takes a clock time (#53)', appointment)
        check('forms: an event needs a date, and "5:00 PM" is a time (#53)', event)
        check('forms: a honeymoon day needs a date, and the trip readable dates and budget (#53)', trip_day)
        check('forms: a link gets https:// and javascript: is refused (#53)', link)
        check('forms: a milestone needs a name (#53)', milestone)
        check('forms: "3.8L" is 3,80,000, and an amount that can\'t be read is refused (#53)', amounts)
        check('forms: a cleared task title is never saved, and the old one comes back (#53)', task_title)
        if on_api:
            check("forms: the API's own errors name the field; invites still say what's wrong (#53)", named)
            check('forms: a failed save keeps what was typed (#53)', kept)
            check('forms: memories, rentals, instalments, vendors and stays are checked first (#53)', others)
            errors[:] = [e for e in errors if not re.search(r'status of (400|500)', e)]  # the refusals made above
    finally:
        if on_api:
            page.unroute_all()
            trip, today = api('GET', '/trip'), page.evaluate("new Date().toLocaleDateString('en-CA')")
            sheets = {'/me/grooming': api('GET', '/me/grooming'), '/me/goals': api('GET', '/me/goals'), '/me/habits': api('GET', '/me/habits'), '/tasks': api('GET', '/tasks'), '/documents': api('GET', '/documents'),
                      '/events': [e for e in api('GET', f'/calendar?from={today}&to={today}') if e['title'] == name('event')], '/trip/days': trip['days'], '/trip/research': trip['research'], '/trip/packing': trip['packing']['shared'],
                      '/trip/documents': trip['documents'], '/me/challenge/rules': api('GET', '/me/challenge')['rules'], '/budget/columns': api('GET', '/budget')['columns']}
            for path, list_ in sheets.items():
                for x in list_:
                    if str(stamp) in json.dumps(x): made.append(f"{path}/{x['id']}")
            for path in made: api('DELETE', path)
    assert not errors, errors
    ctx.close()

def guests_flow(browser):
    """Api mode only. A guest added in the drawer is saved with a household,
    counted by the server, gets an RSVP and survives a reload; a CSV import is
    reviewed and saved; everything made is removed."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    name, home, wedding = f'Smoke Guest {stamp}', f'Smoke Household {stamp}', f'Smoke Wedding {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def invited():
        return api('GET', '/guests/summary').json()['invited']
    def open_guests():
        page.goto(BASE + '/guests'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(800)
    made = {}
    try:
        def add():
            r = api('POST', '/functions', data={'name': wedding, 'date': '2027-02-13', 'guestEvent': True})
            assert r.status == 201, r.text(); made['fn'] = r.json()['id']
            made['before'] = invited()
            open_guests()
            page.get_by_test_id('add-guest').click()
            dlg = page.get_by_role('dialog')
            dlg.get_by_label('Guest name').fill(name)
            dlg.get_by_label('Household').fill(home)
            dlg.get_by_label('Headcount').fill('3')
            dlg.get_by_label(f'RSVP {wedding}').get_by_text('Yes').click()
            page.get_by_test_id('save-guest').click()
            expect(page.locator('[data-testid=guest-row]', has_text=name)).to_be_visible()
            page.wait_for_timeout(800)
            saved = [g for g in api('GET', '/guests').json() if g['name'] == name]
            assert saved and saved[0]['household'] == home and saved[0]['headcount'] == 3, saved
            # The workspace's other guest functions start pending.
            rsvp = saved[0]['rsvp']
            assert rsvp.get(made['fn']) == 'yes' and all(v == 'pending' for k, v in rsvp.items() if k != made['fn']), rsvp
            assert invited() == made['before'] + 3
            expect(page.get_by_test_id('guests-invited')).to_have_text(str(made['before'] + 3))
        check('guests: add in the drawer, saved with its household and counted by the server', add)
        def survives():
            open_guests()
            expect(page.locator('[data-testid=guest-row]', has_text=name)).to_be_visible()
        check('guests: the guest survives a reload', survives)
        def invite_again():
            # Someone who said yes, invited again with a guest not invited yet: only the second is invited (#43).
            home_id = next(h['id'] for h in api('GET', '/households').json() if h['name'] == home)
            r = api('POST', '/guests', data={'name': f'Smoke New {stamp}', 'householdId': home_id}); assert r.status == 201, r.text()
            r = api('POST', '/guests', data={'name': f'Smoke Late {stamp}', 'householdId': home_id}); assert r.status == 201, r.text()
            late = r.json()['id']
            open_guests()
            # Answered elsewhere after this page loaded: kept too.
            assert api('PUT', f"/guests/{late}/rsvp/{made['fn']}", data={'rsvp': 'no'}).ok
            names = [name, f'Smoke New {stamp}', f'Smoke Late {stamp}']
            for n in names: page.get_by_label(f'Select {n}').check()
            page.get_by_label('Invite to function').select_option(label=wedding)
            expect(page.get_by_text(f'Invited 1 to {wedding} · 2 already invited')).to_be_visible()
            got = {g['name']: g['rsvp'].get(made['fn']) for g in api('GET', '/guests').json()}
            assert [got[n] for n in names] == ['yes', 'pending', 'no'], got
            page.get_by_label('Invite to function').select_option(label=wedding)
            expect(page.get_by_text(f'Already invited to {wedding}')).to_be_visible()
            for g in api('GET', '/guests').json():
                if g['name'] in names[1:]: api('DELETE', f"/guests/{g['id']}")
        check('guests: inviting again keeps the replies already given', invite_again)
        def import_csv():
            open_guests()
            page.get_by_role('button', name='Import CSV').click()
            csv = f'name,household,side,phone\n{name},{home},bride,\nSmoke Import {stamp},{home},bride,\n'
            page.get_by_label('CSV file').set_input_files(files=[{'name': 'smoke.csv', 'mimeType': 'text/csv', 'buffer': csv.encode()}])
            expect(page.get_by_test_id('import-counts')).to_contain_text('1 possible duplicates')
            page.get_by_label(f'Resolve {name}').select_option('skip')
            page.get_by_role('button', name='Import 1 guests').click()
            expect(page.locator('[data-testid=guest-row]', has_text=f'Smoke Import {stamp}')).to_be_visible()
            assert len([g for g in api('GET', '/guests').json() if g['household'] == home]) == 2
        check('guests: a CSV import is reviewed and saved', import_csv)
    finally:
        for h in api('GET', '/households').json():
            if h['name'] == home: api('DELETE', f"/households/{h['id']}")
        if 'fn' in made: api('DELETE', f"/functions/{made['fn']}")
    assert not errors, errors
    ctx.close()

def logistics_flow(browser):
    """Api mode only. A hotel added on the Rooms tab, a room assigned by tapping,
    a car assigned to a pickup and a family checked in all reach the server."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    hotel, home, fn_name = f'Smoke Hotel {stamp}', f'Smoke Logistics {stamp}', f'Smoke Reception {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def open_page(path):
        page.goto(BASE + path); page.wait_for_load_state('networkidle'); page.wait_for_timeout(800)
    made = {}
    try:
        r = api('POST', '/functions', data={'name': fn_name, 'date': '2027-02-13', 'guestEvent': True})
        assert r.status == 201, r.text(); made['fn'] = r.json()['id']
        r = api('POST', '/households', data={'name': home, 'side': 'bride'}); made['home'] = r.json()['id']
        r = api('POST', '/guests', data={'name': f'Smoke Traveller {stamp}', 'householdId': made['home'], 'headcount': 2,
                                         'rsvp': {made['fn']: 'yes'}, 'accommodation': {'needed': True},
                                         'pickup': {'needed': True, 'mode': 'train', 'date': '2027-02-12', 'time': '05:40'}})
        assert r.status == 201, r.text(); made['guest'] = r.json()['id']
        def rooms():
            open_page('/logistics')
            page.get_by_role('button', name='Add a hotel').click()
            page.get_by_label('Hotel name').fill(hotel)
            page.get_by_label('Room numbers').fill('901, 902')
            page.get_by_role('button', name='Add hotel').click()
            expect(page.get_by_role('heading', name=hotel)).to_be_visible()
            page.get_by_test_id('unassigned-list').get_by_text(f'Smoke Traveller {stamp}').click()
            page.get_by_label(f'Room 902 at {hotel}: free').click()
            expect(page.get_by_label(f'Room 902 at {hotel}: Smoke Traveller {stamp}')).to_be_visible()
            page.wait_for_timeout(800)
            stay = api('GET', f"/guests/{made['guest']}").json()['accommodation']
            assert stay.get('room') == '902', stay
            open_page('/logistics')
            expect(page.get_by_label(f'Room 902 at {hotel}: Smoke Traveller {stamp}')).to_be_visible()
        check('logistics: a hotel is added and a room assigned, and both survive a reload', rooms)
        def car():
            open_page('/logistics')
            page.get_by_role('tab', name='Transport').click()
            row = page.locator('[data-testid=pickup-row]', has_text=f'Smoke Traveller {stamp}')
            row.get_by_role('button', name='Assign car').click()
            form = page.get_by_role('form', name=f'Car for Smoke Traveller {stamp}')
            form.get_by_label('Car').fill('Innova KL-07')
            form.get_by_label('Driver').fill('Ramesh')
            form.get_by_label('Pickup status').select_option('en route')
            form.get_by_role('button', name='Save').click()
            expect(row.get_by_text('en route')).to_be_visible()
            mine = [p for p in api('GET', '/pickups').json() if p['guestId'] == made['guest']]
            assert mine and (mine[0]['status'], mine[0].get('car'), mine[0].get('driver')) == ('en route', 'Innova KL-07', 'Ramesh'), mine
        check('logistics: a car, driver and status set on a pickup are saved', car)
        def checkin():
            open_page('/checkin')
            page.get_by_role('button', name=fn_name).click()
            page.get_by_label(f'Arrived {home}').click()
            expect(page.get_by_test_id('headcount')).to_have_text('2')
            assert api('GET', f"/checkin/{made['fn']}").json()['arrived'] == 2
        check('check-in: marking a family arrived updates the live headcount', checkin)
    finally:
        if 'home' in made: api('DELETE', f"/households/{made['home']}")
        for h in api('GET', '/hotels').json():
            if h['name'] == hotel: api('DELETE', f"/hotels/{h['id']}")
        if 'fn' in made: api('DELETE', f"/functions/{made['fn']}")
    assert not errors, errors
    ctx.close()

def vendors_flow(browser):
    """Api mode only. A vendor added in the drawer is saved, dragging its card
    to Booked saves the status, an instalment marked paid moves the server's
    summary, and the vendor is removed afterwards."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    name, category = f'Smoke Florist {stamp}', f'Smoke Flowers {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def mine():
        found = [v for v in api('GET', '/vendors').json() if v['name'] == name]
        return found[0] if found else None
    def open_vendors():
        page.goto(BASE + '/vendors'); page.wait_for_load_state('networkidle'); page.wait_for_timeout(800)
    try:
        def add():
            open_vendors()
            page.get_by_test_id('add-vendor').click()
            page.get_by_label('Vendor name').fill(name)
            page.get_by_label('Category').fill(category)
            page.get_by_label('Quote', exact=True).fill('90000')
            page.get_by_test_id('save-vendor').click()
            expect(page.get_by_test_id('vendor-kanban')).to_contain_text(name)
            v = mine()
            assert v and (v['category'], v['quote'], v['status']) == (category, 90000, 'researching'), v
        check('vendors: added in the drawer and saved', add)
        def drag():
            open_vendors()
            v = mine()
            h = page.get_by_test_id(f"drag-{v['id']}"); h.scroll_into_view_if_needed()
            hb = h.bounding_box(); cb = page.get_by_test_id('col-booked').bounding_box()
            page.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); page.mouse.down()
            page.mouse.move(hb['x'] + 30, hb['y'] + 30, steps=5)
            page.mouse.move(cb['x'] + cb['width'] / 2, cb['y'] + 80, steps=25); page.wait_for_timeout(300)
            for _ in range(3):
                cb = page.get_by_test_id('col-booked').bounding_box()
                page.mouse.move(min(max(cb['x'] + cb['width'] / 2, 330), 1380), cb['y'] + 120, steps=8); page.wait_for_timeout(250)
            page.mouse.up()
            expect(page.get_by_test_id(f"vendor-card-{v['id']}")).to_have_attribute('data-status', 'booked')
            page.wait_for_timeout(800)
            assert mine()['status'] == 'booked'
            open_vendors()
            expect(page.get_by_test_id('col-booked')).to_contain_text(name)
        check('vendors: dragging a card to Booked saves the status', drag)
        def instalment():
            before = api('GET', '/vendors/summary').json()['totals']
            page.goto(BASE + f"/vendors/{mine()['id']}"); page.wait_for_load_state('networkidle')
            form = page.get_by_role('form', name='Add an instalment')
            form.get_by_label('Instalment').fill('Advance')
            form.get_by_label('Amount').fill('30000')
            form.get_by_label('Due').fill('2027-01-10')
            form.get_by_role('button', name='Add instalment').click()
            page.get_by_label('Paid Advance').click()
            expect(page.get_by_label('Paid Advance')).to_have_attribute('aria-checked', 'true')
            page.wait_for_timeout(800)
            v = mine()
            assert (v['paid'], v['balance']) == (30000, 60000), v
            after = api('GET', '/vendors/summary').json()['totals']
            assert after['paid'] == before['paid'] + 30000 and after['balance'] == before['balance'] - 30000, (before, after)
        check('vendors: an instalment marked paid moves the balance and the summary', instalment)
    finally:
        v = mine()
        if v: api('DELETE', f"/vendors/{v['id']}")
    assert not errors, errors
    ctx.close()

def files_flow(browser):
    """Api mode only. A document uploaded on the Documents page is stored and
    its file downloads; a shopping item saved with a photo carries the API's
    file, which the page shows. Both are removed afterwards."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    title = f'Smoke saree {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    upload_name = f'smoke-{stamp}.png'
    def my_doc():
        found = [d for d in api('GET', '/documents').json() if d['name'] == upload_name]
        return found[0] if found else None
    def my_item():
        found = [i for i in api('GET', '/shopping').json() if i['title'] == title]
        return found[0] if found else None
    try:
        def document():
            page.goto(BASE + '/documents'); page.wait_for_load_state('networkidle')
            page.get_by_test_id('doc-upload').set_input_files(files=[{'name': upload_name, 'mimeType': 'image/png', 'buffer': open(PNG, 'rb').read()}])
            expect(page.get_by_test_id('doc-list')).to_contain_text(upload_name)
            d = my_doc()
            assert d and d['visibility'] == 'shared' and d['file']['contentType'] == 'image/png', d
            got = api('GET', d['file']['url'].removeprefix('/api/v1'))
            assert got.status == 200 and got.headers['x-content-type-options'] == 'nosniff', got.status
            assert got.body() == open(PNG, 'rb').read(), 'the stored bytes differ from the upload'
        check('documents: an upload is stored and downloads', document)
        def shopping():
            page.goto(BASE + '/shopping'); page.wait_for_load_state('networkidle')
            page.get_by_test_id('add-shop-item').click()
            page.get_by_test_id('shop-photo-input').set_input_files(PNG); page.wait_for_timeout(500)
            page.get_by_label('Item title').fill(title)
            page.get_by_label('Price').fill('85000')
            page.get_by_test_id('save-shop').click()
            expect(page.get_by_text(title).first).to_be_visible()
            page.wait_for_timeout(800)
            it = my_item()
            assert it and it['price'] == 85000 and it['photo'] and it['photo']['url'].startswith('/api/v1/files/'), it
            page.reload(); page.wait_for_load_state('networkidle')
            img = page.locator(f'img[src="{it["photo"]["url"]}"]').first
            expect(img).to_be_visible()
            assert page.evaluate('(el) => el.naturalWidth', img.element_handle()) > 0
        check('shopping: an item saved with a photo shows the stored file', shopping)
    finally:
        d = my_doc()
        if d: api('DELETE', f"/documents/{d['id']}")
        it = my_item()
        if it: api('DELETE', f"/shopping/{it['id']}")
    assert not errors, errors
    ctx.close()

def myspace_flow(browser):
    """Api mode only. The challenge's mandatory rules have no remove control,
    a custom rule and today's water are saved, a weekly photo is stored; a
    grooming appointment (Visible, then Private), a Private habit and a
    journal entry are saved; the partner's Visible goal shows, read-only.
    What the flow adds is removed afterwards."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    rule, appt, habit, entry = f'Smoke rule {stamp}', f'Smoke barber {stamp}', f'Smoke habit {stamp}', f'Smoke entry {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def chal():
        return api('GET', '/me/challenge').json()
    def today_log():
        c = chal(); today = page.evaluate("new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })")
        return next(d for d in c['log'] if d['date'] == today)
    def open_page(path):
        page.goto(BASE + path); page.wait_for_load_state('networkidle'); page.wait_for_timeout(800)
    week = None
    try:
        def rules():
            open_page('/challenge')
            expect(page.get_by_test_id('rule-mandatory')).to_have_count(2)
            page.get_by_test_id('edit-rules').click()
            expect(page.get_by_test_id('rule-mandatory').first.get_by_label(re.compile('^Remove rule'))).to_have_count(0)
            page.get_by_label('New rule label').fill(rule); page.get_by_test_id('add-rule').click()
            page.wait_for_timeout(1000)
            assert any(r['label'] == rule and not r['mandatory'] for r in chal()['rules']), chal()['rules']
            page.get_by_label(f'Remove rule {rule}').click(); page.wait_for_timeout(1000)
            assert not any(r['label'] == rule for r in chal()['rules'])
            assert sum(r['mandatory'] for r in chal()['rules']) == 3
        check('challenge: mandatory rules locked; a custom rule saved and removed', rules)
        def water():
            open_page('/challenge')
            before = today_log()['waterMl']
            page.get_by_role('button', name='Add 250 ml water').click(); page.wait_for_timeout(1200)
            assert today_log()['waterMl'] == before + 250, (before, today_log())
            open_page('/challenge')
            expect(page.get_by_test_id('water')).to_contain_text(f"{(before + 250) / 1000:.2f} L so far")
        check("challenge: today's water is saved and survives a reload", water)
        def photo():
            nonlocal week
            open_page('/challenge')
            page.get_by_test_id('weekly-photo-input').set_input_files(PNG); page.wait_for_timeout(2000)
            stored = [w for w in chal()['weeklyPhotos'] if w['uploaded']]
            assert stored, chal()['weeklyPhotos']
            week = stored[-1]['week']
            open_page('/challenge')
            expect(page.locator(f'img[src="{stored[-1]["file"]["url"]}"]')).to_be_visible()
        check('challenge: a weekly photo is stored and shown', photo)
        def grooming():
            open_page('/grooming')
            page.get_by_test_id('add-appointment').click()
            page.get_by_label('Appointment title').fill(appt)
            page.get_by_test_id('save-appointment').click(); page.wait_for_timeout(1000)
            saved = lambda: next(g for g in api('GET', '/me/grooming').json() if g['title'] == appt and g['kind'] == 'appointment')
            assert saved()['visibility'] == 'visible', saved()
            open_page('/grooming')
            expect(page.get_by_test_id('appointments')).to_contain_text(appt)
            expect(page.get_by_test_id('outfits')).to_have_count(0)
            page.get_by_label(f'{appt} is visible to Tara. Make it private').click(); page.wait_for_timeout(1000)
            assert saved()['visibility'] == 'private', saved()
            open_page('/grooming')
            expect(page.get_by_label(f'{appt} is private. Make it visible to Tara')).to_be_visible()
        check('grooming: an appointment is saved Visible, switched to Private, and survives a reload', grooming)
        def habits():
            open_page('/goals')
            page.get_by_test_id('add-habit').click()
            page.get_by_label('Habit title').fill(habit)
            page.get_by_label('Visibility').select_option('private')
            page.get_by_test_id('save-habit').click(); page.wait_for_timeout(1000)
            assert any(h['title'] == habit and h['visibility'] == 'private' for h in api('GET', '/me/habits').json())
            open_page('/goals')
            expect(page.get_by_test_id('habits')).to_contain_text(habit)
        check('habits: a Private habit is saved and survives a reload', habits)
        def partner():
            # The local API seeds Tara with one Visible and one Private goal (backend/scripts/local_api.py).
            assert [g['title'] for g in api('GET', '/partner/goals').json()] == ['Swim twice a week']
            open_page('/goals')
            theirs = page.get_by_test_id('partner-goals')
            expect(theirs).to_contain_text('Swim twice a week')
            expect(theirs).not_to_contain_text('Write my vows')
            expect(theirs.get_by_test_id('partner-private-count')).to_contain_text('1 more goal or habit private')
        check("partner: Tara's Visible goal shows read-only, her Private one only as a count", partner)
        def journal():
            open_page('/journal')
            page.get_by_label('Journal entry').fill(entry)
            page.get_by_role('button', name='Save entry').click(); page.wait_for_timeout(1000)
            assert any(e['text'] == entry for e in api('GET', '/me/journal').json())
            open_page('/journal')
            expect(page.get_by_test_id('journal-list')).to_contain_text(entry)
        check('journal: an entry is saved and survives a reload', journal)
    finally:
        if week: api('DELETE', f'/me/challenge/photos/{week}')
        for g in api('GET', '/me/grooming').json():
            if g['title'] == appt: api('DELETE', f"/me/grooming/{g['id']}")
        for h in api('GET', '/me/habits').json():
            if h['title'] == habit: api('DELETE', f"/me/habits/{h['id']}")
        for e in api('GET', '/me/journal').json():
            if e['text'] == entry: api('DELETE', f"/me/journal/{e['id']}")
        for r in chal()['rules']:
            if r['label'] == rule: api('DELETE', f"/me/challenge/rules/{r['id']}")
    assert not errors, errors
    ctx.close()

def fits_screen(page, what):
    """Fails when a visible control runs past the screen's edge, or a header one is covered. Only the containers made to
    scroll sideways are left out (#55): the page itself never scrolls, so what's cut off there can't be reached."""
    bad = page.evaluate("""() => {
        const SIDEWAYS = '.xl-wrap, .scroll-x, .tabs, .kanban, .tk-board, .timeline-h, .pipe', w = document.documentElement.clientWidth, bad = [];
        for (const el of document.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button]')) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height || !el.checkVisibility({ visibilityProperty: true }) || el.closest(SIDEWAYS)) continue;
            const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), top = el.closest('.topbar');
            const hit = top && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (r.left < -1 || r.right > w + 1) bad.push(`${name}: ${Math.round(r.left)} to ${Math.round(r.right)} of ${w}`);
            else if (top && !el.contains(hit) && !hit?.closest('[role=dialog], .scrim')) bad.push(`${name}: covered`);
        }
        return bad;
    }""")
    assert not bad, f'{what}: {bad}'

def mobile_fit(browser):
    """Both modes (#55): on every page, at 390 and 360 px, every button, link and field is on the screen.
    Api mode first adds one long-named row to each list, and removes them afterwards."""
    errors, made, name = [], [], f'A rather long name for a small phone {int(time.time())}'
    ctx, page = new_page(browser, MOBILE, errors)
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def add(path, **body):
        made.append((path, api('POST', path, data=body)['id'])); return made[-1][1]
    routes, pattern = ROUTES, lambda r: r
    try:
        if DATA_SOURCE == 'api':
            fid = api('GET', '/functions')[0]['id']
            home = add('/households', name=name, side='bride'); add('/guests', name=name, householdId=home)
            vendor = add('/vendors', name=name, category='Decor'); add('/tasks', title=name, functionId=fid)
            add('/shopping', title=name, list='Gifts'); add('/budget/sources', name=name); add('/memories', title=name, date='2023-05-14')
            add('/decisions', question=name, options=[{'label': name}], chosenIndex=0, link={'type': 'vendor', 'id': vendor})
            add('/me/grooming', kind='appointment', title=name, date='2027-01-27', time='17:00', place='Mayilkara')
            add('/me/grooming', kind='routine', title=name, when='Weekly'); add('/me/habits', title=name, cadence='daily'); add('/me/journal', text=name)
            add('/me/goals', title=name, period='date', current=80, target=75, unit='kg', startDate='2026-12-01', targetDate='2027-01-20', milestones=[{'label': name, 'date': '2027-01-01', 'done': False}])
            routes = [r.replace('/events/wedding', f'/events/{fid}').replace('/vendors/v4', f'/vendors/{vendor}') for r in ROUTES if r != '/onboarding']
            pattern = lambda r: r.replace(fid, ':id').replace(vendor, ':id')
        for width in (390, 360):
            page.set_viewport_size({'width': width, 'height': 844})
            for route in routes:
                def fits(route=route):
                    errors.clear(); page.goto(BASE + route); settle(page); page.wait_for_timeout(350)
                    fits_screen(page, route); assert not errors, errors
                    if route == '/grooming': page.screenshot(path=str(SHOTS / f'mobile-{width}-grooming.png'), full_page=True)
                check(f'mobile {width}: every control on {pattern(route)} is on the screen (#55)', fits)
    finally:
        for path, i in reversed(made): api('DELETE', f'{path}/{i}')
    ctx.close()

def myspace_fixes_flow(browser):
    """Both modes (#50, #51, #52, #55). Setup saves the length and start date; today's weight is logged and cleared; Nudge is
    demo-only; fast water taps all count and never go back on a slow line; a goal runs from its start; mobile fits.
    Puts back what it changes."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    on_api, stamp = DATA_SOURCE == 'api', int(time.time())
    # Api mode: every challenge call takes this long, so answers arrive after newer taps.
    page.add_init_script("""const real = window.fetch; window.slow = 0; window.fetch = async (...a) => {
        const url = a[0].url ?? String(a[0]), r = await real(...a);
        if (window.slow && url.includes('/me/challenge')) await new Promise(ok => setTimeout(ok, window.slow)); return r; }""")
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def open_page(path): page.goto(BASE + path); settle(page); page.wait_for_timeout(500)
    today = page.evaluate("new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })")
    def log(): return next(d for d in api('GET', '/me/challenge')['log'] if d['date'] == today)
    def fail(pattern, method):
        page.route(pattern, lambda r: r.fulfill(status=500, content_type='application/json', body='{"title":"Server down"}') if r.request.method == method else r.continue_())
    before = api('GET', '/me/challenge') if on_api else None
    day_before = log() if on_api else None
    add = page.get_by_role('button', name='Add 250 ml water')
    def litres(): return float(page.get_by_test_id('water').inner_text().split(' L')[0])
    def water():
        open_page('/challenge'); start = litres()
        page.evaluate("""() => { const el = document.querySelector('[data-testid=water]'); window.seen = [];
            new MutationObserver(() => window.seen.push(parseFloat(el.textContent))).observe(el, { childList: true, characterData: true, subtree: true }); window.slow = 900; }""")
        for _ in range(4): add.click(); page.wait_for_timeout(450)
        add.evaluate('b => { b.click(); b.click(); b.click(); b.click(); }')
        page.wait_for_timeout(5500 if on_api else 300)
        seen = page.evaluate('window.seen')
        assert seen == sorted(seen) and litres() == start + 2, (start, seen, litres())
        if on_api: assert log()['waterMl'] == round(start * 1000) + 2000, log()
    def rest_of_day():
        open_page('/challenge'); page.evaluate('window.slow = 900')
        box = page.get_by_test_id('rule-mandatory').first.get_by_role('checkbox'); was = box.get_attribute('aria-checked') == 'true'
        add.click(); page.wait_for_timeout(300); box.click()  # while the water is on its way
        for _ in range(12):
            page.wait_for_timeout(300); assert (box.get_attribute('aria-checked') == 'true') != was, 'the tick was undone'
        open_page('/challenge'); page.evaluate('window.slow = 900'); add.click()
        page.locator('[data-testid=heatmap] button[data-status=today]').click()
        note = page.get_by_label('Day note'); note.fill(f'Note {stamp}')
        page.wait_for_timeout(3200); expect(note).to_have_value(f'Note {stamp}')
        page.keyboard.press('Escape'); page.wait_for_timeout(2500)
        if on_api: assert log()['note'] == f'Note {stamp}', log()
        open_page('/challenge'); expect(page.get_by_test_id('rule-mandatory').first.get_by_role('checkbox')).to_have_attribute('aria-checked', 'false' if was else 'true')
    def weight():
        open_page('/challenge'); form = page.get_by_test_id('weight-form'); field = form.get_by_label("Today's weight (kg)"); save = form.get_by_role('button')
        if on_api:
            fail('**/me/challenge/days/*', 'PUT'); fail('**/me/challenge', 'GET'); field.fill('70.5'); save.click()  # offline: the reload fails too
            expect(form.get_by_role('alert')).to_be_visible(); expect(field).to_have_value('70.5'); expect(page.locator('.toast', has_text='saved')).to_have_count(0)
            page.wait_for_timeout(500); expect(save).to_be_enabled(); page.unroute('**/me/challenge/days/*'); page.unroute('**/me/challenge')
            errors[:] = [e for e in errors if '500' not in e]
        field.fill('70.5'); save.click(); expect(page.locator('.toast')).to_have_text('Weight saved')
        if on_api: assert log()['weightKg'] == 70.5, log()
        open_page('/challenge'); expect(field).to_have_value('70.5'); form.scroll_into_view_if_needed()
        page.screenshot(path=str(SHOTS / 'challenge-weight.png'))
        field.fill(''); save.click(); expect(page.locator('.toast')).to_have_text('Weight cleared')
        if on_api: assert log()['weightKg'] is None, log()
        expect(page.get_by_role('button', name=re.compile('^Nudge'))).to_have_count(0 if on_api else 1)
    def setup():
        def plan(days):
            open_page('/challenge/setup'); page.get_by_role('tab', name=f'{days} days').click(); page.get_by_label('I have checked with my doctor').check()
        rules = len(before['rules']) if on_api else None
        if on_api:
            fail('**/me/challenge', 'PATCH'); plan(30); page.get_by_role('button', name='Save plan').click()
            expect(page.get_by_role('alert')).to_be_visible(); expect(page.locator('.toast', has_text='saved')).to_have_count(0)
            expect(page.get_by_role('tab', name='30 days')).to_have_attribute('aria-selected', 'true')
            page.unroute('**/me/challenge')
            errors[:] = [e for e in errors if '500' not in e]
        plan(30); page.screenshot(path=str(SHOTS / 'challenge-setup.png'), full_page=True)
        page.get_by_role('button', name='Save plan').click(); expect(page.locator('.toast')).to_contain_text('30-day')
        if on_api:
            c = api('GET', '/me/challenge'); end = (datetime.fromisoformat(before['startDate']) + timedelta(days=29)).date().isoformat()
            assert (c['length'], c['startDate'], c['endDate'], len(c['rules'])) == (30, before['startDate'], end, rules), c
            assert log()['waterMl'] > 0, 'the logs were lost'
        open_page('/challenge'); expect(page.get_by_test_id('heatmap').get_by_role('button')).to_have_count(30)
        plan(60); start = page.get_by_label('Start date'); was = start.input_value()
        start.fill((datetime.fromisoformat(was) - timedelta(days=1)).date().isoformat()); page.get_by_role('button', name='Save plan').click()
        expect(page.locator('.toast')).to_contain_text('60-day')
        open_page('/challenge/setup'); expect(start).to_have_value((datetime.fromisoformat(was) - timedelta(days=1)).date().isoformat())
        expect(page.get_by_role('tab', name='60 days')).to_have_attribute('aria-selected', 'true')
        # Any whole number of days from 7 to 365, and nothing else.
        plan(60); days = page.get_by_label('Number of days'); save = page.get_by_role('button', name='Save plan')
        for bad in ('6', '366', '20.5', ''):
            days.fill(bad); expect(page.get_by_text('Enter a whole number from 7 to 365.')).to_be_visible(); expect(save).to_be_disabled()
        days.fill('52'); save.click(); expect(page.locator('.toast')).to_contain_text('52-day')
        if on_api: assert api('GET', '/me/challenge')['length'] == 52
        open_page('/challenge'); expect(page.get_by_test_id('heatmap').get_by_role('button')).to_have_count(52)
    def own_rules():
        """A rule can be added on the page without "Edit rules", and in Setup before the challenge starts."""
        def add(rule):
            page.get_by_label('New rule label').fill(rule); page.get_by_test_id('add-rule').click(); expect(page.locator('.toast')).to_have_text('Rule added')
            if on_api: assert any(r['label'] == rule for r in api('GET', '/me/challenge')['rules'])
        first, second = f'Page rule {stamp}', f'Setup rule {stamp}'
        open_page('/challenge'); page.get_by_test_id('add-rule').click(); expect(page.get_by_text('Write the rule first.')).to_be_visible()
        add(first); expect(page.get_by_test_id('rule-custom').filter(has_text=first)).to_have_count(1)
        open_page('/challenge/setup'); start = page.get_by_label('Start date'); was = start.input_value()
        def begin(iso):
            open_page('/challenge/setup'); start.fill(iso); page.get_by_label('I have checked with my doctor').check()
            page.get_by_role('button', name='Save plan').click(); expect(page.locator('.toast')).to_contain_text('challenge saved')
        begin((datetime.now() + timedelta(days=400)).date().isoformat())
        open_page('/challenge/setup'); add(second); mine = page.get_by_test_id('setup-own-rules'); expect(mine).to_contain_text(second)
        for r in (first, second):
            mine.get_by_label(f'Remove rule {r}').click(); expect(mine).not_to_contain_text(r)
            page.wait_for_timeout(500)
        begin(was)
    def goals():
        title = f'Weight {stamp}'; row = page.get_by_test_id('goal-row').filter(has_text=title)
        bar = lambda: row.get_by_role('progressbar').get_attribute('aria-valuenow')
        dialog = page.get_by_role('dialog', name=re.compile(' goal$')); save = page.get_by_test_id('save-goal')
        def edit(**fields):
            row.get_by_role('button', name=f'Edit {title}').click()
            for label, v in fields.items(): dialog.get_by_label(label.replace('_', ' '), exact=True).fill(v)
            save.click(); expect(dialog).to_have_count(0)
        open_page('/goals'); page.get_by_test_id('add-goal').click()
        expect(page.get_by_label('Period', exact=True)).to_have_count(0 if on_api else 1)
        for label, v in (('Goal title', title), ('Target', '')): dialog.get_by_label(label, exact=True).fill(v)  # as Onboarding makes one
        if on_api:
            fail('**/me/goals', 'POST'); save.click(); expect(dialog.get_by_role('alert')).to_be_visible()
            expect(page.get_by_label('Goal title')).to_have_value(title); page.unroute('**/me/goals')
            errors[:] = [e for e in errors if '500' not in e]
        save.click(); expect(dialog).to_have_count(0); expect(row).to_contain_text('No target set')
        edit(Current='80', Target='75', Unit='kg'); assert bar() == '0', bar()
        edit(Current='78'); assert bar() == '40', bar()
        edit(Target='85'); assert bar() == '0', bar()  # gaining now, and it went down
        edit(Current='82.5'); assert bar() == '50', bar()
        open_page('/goals'); assert bar() == '50', bar(); expect(row.get_by_test_id('goal-progress')).to_have_text('82.5 kg now · from 80 kg to 85 kg')
        row.scroll_into_view_if_needed(); page.screenshot(path=str(SHOTS / 'goals-weight.png'))
        row.get_by_role('button', name=f'Edit {title}').click(); page.wait_for_timeout(300); page.screenshot(path=str(SHOTS / 'goal-form.png')); page.keyboard.press('Escape')
        edit(Started_at=''); expect(row.get_by_role('progressbar')).to_have_count(0); expect(row).to_contain_text('82.5 kg now · target 85 kg')
    def small():
        for width in (390, 360):
            page.set_viewport_size({'width': width, 'height': 844})
            open_page('/budget?view=sheet'); rows = page.get_by_test_id('source-row'); expect(rows.first).to_be_visible()
            for row in rows.all():
                name, amount = row.locator('b').first, row.get_by_role('textbox'); a, b = name.bounding_box(), amount.bounding_box()
                assert name.evaluate('e => e.scrollWidth <= e.clientWidth + 1') and a['y'] + a['height'] <= b['y'] and a['width'] > 200, (width, a, b)
            rows.first.scroll_into_view_if_needed(); page.screenshot(path=str(SHOTS / f'mobile-{width}-sources.png'))
            for path in ('/challenge', '/challenge/setup', '/goals'):
                open_page(path); fits_screen(page, path); page.screenshot(path=str(SHOTS / f"mobile-{width}{path.replace('/', '-')}.png"), full_page=True)
        page.set_viewport_size(DESKTOP)
    source = None
    try:
        if on_api: source = api('POST', '/budget/sources', data={'name': f"Bride's family and friends {stamp}"})['id']
        check('challenge: fast taps all count and the water never goes back (#51)', water)
        check("challenge: a slow answer doesn't undo a tick or a note being typed (#51)", rest_of_day)
        check("challenge: today's weight is saved, kept on failure, and cleared; Nudge only in the demo (#50)", weight)
        check('challenge: Setup saves the length and start date, and says so only then (#50)', setup)
        check('challenge: own rules are added on the page and in Setup, before it starts too', own_rules)
        check('goals: a weight goal runs from its start, down or up (#52)', goals)
        check('mobile: challenge, goals and budget sources fit and read in full (#55)', small)
    finally:
        if on_api:
            api('PATCH', '/me/challenge', data={k: before[k] for k in ('length', 'startDate', 'mode')})
            api('PUT', f'/me/challenge/days/{today}', data={'done': day_before['done'], 'waterMl': day_before['waterMl'], 'weightKg': day_before.get('weightKg'), 'note': day_before.get('note', '')})
            for g in api('GET', '/me/goals'):
                if g['title'] == f'Weight {stamp}': api('DELETE', f"/me/goals/{g['id']}")
            if source: api('DELETE', f'/budget/sources/{source}')
    assert not errors, errors
    ctx.close()

def journey_flow(browser):
    """Api mode only. A memory with a typed date and a photo is saved; on the
    honeymoon an idea is added and voted on, the dates and budget are set, a
    shared packing item is ticked, a day is planned and a travel document gets
    a file. What the flow adds is removed afterwards, and the trip's dates and
    budget are put back."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    stamp = int(time.time())
    title, idea, pack, doc, day = f'Smoke memory {stamp}', f'Smoke idea {stamp}', f'Smoke pack {stamp}', f'Smoke visa {stamp}', f'Smoke day {stamp}'
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def trip():
        return api('GET', '/trip').json()
    def open_page(path):
        page.goto(BASE + path); page.wait_for_load_state('networkidle'); page.wait_for_timeout(800)
    before = trip()
    try:
        def memory():
            open_page('/journey')
            page.get_by_test_id('add-memory').click()
            page.get_by_label('Memory title').fill(title); page.get_by_label('When').fill('Mar 2021'); page.get_by_label('Place').fill('Kumarakom')
            page.get_by_test_id('memory-photo-input').set_input_files(PNG); page.wait_for_timeout(500)
            page.get_by_test_id('save-memory').click(); page.wait_for_timeout(1500)
            saved = next(m for m in api('GET', '/memories').json() if m['title'] == title)
            assert saved['date'] == '2021-03' and saved['place'] == 'Kumarakom' and saved['photo'], saved
            open_page('/journey')
            card = page.locator('[data-testid=memory]', has_text=title)
            expect(card).to_contain_text('Mar 2021 · Kumarakom')
            expect(card.get_by_test_id('memory-photo')).to_have_attribute('src', saved['photo']['url'])
        check('journey: a memory with a photo is saved and survives a reload', memory)
        def research():
            open_page('/honeymoon')
            page.get_by_test_id('add-research').click()
            page.get_by_label('Idea title').fill(idea); page.get_by_label('Link').fill('https://example.com/smoke')
            page.get_by_test_id('save-research').click(); page.wait_for_timeout(1200)
            page.locator('[data-testid=research-item]', has_text=idea).get_by_label(f'Vote up {idea}').click(); page.wait_for_timeout(1200)
            saved = next(r for r in trip()['research'] if r['title'] == idea)
            assert list(saved['votes'].values()) == ['up'] and saved['link'] == 'https://example.com/smoke', saved
            open_page('/honeymoon')
            expect(page.locator('[data-testid=research-item]', has_text=idea).locator('[data-testid^=score-]')).to_have_text('+1')
        check('honeymoon: an idea is saved and voted on', research)
        def plan():
            open_page('/honeymoon')
            page.get_by_test_id('edit-trip-plan').click()
            page.get_by_label('Trip from').fill('2027-02-03'); page.get_by_label('Trip to').fill('2027-02-11'); page.get_by_label('Trip budget').fill('300000')
            page.get_by_test_id('save-trip-plan').click(); page.wait_for_timeout(1200)
            t = trip()
            assert (t['from'], t['to'], t['budget']) == ('2027-02-03', '2027-02-11', 300000), t
            open_page('/honeymoon')
            expect(page.get_by_text('Dates not set yet')).to_have_count(0)
        check('honeymoon: dates and budget are saved', plan)
        def packing():
            open_page('/honeymoon')
            page.get_by_role('tab', name='Shared').click()
            page.get_by_label('Add a packing item').fill(pack); page.get_by_label('Add a packing item').press('Enter'); page.wait_for_timeout(1200)
            open_page('/honeymoon')
            page.get_by_role('tab', name='Shared').click()
            page.get_by_test_id('packing-list').get_by_label(pack, exact=True).click(); page.wait_for_timeout(1200)
            item = next(p for p in trip()['packing']['shared'] if p['item'] == pack)
            assert item['packed'] is True, item
            page.get_by_role('tab', name=re.compile("'s$")).click()  # the other partner's list, named after them
            expect(page.get_by_test_id('partner-packing')).to_be_visible()
        check('honeymoon: a shared packing item is saved and ticked; the partner list is status only', packing)
        def days():
            open_page('/honeymoon')
            page.get_by_test_id('add-day').click()
            page.get_by_label('Day date').fill('2027-02-04'); page.get_by_label('Day title').fill(day); page.get_by_label('Day items').fill('Tea estate walk')
            page.get_by_test_id('save-day').click(); page.wait_for_timeout(1200)
            saved = next(d for d in trip()['days'] if d['title'] == day)
            assert (saved['date'], saved['items']) == ('2027-02-04', ['Tea estate walk']), saved
        check('honeymoon: a day is planned', days)
        def documents():
            open_page('/honeymoon')
            page.get_by_label('Add a travel document').fill(doc); page.get_by_label('Add a travel document').press('Enter'); page.wait_for_timeout(1200)
            open_page('/honeymoon')
            row = page.locator('[data-testid=trip-document]', has_text=doc)
            row.get_by_test_id('trip-document-attach').set_input_files(PNG); page.wait_for_timeout(2000)
            saved = next(d for d in trip()['documents'] if d['name'] == doc)
            assert saved['file'], saved
            open_page('/honeymoon')
            expect(page.locator('[data-testid=trip-document]', has_text=doc).get_by_test_id('trip-document-file')).to_have_attribute('href', saved['file']['url'])
        check('honeymoon: a travel document gets a file', documents)
    finally:
        for m in api('GET', '/memories').json():
            if m['title'] == title: api('DELETE', f"/memories/{m['id']}")
        t = trip()
        for r in t['research']:
            if r['title'] == idea: api('DELETE', f"/trip/research/{r['id']}")
        for p in t['packing']['shared']:
            if p['item'] == pack: api('DELETE', f"/trip/packing/{p['id']}")
        for d in t['days']:
            if d['title'] == day: api('DELETE', f"/trip/days/{d['id']}")
        for d in t['documents']:
            if d['name'] == doc: api('DELETE', f"/trip/documents/{d['id']}")
        api('PATCH', '/trip', data={k: before[k] for k in ('from', 'to', 'budget')})
    assert not errors, errors
    ctx.close()

def interactions(browser):
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    def dash():
        page.goto(BASE + '/'); settle(page)
        assert page.locator('[data-testid=countdown]').is_visible()
        txt = page.locator('[data-testid=wedding-line]').inner_text()
        assert '13' in txt and 'St. Eulalia' in txt, txt
        assert page.locator('[data-testid=verse]').count() == 0 and "beloved" not in page.inner_text('body')
        page.screenshot(path=str(SHOTS / 'desktop-dashboard.png'))
    check('dashboard: hero, wedding line, no verse', dash)
    def old_save():
        """What a browser saved before the demo couple changed is dropped, except the look."""
        old = {'state': {'theme': 'dark', 'viewer': 'someone', 'members': [{'id': 'someone', 'name': 'Old Name', 'short': 'Old Name', 'initials': 'O', 'color': '#000000', 'role': 'owner'}],
                         'tasks': [{'id': 'old', 'title': 'Old task', 'owners': ['someone'], 'status': 'todo'}], 'categories': []}, 'version': 5}
        page.goto(BASE + '/'); page.evaluate("s => localStorage.setItem('tfp-variant-a-v2', s)", json.dumps(old))
        for path, shown in (('/', 'Joel & Tara'), ('/tasks', 'Finalise reception lunch menu'), ('/budget', 'Outfits and grooming')):
            errors.clear(); page.goto(BASE + path); settle(page); expect(page.locator('body')).to_contain_text(shown)
            assert not errors, errors; assert 'Old ' not in page.locator('body').inner_text(), path
        expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
        page.evaluate("localStorage.removeItem('tfp-variant-a-v2')"); page.reload(); settle(page)
    check('saved demo data from an older version starts again', old_save)
    def header_days():
        page.goto(BASE + '/'); settle(page)
        # The mock's fixed today (2026-12-08) to its wedding (2027-02-13), so screenshots don't change from day to day.
        expect(page.get_by_test_id('header-countdown')).to_have_text('67 days to go')
    check('header: counts down from the mock\'s fixed today', header_days)
    def tick_cd():
        page.goto(BASE + '/'); settle(page)
        sec = page.locator('[data-testid=countdown] [data-unit=seconds]')
        a = sec.inner_text(); page.wait_for_timeout(1300); b = sec.inner_text()
        assert a != b, f'seconds did not change {a} {b}'
        assert page.locator('[data-testid=countdown] [data-unit=days]').inner_text().strip().isdigit()
    check('countdown seconds tick', tick_cd)
    def mark_reception():
        page.goto(BASE + '/events/reception'); settle(page)
        page.get_by_role('button', name='Mark as The wedding').click()
        expect(page.get_by_test_id('the-wedding')).to_be_visible()
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_test_id('wedding-line')).to_contain_text('Nila Auditorium')
        page.goto(BASE + '/events/wedding'); settle(page)
        page.get_by_role('button', name='Mark as The wedding').click()
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_test_id('wedding-line')).to_contain_text('St. Eulalia')
    check('events: marking The wedding moves the dashboard to it', mark_reception)
    def cal():
        page.goto(BASE + '/'); settle(page)
        page.locator('[data-date="2026-12-19"]').click()
        expect(page.locator('[data-testid=day-event]', has_text='Caterer tasting')).to_be_visible()
        page.locator('[data-testid=day-event]', has_text='Caterer tasting').click()
        ed = page.locator('[data-testid=event-editor]'); expect(ed).to_be_visible()
        ed.get_by_label('Event title').fill('Caterer tasting (moved to lunch)')
        ed.get_by_role('button', name='Save').click()
        expect(page.locator('[data-testid=day-event]', has_text='moved to lunch')).to_be_visible()
    check('calendar: click day, edit event', cal)
    def subscribe():
        page.goto(BASE + '/events'); settle(page)
        page.get_by_role('button', name='Subscribe to calendar').click()
        dialog = page.get_by_role('dialog', name='Subscribe to calendar')
        expect(dialog.get_by_text('Google Calendar', exact=True)).to_be_visible()
        dialog.get_by_role('button', name='Make my link').click()
        expect(dialog.get_by_label('Calendar link')).to_have_value(re.compile(r'\.ics$'))
        dialog.get_by_role('button', name='Revoke link').click()
        expect(dialog.get_by_role('button', name='Make my link')).to_be_visible()
        page.keyboard.press('Escape')
    check('events: subscribe to calendar makes, shows and revokes a link', subscribe)
    def connected_apps():
        page.goto(BASE + '/members'); settle(page)
        expect(page.get_by_text('Connected apps')).to_be_visible()
        expect(page.get_by_text(', via Claude Desktop').first).to_be_visible()
        page.get_by_label('Disconnect Claude Desktop').click()
        expect(page.get_by_text('No apps connected.')).to_be_visible()
    check('members: connected apps are listed and disconnected; activity says via', connected_apps)
    def challenge():
        page.goto(BASE + '/challenge'); settle(page)
        expect(page.get_by_test_id('rule-mandatory')).to_have_count(2); expect(page.get_by_test_id('water-row')).to_contain_text('Mandatory')
        assert page.get_by_test_id('mode-help').inner_text().strip()
        page.get_by_test_id('edit-rules').click()
        expect(page.get_by_test_id('rule-mandatory').first.get_by_label(re.compile('^Remove rule'))).to_have_count(0)
        page.get_by_label('New rule label').fill('Stretch for 10 minutes'); page.get_by_test_id('add-rule').click()
        expect(page.get_by_test_id('rule-custom', ).filter(has=page.locator('input[value="Stretch for 10 minutes"]'))).to_have_count(1)
        page.get_by_label('Remove rule Stretch for 10 minutes').click()
        page.get_by_test_id('edit-rules').click()
        page.get_by_role('button', name='Add 250 ml water').click()
        expect(page.get_by_test_id('water')).to_contain_text('L so far')
        past = page.locator('[data-testid=heatmap] button[data-day="3"]'); past.scroll_into_view_if_needed(); past.click()
        expect(page.get_by_test_id('day-log')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'desktop-challenge-daylog.png'))
        page.keyboard.press('Escape'); page.wait_for_timeout(400)
        photo = page.get_by_test_id('weekly-photo-input'); photo.set_input_files(PNG)
        expect(page.get_by_test_id('weekly-photos').locator('img').last).to_be_visible(timeout=4000)
    check('challenge: mandatory rules locked, custom rule, day log, weekly photo', challenge)
    def guests():
        page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-table]', timeout=5000)
        row = page.locator('[data-testid=guest-row][data-guest=g4]'); row.first.click()
        dlg = page.get_by_role('dialog'); expect(dlg.first).to_be_visible()
        dlg.get_by_text('Needs a room').click()
        dlg.get_by_label('Hotel').select_option(index=1)
        dlg.get_by_text('Needs pickup').click()
        dlg.get_by_label('Pickup mode').select_option('flight')
        dlg.get_by_label('Flight number').fill('6E 512')
        page.get_by_test_id('save-guest').click()
        expect(page.locator('[data-testid=guest-row][data-guest=g4] [data-testid=stay-chip]').first).to_contain_text(re.compile('room', re.I))
        expect(page.locator('[data-testid=guest-row][data-guest=g4] [data-testid=pickup-line]').first).to_be_visible()
        page.screenshot(path=str(SHOTS / 'desktop-guests.png'))
        page.goto(BASE + '/logistics'); settle(page)
        assert 'Meghna Shetty' in page.locator('body').inner_text()
    check('guests: edit to needs a room + pickup, shows in list and logistics', guests)
    def guest_drawer_shot():
        page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-table]', timeout=5000)
        page.locator('[data-testid=guest-row][data-guest=g2]').first.click(); page.wait_for_timeout(600)
        page.screenshot(path=str(SHOTS / 'desktop-guest-drawer.png'))
        page.keyboard.press('Escape')
    check('guests: edit drawer screenshot', guest_drawer_shot)
    def guest_add_delete():
        page.goto(BASE + '/guests'); page.wait_for_selector('[data-testid=guest-table]', timeout=5000)
        page.get_by_test_id('add-guest').click()
        page.get_by_label('Guest name').fill('Test Guest'); page.get_by_test_id('save-guest').click()
        expect(page.get_by_text('Test Guest').first).to_be_visible()
        page.get_by_text('Test Guest').first.click()
        page.get_by_role('button', name='Delete guest').first.click(); page.get_by_test_id('confirm-yes').click()
        expect(page.get_by_text('Test Guest')).to_have_count(0)
    check('guests: add and delete with confirm', guest_add_delete)
    def vendors():
        page.goto(BASE + '/vendors'); settle(page)
        k = page.get_by_test_id('vendor-kanban'); expect(k).to_contain_text('Manjadi Studio')
        before = page.get_by_test_id('col-booked').locator('[data-testid^=vendor-card-]').count()
        h = page.get_by_test_id('drag-v5'); h.scroll_into_view_if_needed()
        hb = h.bounding_box(); cb = page.get_by_test_id('col-booked').bounding_box()
        page.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); page.mouse.down()
        page.mouse.move(hb['x'] + 30, hb['y'] + 30, steps=5)
        page.mouse.move(cb['x'] + cb['width'] / 2, cb['y'] + 80, steps=25); page.wait_for_timeout(300)
        for _ in range(3):
            cb = page.get_by_test_id('col-booked').bounding_box()
            page.mouse.move(min(max(cb['x'] + cb['width'] / 2, 330), 1380), cb['y'] + 120, steps=8); page.wait_for_timeout(250)
        page.mouse.up()
        page.wait_for_timeout(500)
        expect(page.get_by_test_id('col-booked').locator('[data-testid^=vendor-card-]')).to_have_count(before + 1)
        page.get_by_test_id('add-vendor').click()
        page.get_by_label('Vendor name').fill('Test Florist'); page.get_by_test_id('save-vendor').click()
        expect(k).to_contain_text('Test Florist')
        page.screenshot(path=str(SHOTS / 'desktop-vendors.png'))
    check('vendors: drag card to another column, add vendor', vendors)
    def vendor_detail():
        page.goto(BASE + '/vendors/v4'); settle(page)
        expect(page.get_by_text('Payment schedule')).to_be_visible()
    check('vendors: detail', vendor_detail)
    def budget():
        page.goto(BASE + '/budget?view=sheet'); settle(page)
        sheet = page.get_by_test_id('budget-sheet'); expect(sheet).to_be_visible()
        cell = sheet.locator('td.cell').nth(3); cell.click()
        expect(page.get_by_test_id('formula-bar')).to_be_visible()
        page.keyboard.press('ArrowDown'); page.keyboard.press('ArrowRight'); page.keyboard.press('ArrowLeft')
        before = page.get_by_test_id('spent-total').inner_text() if page.get_by_test_id('spent-total').count() else ''
        amt = sheet.locator('td[data-cell^="item-"][data-cell$=":amount"]').first
        amt.click(); page.keyboard.press('Enter'); page.keyboard.type('777777'); page.keyboard.press('Enter')
        expect(sheet).to_contain_text('7,77,777')
        page.get_by_role('button', name='Columns').click()
        page.get_by_label('New column name').fill('Vendor phone')
        page.get_by_role('button', name='Add', exact=True).click()
        expect(sheet.locator('th', has_text='Vendor phone')).to_be_visible()
        page.keyboard.press('Escape')
        page.screenshot(path=str(SHOTS / 'desktop-budget.png'))
    check('budget: select cell, arrows, Enter-edit-commit, total updates, custom column', budget)
    def targets():
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_test_id('dashboard-target')).to_contain_text('of ₹14,50,000 target')
        page.goto(BASE + '/budget?view=sheet'); settle(page)
        expect(page.get_by_test_id('target-combined')).to_contain_text('14,50,000')
        expect(page.get_by_test_id('target-combined-planned')).to_contain_text('13,37,000 planned')
        expect(page.get_by_test_id('target-joel')).to_contain_text('Outfits and grooming')
        expect(page.get_by_test_id('target-joel-planned')).to_contain_text('90,000 planned')
        expect(page.get_by_test_id('owner-tag')).to_have_text(["Joel's ›", "Tara's ›"])
        page.get_by_label('Whose budget is Photos and film').select_option('tara')
        expect(page.get_by_test_id('target-tara-planned')).to_contain_text('2,17,000 planned')
        page.get_by_role('button', name=re.compile('^Combined Target:')).click()
        page.get_by_label('Combined Target', exact=True).fill('900000'); page.keyboard.press('Enter')
        expect(page.get_by_test_id('target-combined-planned')).to_contain_text('4,37,000 over')
        page.screenshot(path=str(SHOTS / 'desktop-budget-targets.png'))
    check('targets: owned lines, both Targets and planned against them, on the budget page and dashboard', targets)
    def budget_sources():
        page.goto(BASE + '/budget?view=sheet'); settle(page)
        rows = page.get_by_test_id('source-row')
        expect(rows.filter(has_text='Joint account')).to_contain_text('64,150 paid of ₹0 pledged')
        page.get_by_label('Remove source Joint account').click()
        expect(page.get_by_role('status')).to_contain_text('Joint account is still used by 9 payments')
        page.get_by_label('New source name').fill('Savings'); page.get_by_role('button', name='Add source').click()
        page.get_by_label('Pledged by Savings').fill('50000'); page.keyboard.press('Enter')
        expect(rows.filter(has_text='Savings')).to_contain_text('₹0 paid of ₹50,000 pledged')
        page.get_by_label('Move Savings up').click()
        expect(rows.nth(3)).to_contain_text('Savings')
        page.get_by_label('Rename source Savings').click(); page.get_by_label('New name for Savings').fill('Our savings')
        page.get_by_role('button', name='Save').click()
        expect(rows.nth(3)).to_contain_text('Our savings')
        page.get_by_label('Remove source Our savings').click()
        expect(page.get_by_role('status')).to_contain_text('still used by 0 payments and 1 contribution')
        page.get_by_label('Pledged by Our savings').fill(''); page.keyboard.press('Enter')
        page.get_by_label('New source name').fill('Gift'); page.get_by_role('button', name='Add source').click()
        page.get_by_label('Remove source Gift').click()
        expect(rows.filter(has_text='Gift')).to_have_count(0)
    check('budget: sources with pledged against paid, add, pledge, reorder, rename, removal refused in use', budget_sources)
    def shopping():
        page.goto(BASE + '/shopping'); settle(page)
        page.get_by_test_id('add-shop-item').click()
        page.get_by_label('Item title').fill('Test rental waistcoat')
        page.get_by_test_id('shop-photo-input').set_input_files(PNG)
        page.wait_for_timeout(500)
        page.get_by_role('radio', name='Rental').click()
        page.get_by_label('Rental pickup date').fill('2027-01-20'); page.get_by_label('Rental return date').fill('2027-02-05')
        page.get_by_label('Store').fill('Kochi rentals'); page.get_by_label('Price').fill('4000')
        page.get_by_test_id('save-shop').click()
        card = page.locator('[data-testid=shop-card]', has_text='Test rental waistcoat'); expect(card).to_be_visible()
        expect(card.get_by_test_id('rental-chip')).to_be_visible(); expect(card.get_by_test_id('shop-photo')).to_be_visible()
        card.get_by_label('Move Test rental waistcoat to Ordered').click()
        page.get_by_label('Move Test rental waistcoat to Trial').click()
        page.get_by_label('Move Test rental waistcoat to Alteration').click()
        expect(page.get_by_test_id('stage-alteration')).to_contain_text('Test rental waistcoat')
        page.get_by_label('Mark Test rental waistcoat bought').click()
        expect(page.get_by_test_id('bought-area')).to_contain_text('Test rental waistcoat')
        expect(page.get_by_test_id('locked-item')).to_be_visible()
        page.screenshot(path=str(SHOTS / 'desktop-shopping.png'), full_page=True)
    check('shopping: add with photo + rental, move to Alteration, mark bought', shopping)
    def shop_drag():
        page.goto(BASE + '/shopping'); settle(page)
        h = page.get_by_test_id('drag-s2'); h.scroll_into_view_if_needed(); hb = h.bounding_box(); cb = page.get_by_test_id('stage-ordered').bounding_box()
        page.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); page.mouse.down(); page.mouse.move(hb['x'] + 20, hb['y'] + 20, steps=4)
        page.mouse.move(cb['x'] + cb['width'] / 2, cb['y'] + 120, steps=25); page.wait_for_timeout(200); page.mouse.up(); page.wait_for_timeout(400)
        expect(page.get_by_test_id('stage-ordered')).to_contain_text('Manthrakodi saree')
    check('shopping: drag card between stages', shop_drag)
    def journey_add():
        page.goto(BASE + '/journey'); settle(page)
        # From the first date (6 Nov 2021) to the mock's today.
        expect(page.get_by_role('heading', level=1)).to_have_text('1,858 days together')
        n = page.locator('[data-testid=memory]').count()
        page.get_by_test_id('add-memory').click()
        page.get_by_label('Memory title').fill('Backwater boat ride'); page.get_by_label('Place').fill('Mayilkara')
        page.get_by_test_id('memory-photo-input').set_input_files(PNG); page.wait_for_timeout(500)
        page.get_by_test_id('save-memory').click()
        expect(page.locator('[data-testid=memory]')).to_have_count(n + 1)
        expect(page.locator('[data-testid=memory]', has_text='Backwater boat ride').get_by_test_id('memory-photo')).to_be_attached()
    check('journey: add memory with photo', journey_add)
    def honeymoon():
        page.goto(BASE + '/honeymoon'); settle(page)
        assert 'Not decided' in page.locator('h1').inner_text()
        n = page.locator('[data-testid=research-item]').count()
        page.get_by_test_id('add-research').click()
        page.get_by_label('Idea title').fill('Test Munnar stay'); page.get_by_label('Link').fill('https://example.com/munnar')
        page.get_by_test_id('save-research').click()
        item = page.locator('[data-testid=research-item]', has_text='Test Munnar stay'); expect(item).to_be_visible()
        assert item.get_by_test_id('research-link').get_attribute('target') == '_blank'
        item.get_by_label('Vote up Test Munnar stay').click()
        expect(item.locator('[data-testid^=score-]')).to_have_text('+1')
        page.screenshot(path=str(SHOTS / 'desktop-honeymoon.png'), full_page=True)
        page.get_by_test_id('decide-destination').click(); page.get_by_label('Another destination').fill('Munnar'); page.get_by_test_id('confirm-decide').click()
        expect(page.locator('h1')).to_contain_text('Munnar')
    check('honeymoon: add research, vote, decide destination', honeymoon)
    def grooming():
        page.goto(BASE + '/grooming'); settle(page)
        page.get_by_test_id('add-appointment').click()
        page.get_by_label('Appointment title').fill('Test barber')
        page.get_by_test_id('save-appointment').click()
        expect(page.get_by_test_id('appointments')).to_contain_text('Test barber')
        toggle = page.get_by_label('Test barber is visible to Tara. Make it private')
        toggle.click()
        expect(page.get_by_label('Test barber is private. Make it visible to Tara')).to_be_visible()
    check('grooming: add appointment, Visible by default, switched to Private', grooming)
    def partner_grooming():
        page.goto(BASE + '/grooming'); settle(page)
        theirs = page.get_by_test_id('partner-grooming')
        expect(theirs).to_contain_text('Facial')
        expect(theirs).to_contain_text('Makeup trial')
        expect(theirs).not_to_contain_text('Hair spa')
        expect(theirs.get_by_test_id('partner-private-count')).to_contain_text('1 more item private')
        expect(theirs.get_by_test_id('vis-toggle')).to_have_count(0)
    check("grooming: Tara's Visible items read-only, her Private ones only counted", partner_grooming)
    def goals():
        page.goto(BASE + '/goals'); settle(page)
        expect(page.locator('[data-testid=habit-strip]').first).to_be_visible()
        expect(page.locator('[data-testid=goal-dates]').first).to_be_visible()
        theirs = page.get_by_test_id('partner-goals')
        expect(theirs).to_contain_text('Swim twice a week')
        expect(theirs).to_contain_text('Morning yoga')
        expect(theirs).not_to_contain_text('Write my vows')
        expect(theirs).not_to_contain_text('Journal before bed')
        expect(theirs.get_by_test_id('partner-private-count')).to_contain_text('2 more goals and habits private')
    check("goals: dated habit strips and goal dates; Tara's Visible goals and habits", goals)
    def docs():
        page.goto(BASE + '/documents'); settle(page)
        page.get_by_test_id('doc-upload').set_input_files(PNG); page.wait_for_timeout(500)
        expect(page.get_by_test_id('doc-list')).to_contain_text('tfp-test')
    check('documents: upload file', docs)
    def no_old_names():
        for r in ['/', '/guests', '/members', '/events/wedding', '/tasks', '/budget']:
            page.goto(BASE + r); settle(page)
            t = page.locator('body').inner_text()
            for w in ['Aarav', 'Meera', 'Sangeet', 'Mehendi', 'Haldi']:
                assert w not in t, f'{w} on {r}'
    check('no old names or Hindu-wedding terms', no_old_names)
    def events():
        page.goto(BASE + '/events/wedding'); settle(page)
        expect(page.get_by_test_id('runsheet')).to_be_visible()
        page.get_by_test_id('print-programme').click(); page.wait_for_url('**/programme')
        expect(page.get_by_test_id('programme')).to_contain_text('Joel & Tara')
        page.screenshot(path=str(SHOTS / 'desktop-programme.png'))
        page.emulate_media(media='print')
        assert not page.locator('.sidebar').is_visible(), 'sidebar should hide in print'
        page.emulate_media(media='screen')
    check('events: Wedding Mass programme + print view', events)
    def dark():
        page.goto(BASE + '/'); settle(page)
        page.get_by_label('Toggle theme').click()
        assert page.evaluate("document.documentElement.dataset.theme") == 'dark'
        page.get_by_label('Toggle theme').click()
    check('toggle dark mode', dark)
    def myspace():
        page.goto(BASE + '/'); settle(page)
        page.get_by_test_id('space-my').click(); page.wait_for_url('**/challenge'); settle(page)
        assert page.evaluate("document.body.dataset.space") == 'my'
        page.get_by_test_id('space-our').click(); page.wait_for_url(BASE + '/')
    check('switch to My space', myspace)
    def onboarding():
        page.goto(BASE + '/onboarding'); settle(page)
        expect(page.get_by_test_id('verse')).to_have_count(0)
        page.get_by_test_id('onb-start').click()
        expect(page.get_by_role('button', name='Holy Matrimony')).to_have_attribute('aria-pressed', 'true')
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=2')
        expect(page.get_by_role('region', name='Holy Matrimony').get_by_label('Date')).to_have_value('2027-02-13')
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=3')
        # The sample sheet's lines are the template, so all are ticked with their planned amounts.
        expect(page.get_by_role('checkbox', name='Catering')).to_be_checked()
        expect(page.get_by_label('Planned for Catering')).to_have_value('540000')
        expect(page.get_by_label('Combined Target')).to_have_value('900000')  # as the budget interaction above set it
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=4')
        expect(page.get_by_label('Source name').first).to_be_visible()
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=5')
        expect(page.get_by_role('heading', name='Invite your partner')).to_be_visible()
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=6')
        expect(page.get_by_role('heading', name='Your personal prep')).to_be_visible()
        page.get_by_role('button', name='Skin', exact=True).click()
        page.get_by_test_id('onb-next').click(); page.wait_for_url(BASE + '/')
    check('onboarding flow', onboarding)
    def onboarding_personal():
        page.goto(BASE + '/onboarding?flow=personal'); settle(page)
        expect(page.get_by_role('heading', name=re.compile("Let's set up your side"))).to_be_visible()
        page.get_by_test_id('onb-start').click()
        expect(page.get_by_text('Step 1 of 2 · Your budget')).to_be_visible()
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_text('Step 2 of 2 · Personal prep')).to_be_visible()
    check("onboarding: the invited partner's two steps (?flow=personal)", onboarding_personal)
    def onboarding_skip():
        page.goto(BASE + '/onboarding?step=1'); settle(page)
        page.get_by_test_id('onb-skip').click(); page.wait_for_url(BASE + '/')
    check('onboarding: Skip goes to the dashboard', onboarding_skip)
    assert not errors, errors
    ctx.close()

def decisions_flow(browser):
    """Both modes (#64). A decision stays open until one of its options is chosen, then moves to the log with its date, who
    decided and why; its link opens the item; the form says what to fix and keeps what was typed when a save fails."""
    errors, made, stamp, API = [], [], int(time.time()), DATA_SOURCE == 'api'
    ctx, page = new_page(browser, DESKTOP, errors)
    question, vendor = f'Which caterer {stamp}?', f'Smoke caterer {stamp}' if API else 'Kayal Caterers'
    def api(method, path, **kw):
        r = page.request.fetch(BASE + '/api/v1' + path, method=method, **kw); assert r.ok, (method, path, r.text())
        return r.json() if r.status != 204 else None
    def card(within=''): return page.locator(f'{within} [data-testid=decision-card]').filter(has_text=question)
    if API: made.append(('/vendors', api('POST', '/vendors', data={'name': vendor, 'category': 'Catering'})['id']))
    form = page.get_by_role('dialog', name='Decision form')
    def save(): page.get_by_test_id('save-decision').click()
    def edit(): page.get_by_label(f'Edit {question}', exact=True).click(); expect(form).to_be_visible()
    def log_open():
        page.goto(BASE + '/decisions'); settle(page); page.get_by_test_id('add-decision').click()
        for name in ('Joel', 'Tara'): expect(form.get_by_role('button', name=name, exact=True)).to_have_attribute('aria-pressed', 'false')
        expect(form.get_by_label('Still open')).to_be_checked(); expect(form.get_by_label('Decision date')).to_have_count(0)
        save(); expect(form.get_by_role('alert')).to_have_text('Write the question you’re deciding.'); expect(form.get_by_label('Question', exact=True)).to_be_focused()
        form.get_by_label('Question', exact=True).fill(f'  {question} ')
        form.get_by_label('Option 1', exact=True).fill('Grace'); form.get_by_label('Option 2', exact=True).fill('Velvet Spoon')
        form.get_by_role('button', name='Add option').click()  # left empty: dropped, not saved
        save(); expect(form).to_have_count(0); expect(card('[data-testid=open-decisions]')).to_have_count(1)
        expect(card().get_by_role('listitem')).to_have_text(['Grace', 'Velvet Spoon'])
    check('decisions: a question with options is logged as open', log_open)
    def decide():
        page.reload(); settle(page); page.get_by_label(f'Choose: {question}').click()
        expect(form.get_by_label('Chosen option 1')).to_be_focused(); expect(form.get_by_label('Still open')).to_be_checked()
        form.get_by_label('Chosen option 2').check(); expect(form.get_by_label('Decision date')).not_to_have_value('')
        form.get_by_label('Decision date').fill(''); form.get_by_label('Option 1', exact=True).fill(' ')
        form.get_by_label('Linked to').select_option(label='Vendor'); save()
        expect(form.get_by_role('alert')).to_have_text(['Write this option, or remove it.', 'Pick the day you decided.', 'Pick one, or choose Nothing.'])
        form.get_by_label('Option 1', exact=True).fill('Kayal Caterers'); form.get_by_label('Decision date').fill('2090-11-02'); save()
        expect(form.get_by_text('Pick today or an earlier day.')).to_be_visible(); form.get_by_label('Decision date').fill('2026-11-02')
        form.get_by_label('Still open').check(); expect(form.get_by_label('Decision date')).to_have_count(0)
        form.get_by_label('Chosen option 2').check(); expect(form.get_by_label('Decision date')).to_have_value('2026-11-02')
        form.get_by_role('button', name='Tara', exact=True).click(); form.get_by_label('Reason').fill('The appam won the tasting.')
        form.get_by_label('Which vendor').select_option(label=vendor); save(); expect(form).to_have_count(0)
        page.reload(); settle(page); row = card('[data-testid=made-decisions]'); expect(row).to_have_count(1)
        for text in ('2 Nov 2026', 'Decided by Tara', 'The appam won the tasting.', vendor): expect(row).to_contain_text(text)
        expect(row.locator('li.chosen')).to_contain_text('Velvet Spoon'); expect(row.get_by_role('listitem').first).to_have_text('Kayal Caterers')
        row.get_by_test_id('decision-link').click(); page.wait_for_url('**/vendors/*'); expect(page.get_by_role('heading', level=1)).to_contain_text(vendor)
    check('decisions: choosing an option logs who, when and why, and links to the vendor', decide)
    def reopen():
        page.goto(BASE + '/decisions'); settle(page); edit(); form.get_by_label('Remove option 2').click()
        expect(form.get_by_label('Still open')).to_be_checked(); save(); expect(form).to_have_count(0)
        page.reload(); settle(page); expect(card('[data-testid=open-decisions]')).to_have_count(1); expect(card().locator('li.chosen')).to_have_count(0); expect(card()).not_to_contain_text('2026')
    check('decisions: removing the chosen option reopens it', reopen)
    def keyboard():
        page.set_viewport_size(MOBILE); edit(); form.get_by_role('button', name='Add option').focus(); page.keyboard.press('Enter'); expect(form.get_by_label('Option 2', exact=True)).to_be_focused()
        page.keyboard.type('Taj'); form.get_by_label('Remove option 2').focus(); page.keyboard.press('Enter'); expect(form.get_by_label('Remove option 1')).to_be_focused()
        page.keyboard.press('Enter'); expect(form.get_by_role('button', name='Add option')).to_be_focused(); page.keyboard.press('Enter'); page.keyboard.type('Kayal Caterers')
        page.wait_for_timeout(400); box = form.locator('.dec-pick').first.bounding_box(); assert round(box['width']) >= 44 and round(box['height']) >= 44, box
        page.mouse.click(box['x'] + 4, box['y'] + 4); expect(form.get_by_label('Chosen option 1')).to_be_checked()
        form.get_by_role('button', name='Cancel').click(); expect(form).to_have_count(0); page.set_viewport_size(DESKTOP)
    check('decisions: adding and removing options keeps the keyboard in the form, and the choice is easy to tap', keyboard)
    def links():
        page.goto(BASE + '/decisions'); settle(page)
        ids = {}
        if API:
            for kind, path, body in (('Task', '/tasks', {'title': f'Smoke linked task {stamp}'}), ('Budget line', '/budget/categories', {'name': f'Smoke line {stamp}', 'budget': 5000})):
                made.append((path, api('POST', path, data=body)['id'])); ids[kind] = list(body.values())[0]
            page.reload(); settle(page)
        else: ids = {'Task': 'Finalise reception lunch menu', 'Budget line': 'Photos and film'}
        for kind, which in (('Task', 'Which task'), ('Budget line', 'Which budget line')):
            page.goto(BASE + '/decisions'); settle(page); edit(); form.get_by_label('Linked to').select_option(label=kind); form.get_by_label(which).select_option(label=ids[kind]); save(); expect(form).to_have_count(0)
            card().get_by_test_id('decision-link').click()
            if kind == 'Task': expect(page.get_by_role('dialog', name='Task detail')).to_contain_text(ids[kind]); page.keyboard.press('Escape'); expect(page).to_have_url(BASE + '/tasks'); page.reload(); settle(page); expect(page.get_by_role('dialog', name='Task detail')).to_have_count(0)
            else: expect(page.locator('[data-row^="cat-"] td.sel')).to_contain_text(ids[kind])
        if API:
            path, i = made.pop(); api('DELETE', f'{path}/{i}'); page.goto(BASE + '/decisions'); settle(page); expect(card()).to_have_count(1); expect(card().get_by_test_id('decision-link')).to_have_count(0)
    check('decisions: a task link opens the task, a budget link its line, and a deleted item is no link', links)
    def failed():
        page.goto(BASE + '/decisions'); settle(page); page.route('**/api/v1/decisions**', lambda r: r.fulfill(status=503, content_type='application/problem+json', body='{"title":"Server down","status":503}') if r.request.method == 'PATCH' else r.continue_())
        edit(); form.get_by_label('Reason').fill('Typed and kept'); save(); expect(page.locator('.toast')).to_contain_text('Server down')
        expect(form.get_by_label('Reason')).to_have_value('Typed and kept'); page.unroute('**/api/v1/decisions**'); save(); expect(form).to_have_count(0); expect(card()).to_contain_text('Typed and kept'); errors.clear()
    if API: check('decisions: a failed save keeps the form and what was typed', failed)
    def meanwhile():
        page.goto(BASE + '/decisions'); settle(page); edit(); form.get_by_label('Option 1', exact=True).fill('Reworded')
        now = next(d for d in api('GET', '/decisions') if d['question'] == question)
        theirs = api('PATCH', f"/decisions/{now['id']}", data={'options': [*now['options'], {'label': 'Taj'}], 'chosenIndex': len(now['options'])})
        save(); expect(page.locator('.toast')).to_contain_text('This decision was changed. Open it again to see the latest.'); expect(form.get_by_label('Option 1', exact=True)).to_have_value('Reworded')
        assert next(d for d in api('GET', '/decisions') if d['id'] == now['id']) == theirs
        form.get_by_role('button', name='Cancel').click(); expect(card('[data-testid=made-decisions]').locator('li.chosen')).to_contain_text('Taj')
        edit(); form.get_by_label('Option 1', exact=True).fill('Reworded'); save(); expect(form).to_have_count(0); expect(card().locator('li.chosen')).to_contain_text('Taj'); expect(card()).to_contain_text('Reworded')
        gone = api('POST', '/decisions', data={'question': f'Gone {stamp}?'}); page.reload(); settle(page)
        page.get_by_label(f'Add options: Gone {stamp}?').click(); expect(form.get_by_label('Option 1', exact=True)).to_be_focused(); page.keyboard.type('A'); api('DELETE', f"/decisions/{gone['id']}")
        save(); expect(page.locator('.toast')).to_contain_text('This decision was deleted'); expect(form).to_have_count(0); expect(page.get_by_text(f'Gone {stamp}?')).to_have_count(0); errors.clear()
    if API: check('decisions: an edit made before the other Partner\'s changes nothing and says so; a deleted one closes the form', meanwhile)
    def delete():
        page.goto(BASE + '/decisions'); settle(page); page.get_by_label(f'Delete {question}', exact=True).click(); page.get_by_test_id('confirm-yes').click(); expect(card()).to_have_count(0)
        page.wait_for_load_state('networkidle'); page.reload(); settle(page); expect(card()).to_have_count(0); assert not errors, errors
    check('decisions: delete', delete)
    for path, i in reversed(made): api('DELETE', f'{path}/{i}')
    ctx.close()

def coming_soon_flow(browser):
    """Api mode only (#32). Inspiration and Life after the wedding are Coming-soon modules: a "Soon"
    tag in the navigation and a placeholder page, never the mock couple's data. The AI assistant, notifications
    and search buttons aren't rendered, and Cmd/Ctrl+K does nothing."""
    errors = []
    modules = [('/inspiration', 'Inspiration', 'Church decor'), ('/after', 'Life after the wedding', 'Electricity')]
    ctx, page = new_page(browser, TABLET, errors)
    def tablet_tags():
        page.goto(BASE + '/'); settle(page)
        nav = page.get_by_role('complementary', name='Sidebar')
        for _, name, _ in modules:
            expect(nav.locator(f'[data-module="{name}"]').get_by_test_id('soon-tag')).to_be_visible()
        expect(nav.get_by_test_id('soon-tag')).to_have_count(2)
        nav.screenshot(path=str(SHOTS / 'tablet-coming-soon-nav.png'))
    check('coming soon: tablet\'s collapsed sidebar still shows the two "Soon" tags', tablet_tags)
    ctx.close()
    for label, viewport in [('desktop', DESKTOP), ('mobile', MOBILE)]:
        ctx, page = new_page(browser, viewport, errors)
        def tags(page=page, label=label):
            page.goto(BASE + '/'); settle(page)
            if label == 'mobile':
                page.get_by_role('button', name='More').click()
                nav = page.get_by_role('dialog', name='More')
            else:
                nav = page.get_by_role('complementary', name='Sidebar')
            for _, name, _ in modules:
                expect(nav.locator(f'[data-module="{name}"]').get_by_test_id('soon-tag')).to_have_text('Soon')
            expect(nav.get_by_test_id('soon-tag')).to_have_count(2)
            expect(nav.get_by_text('AI assistant')).to_have_count(0)
            if label == 'desktop':
                link = nav.locator('[data-module="Life after the wedding"]')
                lines = link.locator('.nav-label').evaluate("e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(c => Math.round(c.top))).size; }")
                assert lines == 1, f'"Life after the wedding" wraps onto {lines} lines'
                tag, box = link.get_by_test_id('soon-tag').bounding_box(), link.bounding_box()
                assert tag['x'] + tag['width'] <= box['x'] + box['width'] + 0.5, f'the tag overflows its row {tag} {box}'
                text = link.locator('.nav-label').bounding_box()
                assert tag['x'] >= text['x'] + text['width'] + 4, f'the tag covers the label {tag} {text}'
            if label == 'mobile': page.keyboard.press('Escape')
        check(f'coming soon: {label} nav tags the two modules "Soon" and drops the assistant', tags)
        def pages(page=page, label=label):
            for path, name, mock_text in modules:
                errors.clear()
                page.goto(BASE + path); settle(page)
                expect(page.get_by_test_id('coming-soon')).to_be_visible()
                expect(page.get_by_role('heading', level=1)).to_have_text(name)
                expect(page.locator('body')).not_to_contain_text(mock_text)
                assert not errors, errors
            page.screenshot(path=str(SHOTS / f'{label}-coming-soon.png'))
        check(f'coming soon: {label} placeholder pages show no mock data', pages)
        def header(page=page):
            page.goto(BASE + '/'); settle(page)
            for name in ['Open search', 'Open AI assistant', 'Notifications']:
                expect(page.get_by_role('button', name=name, exact=True)).to_have_count(0)
            page.keyboard.press('Control+k'); page.keyboard.press('Meta+k'); page.wait_for_timeout(300)
            expect(page.get_by_role('dialog', name='Search')).to_have_count(0)
            page.goto(BASE + '/assistant'); settle(page)
            expect(page.get_by_role('dialog', name='AI planning assistant')).to_have_count(0)
            expect(page.get_by_role('dialog', name='AI assistant')).to_have_count(0)
        check(f'coming soon: {label} header has no search, assistant or notifications; Cmd+K is inert', header)
        def insights(page=page):
            for path, mock_text in [('/', 'Church decor'), ('/', 'Which caterer?'), ('/', 'Electricity'),
                                    ('/events', 'The reception has no cake vendor booked yet.'), ('/budget?view=sheet', 'Photos and film is fully allotted')]:
                page.goto(BASE + path); settle(page)
                if path != '/': expect(page.get_by_text('Needs attention')).to_have_count(0)
                expect(page.locator('body')).not_to_contain_text(mock_text)
        check(f'coming soon: {label} dashboard, events and budget show no inspiration, decisions, home space or insights', insights)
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

def signed_out_flow(browser, label, viewport):
    """Api mode, nobody signed in (SMOKE_AUTH=signed-out). Any route shows the sign-in screen; its privacy link
    opens the privacy policy; Continue with Google (a local stand-in) lands back on the route asked for; signing
    out shows the sign-in screen and ends the session; a session that ends on the server while the page is open
    sends the next call that needs it to the sign-in screen."""
    errors = []
    ctx, page = new_page(browser, viewport, errors)
    sign_in_screen = lambda: page.get_by_test_id('sign-in')
    def signed_out_route():
        page.goto(BASE + '/guests')
        expect(sign_in_screen()).to_be_visible()
        expect(page.get_by_role('heading', name='The Forever Project')).to_be_visible()
        expect(page.get_by_role('link', name='Continue with Google')).to_be_visible()
        expect(page.get_by_role('navigation', name='Primary')).to_have_count(0)
        assert page.url == BASE + '/guests', page.url
        page.screenshot(path=str(SHOTS / f'sign-in-{label}.png'))
    check(f'{label} signed out: /guests shows the sign-in screen', signed_out_route)
    def privacy():
        page.get_by_role('link', name='Privacy policy').click()
        page.wait_for_url(BASE + '/privacy')
        expect(page.get_by_role('heading', name='Privacy policy')).to_be_visible()
        page.go_back(); expect(sign_in_screen()).to_be_visible()
    check(f'{label} signed out: privacy policy link works', privacy)
    def sign_in():
        page.get_by_role('link', name='Continue with Google').click()
        page.wait_for_url(BASE + '/guests')
        expect(page.get_by_role('heading', name='Guests', exact=True)).to_be_visible()
        expect(sign_in_screen()).to_have_count(0)
    check(f'{label} sign in returns to /guests', sign_in)
    def sign_out():
        if viewport is MOBILE:
            page.get_by_role('button', name='More').click()
            page.get_by_role('dialog', name='More').get_by_role('button', name='Sign out').click()
        else:
            page.get_by_role('button', name='Sign out').click()
        expect(sign_in_screen()).to_be_visible()
        page.wait_for_url(BASE + '/')
        page.reload(); expect(sign_in_screen()).to_be_visible()  # the session is gone, not just hidden
        assert not [c for c in ctx.cookies() if c['name'] == 'forever_session'], ctx.cookies()
    check(f'{label} sign out lands on the sign-in screen', sign_out)
    def expired():
        page.goto(BASE + '/tasks'); page.get_by_role('link', name='Continue with Google').click()
        page.wait_for_url(BASE + '/tasks'); expect(page.get_by_label('New task title')).to_be_visible()
        # The session ends on the server (expired, or signed out elsewhere) while this page still holds its cookie.
        kept = [c for c in ctx.cookies() if c['name'] == 'forever_session']
        assert kept, 'no session cookie after signing in'
        assert page.evaluate("fetch('/api/v1/auth/signout', {method: 'POST'}).then(r => r.status)") == 204
        ctx.add_cookies(kept)
        page.get_by_label('New task title').fill('After the session ended'); page.get_by_label('New task title').press('Enter')
        expect(sign_in_screen()).to_be_visible()
        assert page.url == BASE + '/tasks', page.url
        page.reload(); expect(sign_in_screen()).to_be_visible()
    check(f'{label} an expired session shows the sign-in screen', expired)
    # Signed out, the API answers 401 by design; the browser logs those loads.
    real = [e for e in errors if 'status of 401' not in e]
    assert not real, real
    ctx.close()

def invite_only_flow(browser, label, viewport):
    """Api mode, SMOKE_AUTH=invite-only: the stand-in for Google signs in a stranger, who has no invite and isn't
    allowed to create a workspace (#31). They see the invite-only screen, not the app, at the address they asked
    for; Sign out ends the session and shows the sign-in screen."""
    errors = []
    ctx, page = new_page(browser, viewport, errors)
    screen = lambda: page.get_by_test_id('invite-only')
    def refused():
        page.goto(BASE + '/guests')
        page.get_by_role('link', name='Continue with Google').click()
        page.wait_for_url(BASE + '/guests')
        expect(screen()).to_be_visible()
        expect(page.get_by_role('heading', name='This is invite-only')).to_be_visible()
        expect(screen()).to_contain_text('Ask your partner to invite you.')
        expect(page.get_by_role('navigation', name='Primary')).to_have_count(0)
        page.reload(); expect(screen()).to_be_visible()  # still signed in, still no workspace
        page.screenshot(path=str(SHOTS / f'invite-only-{label}.png'))
    check(f'{label} a stranger sees the invite-only screen', refused)
    def sign_out():
        page.get_by_role('button', name='Sign out').click()
        expect(page.get_by_test_id('sign-in')).to_be_visible()
        page.wait_for_url(BASE + '/')
        page.reload(); expect(page.get_by_test_id('sign-in')).to_be_visible()
        assert not [c for c in ctx.cookies() if c['name'] == 'forever_session'], ctx.cookies()
    check(f'{label} invite-only: sign out lands on the sign-in screen', sign_out)
    # Signed out the API answers 401, and invite-only 403, by design; the browser logs those loads.
    real = [e for e in errors if 'status of 401' not in e and 'status of 403' not in e]
    assert not real, real
    ctx.close()

def finish_onboarding(page):
    """Continue through the steps after the one on screen (later tickets add more) until Onboarding ends."""
    for _ in range(10):
        if '/onboarding' not in page.url: return
        before = page.url
        page.get_by_test_id('onb-next').click()
        page.wait_for_function('(u) => location.href !== u', arg=before)
    assert '/onboarding' not in page.url, page.url

def onboarding_preview(browser):
    """Fresh workspace, mobile width: any route sends Joel to Onboarding; its welcome and step 1 fit the screen.
    Saves nothing, so the desktop run starts from an empty workspace."""
    errors = []
    ctx, page = new_page(browser, MOBILE, errors)
    def no_overflow():
        h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        assert h <= 2, f'horizontal overflow {h}px'
    def sent_there():
        page.goto(BASE + '/guests'); page.wait_for_url(BASE + '/onboarding')
        expect(page.get_by_role('heading', name="Welcome. Let's set up your wedding.")).to_be_visible()
        expect(page.get_by_role('navigation', name='Primary')).to_have_count(0)
        no_overflow(); page.screenshot(path=str(SHOTS / 'mobile-onboarding-welcome.png'))
    check('mobile fresh workspace: any route opens Onboarding', sent_there)
    def step_one():
        page.get_by_test_id('onb-start').click(); page.wait_for_url('**/onboarding?step=1')
        page.get_by_role('button', name='Hindu wedding').click()
        page.get_by_role('button', name='Reception').click()
        expect(page.get_by_role('radio', name='Hindu wedding')).to_be_visible()
        no_overflow(); page.screenshot(path=str(SHOTS / 'mobile-onboarding-functions.png'), full_page=True)
    check('mobile onboarding: step 1 fits the screen', step_one)
    assert not errors, errors
    ctx.close()

def onboarding_flow(browser):
    """Fresh workspace, desktop: step 1 creates the chosen Functions and marks The wedding, step 2 saves dates,
    times and venues ("not fixed yet" too); a reload and Back keep what was saved without adding it twice;
    Finish lands on the dashboard and Onboarding never shows again."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def functions():
        return {f['name']: f for f in api('GET', '/functions').json()}
    def due():
        page.goto(BASE + '/tasks'); page.wait_for_url(BASE + '/onboarding')
        assert api('GET', '/me').json()['onboarding'] == 'workspace'
        page.get_by_test_id('onb-start').click(); page.wait_for_url('**/onboarding?step=1')
        expect(page.get_by_text(re.compile(r'Step 1 of \d · Functions'))).to_be_visible()
    check('onboarding: a fresh workspace opens it at step 1', due)
    def needs_a_choice():
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('alert')).to_have_text('Choose at least one function.')
        assert '?step=1' in page.url and functions() == {}
    check('onboarding step 1: Continue needs a function', needs_a_choice)
    def step_one():
        for name in ('Church wedding', 'Reception', 'Party'):
            page.get_by_role('button', name=name, exact=True).click()
        page.get_by_role('button', name='Party', exact=True).click()  # changed their mind
        expect(page.get_by_role('button', name='Party', exact=True)).to_have_attribute('aria-pressed', 'false')
        page.get_by_label('Add your own function').fill('Madhuram Vaikkal'); page.get_by_label('Add your own function').press('Enter')
        expect(page.get_by_role('button', name='Madhuram Vaikkal')).to_have_attribute('aria-pressed', 'true')
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('alert')).to_have_text('Choose which function is The wedding.')
        page.get_by_role('radio', name='Church wedding').check()
        page.screenshot(path=str(SHOTS / 'onboarding-functions.png'), full_page=True)
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=2')
        made = functions()
        assert sorted(made) == ['Church wedding', 'Madhuram Vaikkal', 'Reception'], sorted(made)
        assert api('GET', '/workspace').json()['weddingFunctionId'] == made['Church wedding']['id']
    check('onboarding step 1: creates the chosen functions and marks The wedding', step_one)
    def step_two_mobile():
        page.set_viewport_size(MOBILE)
        try:
            expect(page.get_by_role('region', name='Church wedding')).to_be_visible()
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert h <= 2, f'horizontal overflow {h}px'
            page.screenshot(path=str(SHOTS / 'mobile-onboarding-dates.png'), full_page=True)
        finally:
            page.set_viewport_size(DESKTOP)
    check('mobile onboarding: step 2 fits the screen', step_two_mobile)
    def kept():
        page.reload(); expect(page.get_by_text(re.compile(r'Step 2 of \d · Dates and venues'))).to_be_visible()
        for name in ('Church wedding', 'Reception', 'Madhuram Vaikkal'):
            expect(page.get_by_role('region', name=name)).to_be_visible()
        page.get_by_role('button', name='Back').click(); page.wait_for_url('**/onboarding?step=1')
        for name in ('Church wedding', 'Reception', 'Madhuram Vaikkal'):
            expect(page.get_by_role('button', name=name, exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.get_by_role('radio', name='Church wedding')).to_be_checked()
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=2')
        assert len(api('GET', '/functions').json()) == 3
    check('onboarding: a reload and Back keep what was saved, with nothing added twice', kept)
    def step_two():
        church, reception, madhuram = (page.get_by_role('region', name=n) for n in ('Church wedding', 'Reception', 'Madhuram Vaikkal'))
        expect(church.get_by_text('The wedding')).to_be_visible()
        church.get_by_label('Date').fill('2027-02-14'); church.get_by_label('Time').fill('10:30')
        church.get_by_label('Venue').fill("St. Mary's Church, Palakkad")
        reception.get_by_label('Date').fill('2027-02-14'); reception.get_by_label('Venue').fill('Lakeside Hall')
        expect(church.get_by_label('Not fixed yet')).not_to_be_checked()  # a date unticks it
        madhuram.get_by_label('Date').fill('2027-02-13'); madhuram.get_by_label('Not fixed yet').check()
        expect(madhuram.get_by_label('Date')).to_have_value('')  # ticking it clears the date
        madhuram.get_by_label('Venue').fill("Bride's home")
        for fn in (church, reception, madhuram): expect(fn.get_by_label('Guests are invited')).to_be_checked()
        madhuram.get_by_label('Guests are invited').uncheck()
        page.screenshot(path=str(SHOTS / 'onboarding-dates.png'), full_page=True)
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=3')
        made = functions()
        assert (made['Church wedding']['date'], made['Church wedding']['time'], made['Church wedding']['venue']) == ('2027-02-14', '10:30', "St. Mary's Church, Palakkad"), made['Church wedding']
        assert (made['Reception']['date'], made['Reception'].get('time'), made['Reception']['venue']) == ('2027-02-14', None, 'Lakeside Hall'), made['Reception']
        assert (made['Madhuram Vaikkal'].get('date'), made['Madhuram Vaikkal'].get('time'), made['Madhuram Vaikkal']['venue']) == (None, None, "Bride's home"), made['Madhuram Vaikkal']
        assert {n: f['guestEvent'] for n, f in made.items()} == {'Church wedding': True, 'Reception': True, 'Madhuram Vaikkal': False}, made
        ws = api('GET', '/workspace').json()
        assert ws['weddingDateTime'] == '2027-02-14T10:30:00+05:30', ws
        assert not ws.get('onboardedAt'), ws
    check('onboarding step 2: saves dates, times and venues, "not fixed yet" too', step_two)
    def no_overflow_mobile(shot):
        page.set_viewport_size(MOBILE)
        try:
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert h <= 2, f'horizontal overflow {h}px'
            page.screenshot(path=str(SHOTS / shot), full_page=True)
        finally:
            page.set_viewport_size(DESKTOP)
    joel = api('GET', '/me').json()['member']['id']
    def budget():
        return api('GET', '/budget').json()
    def mine(b):
        return next(p for p in b['targets']['partners'] if p['memberId'] == joel)
    TEMPLATE = ['Engagement', 'Catering', 'Hall and flowers', 'Photos and film', 'Outfits and grooming']
    def step_three():
        expect(page.get_by_role('heading', name='Plan the budget')).to_be_visible()
        offered = page.get_by_role('group', name='Budget categories').get_by_role('checkbox')
        assert [offered.nth(i).get_attribute('aria-label') or '' for i in range(offered.count())] == TEMPLATE, \
            [offered.nth(i).get_attribute('aria-label') for i in range(offered.count())]
        page.get_by_label('Combined Target').fill('1500000')
        page.get_by_role('checkbox', name='Engagement').check(); page.get_by_label('Planned for Engagement').fill('90000')
        page.get_by_role('checkbox', name='Photos and film').check(); page.get_by_label('Planned for Photos and film').fill('65000')
        page.get_by_role('checkbox', name='Catering').check()
        page.get_by_role('checkbox', name='Catering').uncheck()  # changed their mind
        page.get_by_role('checkbox', name='Outfits and grooming').check(); page.get_by_label('Planned for Outfits and grooming').fill('85000')
        page.get_by_label('Your personal Target').fill('110000')
        expect(page.get_by_test_id('onb-planned')).to_contain_text('2,40,000')
        page.screenshot(path=str(SHOTS / 'onboarding-budget.png'), full_page=True)
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=4')
        b = budget()
        lines = {c['name']: c for c in b['categories']}
        assert sorted(lines) == ['Engagement', 'Outfits and grooming', 'Photos and film'], sorted(lines)
        assert (lines['Engagement']['budget'], lines['Photos and film']['budget'], lines['Outfits and grooming']['budget']) == (90000, 65000, 85000), lines
        assert lines['Outfits and grooming']['ownerId'] == joel and lines['Engagement']['ownerId'] is None, lines
        assert b['targets']['combined']['target'] == 1500000, b['targets']
        assert mine(b)['target'] == 110000 and mine(b)['planned'] == 85000, b['targets']
    check('onboarding step 3: sets the combined Target, creates the ticked template categories, sets the personal Target', step_three)
    def step_four():
        expect(page.get_by_role('heading', name='Where is the money coming from?')).to_be_visible()
        names = page.get_by_label('Source name')
        expect(names).to_have_count(3)
        assert [names.nth(i).input_value() for i in range(3)] == ['Couple', "Bride's family", "Groom's family"]
        names.nth(0).fill('Joel and Tara')
        page.get_by_role('button', name="Remove Groom's family").click()
        page.get_by_label('Add a source').fill('Savings'); page.get_by_label('Add a source').press('Enter')
        page.get_by_label('Add a source').fill('savings'); page.get_by_label('Add a source').press('Enter')
        expect(names).to_have_count(3)  # no second Savings
        page.get_by_label("Contribution from Bride's family").fill('300000')
        page.get_by_label('Contribution from Savings').fill('200000')
        page.screenshot(path=str(SHOTS / 'onboarding-sources.png'), full_page=True)
        page.get_by_role('button', name='Back').click(); page.wait_for_url('**/onboarding?step=3')
    check('onboarding step 4: renames, removes and adds Sources with Contributions', step_four)
    def back_to_three():
        # Step 4 wasn't saved (Back), and step 3 shows what was saved.
        expect(page.get_by_role('checkbox', name='Engagement')).to_be_checked()
        expect(page.get_by_role('checkbox', name='Catering')).not_to_be_checked()
        expect(page.get_by_label('Planned for Photos and film')).to_have_value('65000')
        expect(page.get_by_label('Combined Target')).to_have_value('1500000')
        expect(page.get_by_label('Your personal Target')).to_have_value('110000')
        page.get_by_label('Planned for Photos and film').fill('80000')
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=4')
        lines = {c['name']: c for c in budget()['categories']}
        assert len(budget()['categories']) == 3 and lines['Photos and film']['budget'] == 80000, lines
    check('onboarding: Back to step 3 shows what was saved, and Continue adds nothing twice', back_to_three)
    def step_four_mobile():
        page.set_viewport_size(MOBILE)
        try:
            expect(page.get_by_label('Source name').first).to_be_visible()
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert h <= 2, f'horizontal overflow {h}px'
            page.screenshot(path=str(SHOTS / 'mobile-onboarding-sources.png'), full_page=True)
            page.get_by_role('button', name='Back').click(); page.wait_for_url('**/onboarding?step=3')
            expect(page.get_by_label('Planned for Engagement')).to_be_visible()
            h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert h <= 2, f'horizontal overflow {h}px'
            page.screenshot(path=str(SHOTS / 'mobile-onboarding-budget.png'), full_page=True)
            page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=4')
        finally:
            page.set_viewport_size(DESKTOP)
    check('mobile onboarding: steps 3 and 4 fit the screen', step_four_mobile)
    def sources_saved():
        names = page.get_by_label('Source name')
        names.nth(0).fill('Joel and Tara')
        page.get_by_role('button', name="Remove Groom's family").click()
        page.get_by_label('Add a source').fill('Savings'); page.get_by_label('Add a source').press('Enter')
        page.get_by_label("Contribution from Bride's family").fill('300000')
        page.get_by_label('Contribution from Savings').fill('200000')
        page.get_by_test_id('onb-next').click()
        page.wait_for_function("() => !location.search.includes('step=4')")
        b = budget()
        assert [x['name'] for x in b['sources']] == ['Joel and Tara', "Bride's family", 'Savings'], b['sources']
        by_id = {x['id']: x['name'] for x in b['sources']}
        pledged = sorted((by_id[c['sourceId']], c['amount']) for c in b['contributions'])
        assert pledged == [("Bride's family", 300000), ('Savings', 200000)], pledged
        page.wait_for_url('**/onboarding?step=5')
        expect(page.get_by_role('heading', name='Invite your partner')).to_be_visible()
        assert not api('GET', '/workspace').json().get('onboardedAt')
    check('onboarding step 4: saves the Sources and Contributions, then goes on to step 5', sources_saved)
    def invite():
        email = page.get_by_test_id('onb-partner-email')
        email.fill('tara@')
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('alert')).to_have_text('Enter a valid email address.')
        email.fill('tara@forever.localhost')
        page.screenshot(path=str(SHOTS / 'onboarding-invite.png'), full_page=True)
        no_overflow_mobile('mobile-onboarding-invite.png')
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('heading', name='Your personal prep')).to_be_visible()
        invites = api('GET', '/invites').json()
        assert [(i['email'], i['role']) for i in invites] == [('tara@forever.localhost', 'partner')], invites
        # Back shows the pending Invite; Continue doesn't send it twice.
        page.get_by_role('button', name='Back').click()
        expect(page.get_by_test_id('onb-partner-invited')).to_contain_text('tara@forever.localhost')
        page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('heading', name='Your personal prep')).to_be_visible()
        assert len(api('GET', '/invites').json()) == 1
    check('onboarding step 5: invites the partner once, and Back shows the pending invite', invite)
    def skip_invite():
        page.get_by_role('button', name='Back').click()
        page.get_by_test_id('onb-partner-invited').get_by_role('button', name='Change').click()
        page.get_by_test_id('onb-partner-email').fill(''); page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('heading', name='Your personal prep')).to_be_visible()
        left = api('GET', '/invites').json(); assert left == [], left
    check('onboarding step 5: cancelled and left empty, it is skipped', skip_invite)
    def prep():
        expect(page.get_by_test_id('onb-prep-visibility')).to_contain_text('title and progress')
        for name in ('Fitness', 'Skin', 'Hair'):
            page.get_by_role('button', name=name, exact=True).click()
        page.get_by_role('button', name='Hair', exact=True).click()  # changed their mind
        page.get_by_label('Add your own').fill('Learn to dance'); page.get_by_label('Add your own').press('Enter')
        expect(page.get_by_role('button', name='Learn to dance')).to_have_attribute('aria-pressed', 'true')
        page.screenshot(path=str(SHOTS / 'onboarding-prep.png'), full_page=True)
        no_overflow_mobile('mobile-onboarding-prep.png')
        page.get_by_test_id('onb-next').click(); page.wait_for_url(BASE + '/')
        goals = [g for g in api('GET', '/me/goals').json() if not g.get('shared')]
        assert sorted((g['title'], g['visibility']) for g in goals) == [('Fitness', 'visible'), ('Learn to dance', 'visible'), ('Skin', 'visible')], goals
        me = api('GET', '/me').json()
        assert me['personalOnboardedAt'], me
        ws = me['workspace']
        assert ws['onboardedAt'] and ws['onboardingSkipped'] is False, ws
    check('onboarding step 6: each pick is a Visible goal, then Finish ends Onboarding', prep)
    def goals_after():
        page.goto(BASE + '/goals'); settle(page)
        mine = page.get_by_test_id('personal-goals')
        for title in ('Fitness', 'Skin', 'Learn to dance'):
            expect(mine.get_by_text(title, exact=True)).to_be_visible()
        page.get_by_role('button', name='Delete Learn to dance').click()
        page.get_by_test_id('confirm-yes').click(); page.wait_for_timeout(800)
        assert sorted(g['title'] for g in api('GET', '/me/goals').json()) == ['Fitness', 'Skin']
    check('onboarding: the prep goals are in My space, and deletable', goals_after)
    def sheet():
        page.goto(BASE + '/budget?view=sheet'); settle(page); page.wait_for_timeout(1000)
        lines = page.get_by_test_id('budget-sheet').locator('td[data-cell^="cat-"][data-cell$=":item"]')
        expect(lines).to_contain_text(['Engagement', 'Photos and film', 'Outfits and grooming'])
        expect(lines).to_have_count(3)
        expect(page.get_by_test_id('target-combined')).to_contain_text('15,00,000')
        expect(page.get_by_test_id('target-joel')).to_contain_text('1,10,000')
        expect(page.get_by_test_id('sources').locator('b')).to_have_text(['Joel and Tara', "Bride's family", 'Savings'])
        expect(page.get_by_label("Pledged by Bride's family")).to_have_value('300000')
        expect(page.get_by_label('Pledged by Joel and Tara')).to_have_value('')
    check('onboarding: the budget sheet afterwards has the plan, the Target and the Sources', sheet)
    def dashboard():
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_test_id('countdown')).to_have_attribute('role', 'timer')
        expect(page.get_by_test_id('wedding-line')).to_contain_text("St. Mary's Church")
        page.goto(BASE + '/onboarding'); page.wait_for_url(BASE + '/')
        page.reload(); settle(page); assert page.url == BASE + '/', page.url
        assert api('GET', '/me').json()['onboarding'] is None
    check('onboarding: finished, the dashboard counts down and Onboarding never shows again', dashboard)
    def invite_later():
        page.goto(BASE + '/members'); settle(page)
        dlg = page.get_by_role('dialog', name='Invite someone')
        def roles(*want):
            page.get_by_test_id('invite-someone').click(); expect(dlg.get_by_role('tab')).to_have_text(list(want))
        everyone = ('Partner', 'Family coordinator', 'Helper')
        roles(*everyone); dlg.get_by_label('Their email').fill('partner@example.com')
        page.screenshot(path=str(SHOTS / 'members-invite-partner.png')); no_overflow_mobile('mobile-members-invite-partner.png')
        page.get_by_test_id('save-invite').click(); expect(dlg).to_have_count(0)
        expect(page.get_by_test_id('invite-row')).to_contain_text('partner@example.com')
        assert [(i['email'], i['role']) for i in api('GET', '/invites').json()] == [('partner@example.com', 'partner')]
        roles('Family coordinator', 'Helper'); page.keyboard.press('Escape'); expect(dlg).to_have_count(0)  # one is pending
        page.get_by_label('Revoke the invite for partner@example.com').click(); page.get_by_test_id('confirm-yes').click()
        expect(page.get_by_test_id('invite-row')).to_have_count(0); left = api('GET', '/invites').json(); assert left == [], left
        roles(*everyone); page.keyboard.press('Escape'); expect(dlg).to_have_count(0)
    check('members: step 5 skipped, the partner is invited from Members, and the invite revoked (#49)', invite_later)
    def rsvps():
        page.goto(BASE + '/guests'); settle(page); page.get_by_test_id('add-guest').click()
        dlg = page.get_by_role('dialog'); dlg.get_by_label('Guest name').fill('Asha')
        dlg.get_by_label('RSVP Church wedding').get_by_text('Yes').click()
        expect(dlg.get_by_label('RSVP Madhuram Vaikkal')).to_have_count(0)
        page.get_by_test_id('save-guest').click(); page.wait_for_timeout(1000)
        guest = api('GET', '/guests').json()[0]
        assert guest['rsvp'] == {functions()['Church wedding']['id']: 'yes', functions()['Reception']['id']: 'pending'}, guest
        page.goto(BASE + '/checkin'); settle(page)
        expect(page.get_by_role('switch', name='Arrived Asha')).to_be_visible()
    check('onboarding: its functions take RSVPs and check-ins (#42)', rsvps)
    def manage():
        page.goto(BASE + '/events'); settle(page); page.get_by_test_id('add-function').click()
        dlg = page.get_by_role('dialog', name='Add a function')
        page.get_by_test_id('save-function').click(); expect(dlg.get_by_role('alert')).to_have_text('Give the function a name.')
        dlg.get_by_label('Function name').fill('Garden party'); dlg.get_by_label('Function date').fill('2027-02-16'); page.get_by_test_id('save-function').click()
        expect(dlg).to_have_count(0); made = functions()['Garden party']; assert made['guestEvent'] and made['date'] == '2027-02-16', made
        page.get_by_test_id('timeline').get_by_text('Garden party').click(); page.get_by_test_id('edit-function').click()
        dlg = page.get_by_role('dialog', name='Edit function')
        dlg.get_by_label('Function name').fill('Family lunch'); dlg.get_by_label('Function date').fill(''); dlg.get_by_label('Function venue').fill('The garden')
        dlg.get_by_label('Function time').fill('13:15'); dlg.get_by_label('Guests are invited').uncheck()
        page.get_by_test_id('save-function').click(); expect(page.get_by_role('heading', name='Family lunch')).to_be_visible()
        got = functions()['Family lunch']
        assert (got['id'], got.get('date'), got['time'], got['venue'], got['guestEvent']) == (made['id'], None, '13:15', 'The garden', False), got
        page.get_by_test_id('edit-function').click(); page.get_by_role('dialog', name='Edit function').get_by_role('button', name='Delete').click()
        page.get_by_test_id('confirm-yes').click(); page.wait_for_url(BASE + '/events')
        expect(page.get_by_test_id('timeline').get_by_text('Family lunch')).to_have_count(0); assert 'Family lunch' not in functions()
    check('events: a partner adds, edits and deletes a function (#42)', manage)
    def switch_on():
        for f in functions().values(): api('PATCH', f"/functions/{f['id']}", data={'guestEvent': False})
        for path in ('/checkin', '/guests'):
            page.goto(BASE + path); settle(page)
            if path == '/guests': page.get_by_test_id('add-guest').click()
            expect(page.get_by_text('No upcoming function takes RSVPs')).to_be_visible()
        page.goto(BASE + f"/events/{functions()['Church wedding']['id']}"); settle(page); page.get_by_test_id('edit-function').click()
        page.get_by_label('Guests are invited').check(); page.get_by_test_id('save-function').click(); page.wait_for_timeout(800)
        page.goto(BASE + '/guests'); settle(page); expect(page.get_by_test_id('guest-table').locator('th', has_text='Church')).to_be_visible()
        f = functions()['Church wedding']; assert (f['guestEvent'], f['date'], f['time']) == (True, '2027-02-14', '10:30'), f
    def replies():
        ids = {n: f['id'] for n, f in functions().items()}
        def switch(name, on):
            page.goto(BASE + f'/events/{ids[name]}'); settle(page); page.get_by_test_id('edit-function').click()
            page.get_by_label('Guests are invited').set_checked(on)
            if not on and name == 'Church wedding': expect(page.get_by_text('Replies so far are hidden')).to_be_visible()
            page.get_by_test_id('save-function').click(); expect(page.get_by_role('dialog')).to_have_count(0)
        def asha(edit):
            page.goto(BASE + '/guests'); settle(page); page.get_by_test_id('guest-table').get_by_text('Asha').first.click()
            dlg = page.get_by_role('dialog'); edit(dlg); page.get_by_test_id('save-guest').click(); expect(dlg).to_have_count(0)
            return api('GET', '/guests').json()[0]
        switch('Church wedding', False)
        assert asha(lambda d: d.get_by_label('Allergies').fill('peanuts'))['allergies'] == 'peanuts'  # still saveable
        switch('Church wedding', True); switch('Madhuram Vaikkal', True)
        # Asha was added while Madhuram Vaikkal took no RSVPs, and kept the church reply through the switch.
        rsvp = asha(lambda d: d.get_by_label('RSVP Madhuram Vaikkal').get_by_text('Yes').click())['rsvp']
        assert rsvp[ids['Church wedding']] == rsvp[ids['Madhuram Vaikkal']] == 'yes', rsvp
        page.goto(BASE + '/checkin'); settle(page); page.get_by_role('button', name='Madhuram Vaikkal').click()
        expect(page.get_by_role('switch', name='Arrived Asha')).to_be_visible()
    check('events: a function made without RSVPs can be switched to take them (#42)', switch_on)
    check('guests: replies work after a function is switched off and on (#42)', replies)
    def header_countdown():
        header = page.get_by_test_id('header-countdown')
        days = (datetime(2027, 2, 14, 5, 0, tzinfo=timezone.utc) - datetime.now(timezone.utc)).days
        expect(header).to_have_text(f'{days} days to go')
        api('PATCH', '/workspace', data={'weddingFunctionId': None})
        page.reload(); settle(page)
        expect(page.get_by_test_id('header-countdown')).to_have_text('Set your wedding date')
        expect(page.get_by_text(re.compile(r'\d+ days to go'))).to_have_count(0)
    check('onboarding: the header counts down to The wedding, and asks for a date once it is unmarked', header_countdown)
    assert not errors, errors
    ctx.close()

def invited_preview(browser):
    """Tara, just joined by invite, mobile width: any route sends her to her own Onboarding; its welcome and both
    steps fit the screen, and none of the couple's steps is shown. Saves nothing, so the desktop run starts afresh."""
    errors = []
    ctx, page = new_page(browser, MOBILE, errors)
    def no_overflow():
        h = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        assert h <= 2, f'horizontal overflow {h}px'
    def sent_there():
        page.goto(BASE + '/budget'); page.wait_for_url(BASE + '/onboarding')
        expect(page.get_by_role('heading', name="Welcome, Tara. Let's set up your side.")).to_be_visible()
        expect(page.get_by_role('navigation', name='Primary')).to_have_count(0)
        no_overflow(); page.screenshot(path=str(SHOTS / 'mobile-onboarding-invited-welcome.png'))
    check('mobile invited partner: any route opens her Onboarding', sent_there)
    def steps():
        page.get_by_test_id('onb-start').click(); page.wait_for_url('**/onboarding?step=1')
        expect(page.get_by_text('Step 1 of 2 · Your budget')).to_be_visible()
        expect(page.get_by_test_id('onb-personal-target')).to_be_visible()
        no_overflow(); page.screenshot(path=str(SHOTS / 'mobile-onboarding-invited-target.png'), full_page=True)
        page.goto(BASE + '/onboarding?step=2'); settle(page)
        expect(page.get_by_text('Step 2 of 2 · Personal prep')).to_be_visible()
        expect(page.get_by_role('button', name='Fitness', exact=True)).to_be_visible()
        no_overflow(); page.screenshot(path=str(SHOTS / 'mobile-onboarding-invited-prep.png'), full_page=True)
        page.goto(BASE + '/onboarding?step=3'); settle(page)  # no third step: back to the welcome
        expect(page.get_by_role('heading', name=re.compile("Let's set up your side"))).to_be_visible()
    check("mobile invited partner: her two steps fit the screen, and the couple's aren't there", steps)
    assert not errors, errors
    ctx.close()

def invited_flow(browser):
    """Tara, just joined by invite, desktop: step 1 saves her personal Target, step 2 makes each pick a Visible goal
    in her My space; Finish records her personal steps, lands on the dashboard, and Onboarding never shows again.
    Joel's Onboarding was over before she joined, and stays so."""
    errors = []
    ctx, page = new_page(browser, DESKTOP, errors)
    def api(method, path, **kw):
        return page.request.fetch(BASE + '/api/v1' + path, method=method, **kw)
    def my_target():
        me = api('GET', '/me').json()['member']['id']
        return next(p['target'] for p in api('GET', '/budget').json()['targets']['partners'] if p['memberId'] == me)
    def due():
        me = api('GET', '/me').json()
        assert (me['onboarding'], me['personalOnboardedAt'], me['member']['role']) == ('personal', None, 'partner'), me
        page.goto(BASE + '/'); page.wait_for_url(BASE + '/onboarding')
        page.get_by_test_id('onb-start').click(); page.wait_for_url('**/onboarding?step=1')
        expect(page.get_by_role('heading', name='Your own budget')).to_be_visible()
        expect(page.get_by_text(re.compile('Functions|Dates and venues|Invite your partner'))).to_have_count(0)
    check('invited partner: sent to her two steps, never the couple\'s', due)
    def target():
        field = page.get_by_test_id('onb-personal-target')
        field.fill('lots'); page.get_by_test_id('onb-next').click()
        expect(page.get_by_role('alert')).to_contain_text('Enter an amount in rupees')
        assert my_target() is None
        field.fill('3.8L')
        page.screenshot(path=str(SHOTS / 'onboarding-invited-target.png'), full_page=True)
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=2')
        assert my_target() == 380000, my_target()
        page.get_by_role('button', name='Back').click(); page.wait_for_url('**/onboarding?step=1')
        expect(page.get_by_test_id('onb-personal-target')).to_have_value('380000')
        page.get_by_test_id('onb-next').click(); page.wait_for_url('**/onboarding?step=2')
    check('invited partner step 1: saves her personal Target, kept on Back', target)
    def prep():
        expect(page.get_by_test_id('onb-prep-visibility')).to_contain_text('Visible to your partner')
        for name in ('Skin', 'Mindfulness'):
            page.get_by_role('button', name=name, exact=True).click()
        page.screenshot(path=str(SHOTS / 'onboarding-invited-prep.png'), full_page=True)
        page.get_by_test_id('onb-next').click(); page.wait_for_url(BASE + '/')
        goals = [g for g in api('GET', '/me/goals').json() if not g.get('shared')]
        assert sorted((g['title'], g['visibility']) for g in goals) == [('Mindfulness', 'visible'), ('Skin', 'visible')], goals
        assert all(g['target'] is None for g in goals), goals  # their own first target starts them (#52)
        me = api('GET', '/me').json()
        assert me['onboarding'] is None and me['personalOnboardedAt'], me
    check('invited partner step 2: each pick is a Visible goal, then Finish records her personal steps', prep)
    def after():
        settle(page)
        page.goto(BASE + '/onboarding'); page.wait_for_url(BASE + '/')
        page.goto(BASE + '/goals'); settle(page)
        mine = page.get_by_test_id('personal-goals')
        for title in ('Skin', 'Mindfulness'):
            expect(mine.get_by_text(title, exact=True)).to_be_visible()
        page.get_by_role('button', name='Edit Skin').click()
        page.get_by_label('Goal title').fill('Skin: weekly facial'); page.get_by_test_id('save-goal').click(); page.wait_for_timeout(800)
        assert sorted(g['title'] for g in api('GET', '/me/goals').json() if not g.get('shared')) == ['Mindfulness', 'Skin: weekly facial']
    check('invited partner: Onboarding never shows again, and her prep goals are hers to edit', after)
    # Now a full Partner: every screen is hers, and names Joel as the other partner (#27).
    def targets():
        return api('GET', '/budget').json()['targets']['partners']
    def myspace_names_joel():
        page.goto(BASE + '/goals'); settle(page)
        expect(page.get_by_text('My space · you choose what Joel sees')).to_be_visible()
        expect(page.get_by_role('heading', name="Joel's goals & habits")).to_be_visible()
        expect(page.get_by_label('Skin: weekly facial is visible to Joel. Make it private')).to_be_visible()
        page.goto(BASE + '/grooming'); settle(page)
        expect(page.get_by_role('heading', name="Joel's plan")).to_be_visible()
        assert 'Tara' not in page.locator('main, .main').first.inner_text().replace("Tara's", ''), 'My space names Tara to herself'
    check('invited partner: My space names Joel as the other partner, never herself', myspace_names_joel)
    def her_budget_row():
        me = api('GET', '/me').json()['member']['id']
        before = {p['memberId']: p['target'] for p in targets()}
        page.goto(BASE + '/budget?view=sheet'); settle(page); page.wait_for_timeout(1000)
        expect(page.get_by_test_id('target-tara')).to_contain_text("Tara's personal budget")
        expect(page.get_by_test_id('target-joel').get_by_role('button', name=re.compile('^My personal Target'))).to_have_count(0)
        page.get_by_test_id('target-tara').get_by_role('button', name=re.compile('^My personal Target:')).click()
        page.get_by_label('My personal Target', exact=True).fill('1.5L'); page.keyboard.press('Enter')
        page.wait_for_timeout(2500)
        after = {p['memberId']: p['target'] for p in targets()}
        assert after[me] == 150000, after
        assert all(after[k] == v for k, v in before.items() if k != me), (before, after)
        page.reload(); settle(page); page.wait_for_timeout(1000)
        expect(page.get_by_test_id('target-tara')).to_contain_text('1,50,000')
    check('invited partner: her personal Target is the editable row, and "1.5L" saves to hers alone', her_budget_row)
    def shared_screens():
        page.goto(BASE + '/'); settle(page)
        expect(page.get_by_text('Mine · Tara')).to_be_visible()
        expect(page.get_by_text("Joel's", exact=True)).to_be_visible()
        expect(page.locator('.sidebar')).to_contain_text('2 members')
        page.goto(BASE + '/members'); settle(page)
        expect(page.get_by_text('Viewing as (demo)')).to_have_count(0)
        expect(page.get_by_text('Susan')).to_have_count(0)
        expect(page.locator('main, .main').first).to_contain_text('Joel')
    check('invited partner: the dashboard and members page use the API\'s couple, not the demo', shared_screens)
    assert not errors, errors
    ctx.close()

def main():
    if (SIGNED_OUT or FRESH or INVITED or NAMES or AS_ROLE) and DATA_SOURCE != 'api':
        raise SystemExit('SMOKE_AUTH=signed-out/invite-only and SMOKE_WORKSPACE=fresh/invited/names/coordinator/helper need SMOKE_DATA_SOURCE=api')
    if SIGNED_OUT and (FRESH or INVITED or NAMES or AS_ROLE):
        raise SystemExit('Pick one of SMOKE_AUTH and SMOKE_WORKSPACE')
    if DATA_SOURCE == 'api':
        use_local_api(signed_out=SIGNED_OUT, app_origin=BASE, sign_in_as=STRANGER if INVITE_ONLY else None,
                      fresh_workspace=FRESH, invited_partner=INVITED, as_role=AS_ROLE, partner_names=NAMES)
        # Vite reads them from the environment or .env.local; check both the same way.
        local = (ROOT / '.env.local').read_text() if (ROOT / '.env.local').exists() else ''
        for key in ['FOREVER_API_URL'] + ([] if SIGNED_OUT else ['FOREVER_SESSION']):
            if not (os.environ.get(key) or re.search(rf'^{key}=\S', local, re.M)):
                raise SystemExit(f'SMOKE_DATA_SOURCE=api needs {key} (see README: "Mock or API")')
    srv = None
    for _ in range(20):
        if not port_open(): break
        time.sleep(0.5)
    if port_open(): raise SystemExit(f'port {PORT} is busy; stop the other server first')
    srv = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            print(f'Data source: {DATA_SOURCE}')
            if INVITE_ONLY:
                print('Invite-only, desktop 1440x900'); invite_only_flow(browser, 'desktop', DESKTOP)
                print('Invite-only, mobile 390x844'); invite_only_flow(browser, 'mobile', MOBILE)
            elif FRESH:
                print('Fresh workspace, mobile 390x844'); onboarding_preview(browser)
                print('Fresh workspace, desktop 1440x900'); onboarding_flow(browser)
            elif INVITED:
                print('Invited partner, mobile 390x844'); invited_preview(browser)
                print('Invited partner, desktop 1440x900'); invited_flow(browser)
            elif NAMES:
                print(f'Partners named {" and ".join(NAMES)}'); names_flow(browser)
            elif AS_ROLE:
                print(f'Signed in as a {AS_ROLE}'); role_flow(browser)
            elif SIGNED_OUT:
                print('Signed out, desktop 1440x900'); signed_out_flow(browser, 'desktop', DESKTOP)
                print('Signed out, mobile 390x844'); signed_out_flow(browser, 'mobile', MOBILE)
            elif DATA_SOURCE == 'api':
                print('Tasks on the API'); tasks_flow(browser)
                print('Tasks board'); board_flow(browser)
                print('Calendar on the API'); calendar_flow(browser)
                print('Quick add'); quick_add_flow(browser)
                print('Functions'); functions_flow(browser)
                print('Shopping, documents, export and invites'); shared_fixes_flow(browser)
                print('Planning'); planning_flow(browser)
                print('Loading and requests'); loading_flow(browser)
                print('Email alerts'); alerts_flow(browser)
                print('Form errors'); form_errors_flow(browser)
                print('Today on the API'); today_flow(browser)
                print('Calendar feed on the API'); calendar_feed_flow(browser)
                print('Slack check-in on the API')
                if os.environ.get('SMOKE_API') == 'remote': print('  skipped: only the local API plays Slack')  # and it moves the challenge
                else: slack_flow(browser)
                print('Budget on the API'); budget_flow(browser)
                print('Targets on the API'); targets_flow(browser)
                print('Budget dashboard'); budget_dashboard_flow(browser)
                print('Guests on the API'); guests_flow(browser)
                print('Logistics on the API'); logistics_flow(browser)
                print('Vendors on the API'); vendors_flow(browser)
                print('Files, documents and shopping on the API'); files_flow(browser)
                print('My space on the API'); myspace_flow(browser)
                print('My space fixes'); myspace_fixes_flow(browser)
                print('Mobile fit'); mobile_fit(browser)
                print('Our Journey and the honeymoon on the API'); journey_flow(browser)
                print('Decisions on the API'); decisions_flow(browser)
                print('Coming-soon modules'); coming_soon_flow(browser)
            else:
                print('Routes at desktop 1440x900'); visit_all(browser, 'desktop', DESKTOP)
                print('Routes at mobile 390x844'); visit_all(browser, 'mobile', MOBILE)
                print('Interactions'); interactions(browser)
                print('Decisions'); decisions_flow(browser)
                print('Tasks'); tasks_flow(browser)
                print('Tasks board'); board_flow(browser)
                print('Quick add'); quick_add_flow(browser)
                print('Functions'); functions_flow(browser)
                print('Shopping, documents, export and invites'); shared_fixes_flow(browser)
                print('Planning'); planning_flow(browser)
                print('Budget dashboard'); budget_dashboard_flow(browser)
                print('Email alerts'); alerts_flow(browser)
                print('Form errors'); form_errors_flow(browser)
                print('Slack check-in'); slack_flow(browser)
                print('Mobile interactions'); mobile_checks(browser)
                print('My space fixes'); myspace_fixes_flow(browser)
                print('Mobile fit'); mobile_fit(browser)
            browser.close()
    finally:
        if srv:
            os.killpg(os.getpgid(srv.pid), signal.SIGTERM)
    print('server returncode:', srv.poll())
    print(f"\n{results['pass']} passed, {results['fail']} failed")
    for n, e in failures: print(' -', n, ':', e)
    sys.exit(1 if results['fail'] else 0)

if __name__ == '__main__':
    main()
