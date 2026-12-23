#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.58.0", "pillow>=11"]
# ///
"""Records the README's product tour and screenshots from Variant A's mock mode.

    uv run scripts/record-demo.py            # everything, into docs/media/
    uv run scripts/record-demo.py video      # tour.mp4 and tour.webp only
    uv run scripts/record-demo.py stills     # the screenshots only
    uv run scripts/record-demo.py video --only budget --keep /tmp/takes
                                             # re-record one scene, reusing the others kept there

Needs uv, ffmpeg, Chromium for this Playwright (`uv run --with playwright==1.58.0
playwright install chromium`) and `npm install` in apps/variant-a-editorial.

It builds the app in mock mode, serves it on a free port and records only that:
the demo couple, never the API. Time is virtual. The page's clock and every
animation are moved on by one frame between screenshots, so the video is smooth
however slow the machine is, and "today" is always the mock's 8 December 2026.
Each scene starts from the untouched demo data in its own browser, so they record
in parallel. The cursor, captions, zooms and phone frames are drawn on afterwards.

Controls that exist only in mock mode (search, the assistant, notifications) and
modules the API doesn't back yet are hidden, so what is shown is what is live.
"""
import argparse
import base64
import io
import json
import multiprocessing as mp
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter
from playwright.sync_api import Page, sync_playwright

REPO = Path(__file__).resolve().parent.parent
APP = REPO / 'apps/variant-a-editorial'
MEDIA = REPO / 'docs/media'

FPS = 30
W, H = 1920, 1200          # the video
BAND = 140                 # the caption strip along the bottom
VIEW = (1440, 795)         # the app's viewport, drawn at W x (H - BAND)
CONTENT = (862, 1.245)     # a zoom that leaves out exactly the sidebar: its centre and scale
PHONE = (390, 844)
NOW = '2026-12-08T09:30:00+05:30'
IVORY, INK, MUTE, KASAVU = '#FBF8F3', '#1F1D1A', '#6E675F', '#B08D57'
XFADE = 0.5

HIDE = """
.topbar .search, [aria-label="Open AI assistant"], .topbar div:has(> [aria-label="Notifications"]),
[data-module="Inspiration"], [data-module="Life after the wedding"], [data-module="AI assistant"],
a[href="/inspiration"], a[href="/after"], a[href="/assistant"] { display: none !important; }
::-webkit-scrollbar { display: none; }
"""
HIDE_NAMED = ['AI assistant', 'Replay onboarding', 'Nudge Tara']
INIT = """
document.addEventListener('DOMContentLoaded', () => {
  const style = document.createElement('style'); style.textContent = %s; document.head.append(style);
  const names = %s, hide = () => { for (const el of document.querySelectorAll('button, a, label'))
    if (names.includes(el.textContent.trim())) el.style.display = 'none'; };
  new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
});
""" % (json.dumps(HIDE), json.dumps(HIDE_NAMED))

# Moves CSS and Web Animations on by `ms`; the page's own timers are moved by Playwright's clock.
STEP = """ms => { for (const a of document.getAnimations()) {
  if (a.timeline !== document.timeline) continue;  // driven by the scroll, not by time
  if (a.playState === 'finished' || a.playState === 'idle') continue;
  if (a.__t === undefined) { a.__t = 0; a.pause(); }
  a.__t += ms;
  const end = a.effect.getComputedTiming().endTime;
  if (a.__t >= end) { try { a.finish(); } catch { a.currentTime = a.__t; } } else a.currentTime = a.__t;
} }"""


# ---------------------------------------------------------------- the app

class Server:
    def __enter__(self):
        subprocess.run(['npm', 'run', 'build'], cwd=APP, check=True, stdout=subprocess.DEVNULL,
                       env={**os.environ, 'VITE_DATA_SOURCE': 'mock'})
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        self.url = f'http://127.0.0.1:{port}'
        self.proc = subprocess.Popen(
            ['node_modules/.bin/vite', 'preview', '--port', str(port), '--strictPort', '--host', '127.0.0.1'],
            cwd=APP, stdout=subprocess.DEVNULL)
        for _ in range(60):
            try:
                urllib.request.urlopen(self.url).close()
                return self
            except OSError:
                time.sleep(0.25)
        self.proc.terminate()
        raise SystemExit('the preview server did not start')

    def __exit__(self, *_):
        self.proc.terminate()
        self.proc.wait()


def context(browser, size, scale, **kw):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=scale,
                              timezone_id='Asia/Kolkata', locale='en-GB', **kw)
    ctx.add_init_script(INIT)
    return ctx


# ---------------------------------------------------------------- drawing

def ease(t):
    return 4 * t ** 3 if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


def cursor_sprite(size=46):
    s = size * 6
    img = Image.new('RGBA', (s, s))
    k = s / 24
    pts = [(5, 3), (5, 19.2), (9.1, 15.4), (11.7, 21.4), (14.3, 20.3), (11.7, 14.5), (17.2, 14.2)]
    poly = [(x * k, y * k) for x, y in pts]
    shadow = Image.new('RGBA', (s, s))
    ImageDraw.Draw(shadow).polygon([(x + k * .4, y + k * .8) for x, y in poly], fill=(31, 29, 26, 110))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(k * .7)))
    d = ImageDraw.Draw(img)
    d.line(poly + poly[:2], fill='white', width=int(k * 2.4), joint='curve')
    d.polygon(poly, fill=INK)
    return img.resize((size, size), Image.LANCZOS), (5 / 24 * size, 3 / 24 * size)


def dot_sprite(r, alpha):
    img = Image.new('RGBA', (r * 8, r * 8))
    ImageDraw.Draw(img).ellipse((4, 4, r * 8 - 4, r * 8 - 4), fill=(181, 88, 74, alpha))
    return img.resize((r * 2, r * 2), Image.LANCZOS)


CSS = f"""<style>*{{margin:0;box-sizing:border-box}} body{{background:transparent!important;color:{INK};width:{W}px}}
.band{{height:{BAND}px;padding:0 64px;display:flex;align-items:center;gap:44px}}
.band h2{{font:500 50px/1.1 'Playfair Display';white-space:nowrap}} .band i{{width:1px;height:56px;background:{KASAVU}}}
.band p{{font:400 27px/1.35 Inter;color:{MUTE}}}
.card{{height:{H}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:{IVORY}}}
.card h1{{font:500 128px/1.12 'Playfair Display';letter-spacing:-.01em}} .card p{{font:400 36px/1.5 Inter;color:{MUTE};margin-top:30px}}
.card hr{{width:340px;height:7px;border:solid {KASAVU};border-width:2px 0;margin:46px 0 16px}}
.card small{{font:500 22px/1 Inter;letter-spacing:.16em;text-transform:uppercase;color:{MUTE};margin-bottom:38px}}</style>"""


def render_text(page: Page, url, html, height):
    if page.url == 'about:blank':
        page.goto(url)
        page.wait_for_timeout(500)
    page.evaluate("""async h => { document.documentElement.style.background = 'transparent'; document.body.innerHTML = h;
        await Promise.all(['500 40px "Playfair Display"', '400 20px Inter', '500 20px Inter'].map(f => document.fonts.load(f))); }""", CSS + html)
    png = page.screenshot(omit_background=True, clip={'x': 0, 'y': 0, 'width': W, 'height': height})
    return Image.open(io.BytesIO(png)).convert('RGBA')


class Take:
    """One scene: moves the pages on a frame at a time and pipes the drawn frames to ffmpeg."""

    def __init__(self, browser, url, out):
        self.url, self.browser = url, browser
        self.text = browser.new_page(viewport={'width': W, 'height': H})
        self.n, self.cdp = 0, {}
        self.band, self.old_band, self.band_t = None, None, 1.0
        self.ff = subprocess.Popen(
            ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
             '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', '-pix_fmt', 'yuv444p', str(out)], stdin=subprocess.PIPE)

    def open(self, path, size, scale, **kw):
        page = context(self.browser, size, scale, **kw).new_page()
        page.clock.install(time=NOW)
        page.goto(self.url + path)
        page.evaluate('document.fonts.ready')
        page.clock.pause_at(NOW.replace(':00+', ':12+'))
        return page

    def tick(self, pages):
        for p in pages:
            p.clock.run_for(34 if self.n % 3 == 0 else 33)
            p.evaluate(STEP, 1000 / FPS)

    def shot(self, page, size, scale):
        cdp = self.cdp.get(page) or self.cdp.setdefault(page, page.context.new_cdp_session(page))
        # A clip is measured from the top of the document, not of the window.
        x, y = page.evaluate('[scrollX, scrollY]')
        data = cdp.send('Page.captureScreenshot', {'format': 'png', 'optimizeForSpeed': True, 'clip': {
            'x': x, 'y': y, 'width': size[0], 'height': size[1], 'scale': scale}})
        return Image.open(io.BytesIO(base64.b64decode(data['data']))).convert('RGB')

    def caption(self, title, sub):
        self.old_band = self.band
        self.band = render_text(self.text, self.url, f'<div class="band"><h2>{title}</h2><i></i><p>{sub}</p></div>', BAND)
        self.band_t = 1.0 if self.old_band is None else 0.0

    def draw_band(self, frame):
        self.band_t = min(1, self.band_t + 1 / (0.45 * FPS))
        for img, a in ((self.old_band, 1 - self.band_t * 2), (self.band, self.band_t * 2 - 1 if self.old_band else 1)):
            if img and a > 0:
                layer = img if a >= 1 else Image.merge('RGBA', (*img.split()[:3], img.getchannel('A').point(lambda v, a=a: int(v * a))))
                frame.paste(layer, (0, H - BAND), layer)
        ImageDraw.Draw(frame).line((0, H - BAND, W, H - BAND), fill='#E7E0D5', width=2)

    def write(self, frame):
        self.ff.stdin.write(frame.tobytes())
        self.n += 1

    def close(self):
        self.ff.stdin.close()
        if self.ff.wait():
            raise SystemExit('ffmpeg failed')


class Desktop(Take):
    def __init__(self, *a, path):
        super().__init__(*a)
        self.page = self.open(path, VIEW, 2)
        self.x, self.y = 1180.0, 730.0
        self.cam = self.cam_from = self.cam_to = (VIEW[0] / 2, VIEW[1] / 2, 1.0)
        self.cam_t, self.cam_len = 1.0, 1.0
        self.clicked = 99
        self.down = False
        self.cursor, self.hot = cursor_sprite()
        self.page.mouse.move(self.x, self.y)
        self.tick_only(2.2)

    def tick_only(self, seconds):
        for _ in range(int(seconds * FPS)):
            self.tick([self.page])
            self.n += 1

    def frame(self):
        self.tick([self.page])
        if self.cam_t < 1:
            self.cam_t = min(1, self.cam_t + 1 / (self.cam_len * FPS))
            k = ease(self.cam_t)
            self.cam = tuple(a + (b - a) * k for a, b in zip(self.cam_from, self.cam_to))
        cx, cy, z = self.cam
        vw, vh = VIEW[0] / z, VIEW[1] / z
        left = min(max(cx - vw / 2, 0), VIEW[0] - vw)
        top = min(max(cy - vh / 2, 0), VIEW[1] - vh)
        img = self.shot(self.page, VIEW, 2)
        r = img.width / VIEW[0]
        box = (left * r, top * r, (left + vw) * r, (top + vh) * r)
        frame = Image.new('RGB', (W, H), IVORY)
        frame.paste(img.resize((W, H - BAND), Image.LANCZOS, box=box), (0, 0))
        s = W / vw
        px, py = (self.x - left) * s, (self.y - top) * s
        self.clicked += 1
        if self.clicked < 14:
            t = self.clicked / 14
            dot = dot_sprite(int(14 + 34 * ease(t)), int(120 * (1 - t)))
            frame.paste(dot, (int(px - dot.width / 2), int(py - dot.height / 2)), dot)
        frame.paste(self.cursor, (round(px - self.hot[0]), round(py - self.hot[1])), self.cursor)
        self.draw_band(frame)
        self.write(frame)

    def hold(self, seconds):
        for _ in range(max(1, round(seconds * FPS))):
            self.frame()

    def zoom(self, x, y, z, seconds=1.2):
        """Starts the camera moving; it carries on under whatever comes next."""
        self.cam_from, self.cam_to, self.cam_t, self.cam_len = self.cam, (x, y, z), 0.0, seconds

    def close_in(self, y, seconds=1.3):
        """Fills the frame with the page, without the sidebar."""
        self.zoom(CONTENT[0], y, CONTENT[1], seconds)

    def wide(self, seconds=1.1):
        self.zoom(VIEW[0] / 2, VIEW[1] / 2, 1.0, seconds)

    def at(self, target, dx=0.5, dy=0.5):
        if isinstance(target, tuple):
            return target
        loc = self.page.locator(target).first if isinstance(target, str) else target
        b = loc.bounding_box()
        return b['x'] + b['width'] * dx, b['y'] + b['height'] * dy

    def move(self, target, seconds=0.8, dx=0.5, dy=0.5):
        x0, y0 = self.x, self.y
        x1, y1 = self.at(target, dx, dy)
        steps = max(2, round(seconds * FPS))
        bow = min(40, abs(x1 - x0) * .06)
        for i in range(1, steps + 1):
            t = ease(i / steps)
            self.x = x0 + (x1 - x0) * t
            self.y = y0 + (y1 - y0) * t - bow * 4 * t * (1 - t)
            self.page.mouse.move(self.x, self.y)
            self.frame()

    def click(self, target, seconds=0.8, dx=0.5, dy=0.5, after=0.5):
        self.move(target, seconds, dx, dy)
        self.hold(0.12)
        self.page.mouse.down()
        self.clicked = 0
        self.hold(0.07)
        self.page.mouse.up()
        self.hold(after)

    def scroll(self, to, seconds=1.2):
        """`to` is a position, or a selector to bring to 110 px from the top."""
        y0 = self.page.evaluate('scrollY')
        if isinstance(to, str):
            to = y0 + self.page.locator(to).first.bounding_box()['y'] - 110
        to = min(to, self.page.evaluate('document.documentElement.scrollHeight - innerHeight'))
        steps = round(seconds * FPS)
        for i in range(1, steps + 1):
            self.page.evaluate('y => scrollTo(0, y)', y0 + (to - y0) * ease(i / steps))
            self.frame()

    def scroll_in(self, selector, by, seconds=0.8):
        """Scrolls a panel that scrolls on its own."""
        box = self.page.locator(selector)
        y0, steps = box.evaluate('el => el.scrollTop'), round(seconds * FPS)
        for i in range(1, steps + 1):
            box.evaluate('(el, y) => { el.scrollTop = y; }', y0 + by * ease(i / steps))
            self.frame()

    def type(self, text, per=2):
        for ch in text:
            self.page.keyboard.type(ch)
            for _ in range(per):
                self.frame()


# ---------------------------------------------------------------- the scenes

def home(t: Desktop):
    t.caption('One home for the wedding', 'A live countdown, then the month ahead')
    t.hold(0.5)
    t.close_in(320, 1.5)
    t.hold(1.5)
    t.wide(1.3)
    t.scroll('#cal-h', 1.6)
    t.click('[data-date="2026-12-12"]', 0.9, dy=.75, after=0.3)
    t.scroll(t.page.evaluate("scrollY + document.querySelector('[data-testid=day-panel]').getBoundingClientRect().top - 430"), 1.2)
    t.hold(1.2)


def budget(t: Desktop):
    page = t.page
    tab = lambda name: page.get_by_role('tab', name=name)
    t.caption('The budget at a glance', 'Planned, committed and paid, against your target')
    t.hold(0.5)
    t.close_in(319)
    t.hold(1.5)
    t.caption('Whose part is it?', 'Combined, the groom’s part or the bride’s part')
    t.click(tab("Groom's part"), 0.9, after=1.0)
    t.click(tab("Bride's part"), 0.5, after=1.0)
    t.click(tab('Combined'), 0.6, after=0.3)
    t.wide(1.0)
    t.caption('Click anything to filter', 'Pick a line, a part or a source and the rest follows')
    t.scroll('.bd-panel', 1.0)
    t.click('[data-testid="budget-line"]:has-text("Outfits and grooming")', 0.7, dx=.12, after=1.5)
    t.click('[data-testid="budget-filters"] button:text-is("Clear")', 0.6, after=0.2)
    t.caption('The sheet is a click away', 'Edit any cell, and add columns of your own')
    t.scroll(0, 0.8)
    t.click(tab('Sheet'), 0.6, after=0.4)
    # Far enough down that the sheet needn't scroll itself to keep the edited cell clear of the top bar.
    t.scroll(page.evaluate("scrollY + document.querySelector('.xl').getBoundingClientRect().top - 215"), 1.0)
    cell = page.locator('tr.item:has-text("Lunch for 150") td.cell, tr:has-text("Lunch for 150") td.cell').nth(1)
    t.close_in(300, 1.0)
    t.move(cell, 0.8)
    page.mouse.dblclick(t.x, t.y)
    t.clicked = 0
    t.hold(0.3)
    page.keyboard.press('ControlOrMeta+a')
    t.type('115000', 3)
    t.hold(0.2)
    page.keyboard.press('Enter')
    t.move((t.x + 150, t.y + 60), 0.5)
    t.hold(0.9)


def tasks(t: Desktop):
    t.caption('Tasks on a board', 'Drag a card along, or use its Move button')
    t.hold(0.6)
    t.close_in(390)
    card = '[data-task-card="t2"]'
    for dx, dy in ((385, 30), (375, 12)):
        t.move(card, 1.0, dx=.4, dy=.45)
        t.hold(0.2)
        t.page.mouse.down()
        t.clicked = 0
        t.hold(0.15)
        x, y = t.x, t.y
        t.move((x + 8, y + 3), 0.15)
        t.move((x + dx, y + dy), 1.2)
        t.hold(0.3)
        t.page.mouse.up()
        t.hold(0.8)
    t.hold(0.5)


def decisions(t: Desktop):
    page = t.page
    t.caption('Decisions, and why', 'What you weighed, what you chose, who decided')
    t.hold(0.7)
    t.click(page.get_by_role('button', name='Choose: '), 0.8, after=0.5)
    t.click(page.get_by_label('Chosen option 1', exact=True), 0.7, after=0.4)
    t.scroll_in('.drawer-body', 240)
    t.click(page.get_by_label('Reason'), 0.6, after=0.2)
    t.type('We loved their church light, and they stay for lunch.', 1)
    t.hold(0.4)
    t.click('[data-testid="save-decision"]', 0.7, after=0.9)
    t.hold(1.2)


def challenge(t: Desktop):
    page = t.page
    t.caption('The Forever Challenge', 'A daily routine for each of you, up to the wedding')
    t.hold(1.6)
    t.caption('Add your own rules', 'Three are the same for everyone; the rest are yours')
    t.scroll(page.evaluate("document.querySelector('[data-testid=add-rule]').getBoundingClientRect().top + scrollY - 580"), 1.1)
    t.close_in(480, 1.0)
    t.click(page.get_by_label('New rule label'), 0.8, after=0.1)
    t.type('Stretch for 10 minutes', 1)
    t.click('[data-testid="add-rule"]', 0.5, after=1.1)
    t.wide(0.8)
    t.caption('Choose your own length', 'Any number of days from 7 to 365')
    t.scroll(0, 0.8)
    t.click(page.get_by_role('link', name='Setup'), 0.6, after=0.9)
    t.close_in(476, 0.9)
    t.click(page.get_by_label('Number of days'), 0.7, dx=.3, after=0.1)
    page.keyboard.press('ControlOrMeta+a')
    t.type('84', 1)
    t.hold(0.3)
    t.click(page.get_by_label('I have checked with my doctor'), 0.7, after=0.1)
    t.click(page.get_by_role('button', name='Save plan'), 0.5, after=1.3)


def alerts(t: Desktop):
    page = t.page
    y = page.evaluate("document.querySelector('#email-alerts .alert-switch').getBoundingClientRect().top + scrollY - 84")
    page.evaluate('y => scrollTo(0, y)', y)
    t.tick_only(0.5)
    t.caption('Email alerts, when you want them', 'One email a day, with what is coming up')
    t.hold(0.8)
    t.click('#email-alerts .alert-switch', 0.9, dx=.08, after=0.7)
    t.click('[data-testid="alert-kind-vendor_payment"] button:has-text("30 days")', 0.8, after=1.0)
    t.caption('Or check in from Slack', 'Answer in your own words and your day is logged')
    t.scroll('[data-testid="slack-checkin"]', 1.3)
    t.click(page.get_by_role('button', name='Link Slack'), 0.7, after=1.0)
    t.click(page.get_by_role('button', name="I've sent it"), 0.7, after=1.3)


class Phones(Take):
    SCALE = 2.5

    def __init__(self, *a):
        super().__init__(*a)
        self.pages = [self.open(p, PHONE, self.SCALE, is_mobile=False, has_touch=True) for p in ('/', '/budget', '/challenge')]
        self.h = 960
        self.w = round(self.h * PHONE[0] / PHONE[1])
        self.pages[2].evaluate("document.querySelector('[aria-label=\"Toggle theme\"]').click()")
        self.taps = {}
        for _ in range(66):
            self.tick(self.pages)
            self.n += 1
        big = Image.new('L', (self.w * 4, self.h * 4))
        ImageDraw.Draw(big).rounded_rectangle((0, 0, self.w * 4 - 1, self.h * 4 - 1), 56 * 4, fill=255)
        self.mask = big.resize((self.w, self.h), Image.LANCZOS)
        gap = 120
        x0 = (W - 3 * self.w - 2 * gap) // 2
        self.pos = [(x0 + i * (self.w + gap), (H - BAND - self.h) // 2) for i in range(3)]
        base = Image.new('RGB', (W * 1, H), IVORY)
        ImageDraw.Draw(base).rectangle((0, 0, W, H - BAND), fill='#EFE8DC')
        shadow = Image.new('L', (W, H))
        for x, y in self.pos:
            ImageDraw.Draw(shadow).rounded_rectangle((x - 6, y + 16, x + self.w + 6, y + self.h + 22), 66, fill=70)
        shadow = shadow.filter(ImageFilter.GaussianBlur(22))
        base.paste(Image.new('RGB', (W, H), INK), (0, 0), shadow)
        ImageDraw.Draw(base).rectangle((0, H - BAND, W, H), fill=IVORY)
        edge = Image.new('L', (W * 2, H * 2))
        for x, y in self.pos:
            ImageDraw.Draw(edge).rounded_rectangle(((x - 10) * 2, (y - 10) * 2, (x + self.w + 10) * 2, (y + self.h + 10) * 2), 132, fill=255)
        base.paste(Image.new('RGB', (W, H), '#2A2622'), (0, 0), edge.resize((W, H), Image.LANCZOS))
        self.base = base

    def frame(self):
        self.tick(self.pages)
        frame = self.base.copy()
        for i, (page, (x, y)) in enumerate(zip(self.pages, self.pos)):
            img = self.shot(page, PHONE, self.SCALE).resize((self.w, self.h), Image.LANCZOS)
            if i in self.taps:
                tx, ty, age = self.taps[i]
                k = self.w / PHONE[0]
                a = 1 if age < 5 else max(0, 1 - (age - 5) / 9)
                dot = dot_sprite(int(26 + age), int(120 * a))
                img.paste(dot, (int(tx * k - dot.width / 2), int(ty * k - dot.height / 2)), dot)
                self.taps[i] = (tx, ty, age + 1)
                if a == 0:
                    del self.taps[i]
            frame.paste(img, (x, y), self.mask)
        self.draw_band(frame)
        self.write(frame)

    def hold(self, seconds):
        for _ in range(round(seconds * FPS)):
            self.frame()

    def scroll(self, moves, seconds):
        """{phone: distance}, all at once."""
        start = {i: self.pages[i].evaluate('scrollY') for i in moves}
        steps = round(seconds * FPS)
        for n in range(1, steps + 1):
            for i, d in moves.items():
                self.pages[i].evaluate('y => scrollTo(0, y)', start[i] + d * ease(n / steps))
            self.frame()

    def tap(self, i, locator):
        b = locator.bounding_box()
        x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
        self.taps[i] = (x, y, 0)
        self.hold(0.1)
        self.pages[i].mouse.click(x, y)


def phones(t: Phones):
    t.caption('And on your phone', 'Every screen, in light and dark')
    t.hold(0.9)
    t.scroll({0: 470}, 1.5)
    t.tap(1, t.pages[1].get_by_role('tab', name="Bride's"))
    t.hold(1.0)
    t.scroll({1: 330, 2: 330}, 1.5)
    t.tap(2, t.pages[2].get_by_label('Add 250 ml water'))
    t.hold(1.4)


def card(t: Take, html, seconds):
    img = render_text(t.text, t.url, f'<div class="card">{html}</div>', H).convert('RGB')
    for _ in range(round(seconds * FPS)):
        t.write(img)


def opening(t):
    card(t, '<h1>The Forever Project</h1><hr><p>A wedding-planning workspace for two</p>', 2.2)


def closing(t):
    card(t, '<h1 style="font-size:96px">Plan together.<br>Prepare individually.<br>Grow together.</h1><hr><p>The Forever Project</p>', 2.5)


SCENES = {'opening': (opening, None), 'home': (home, '/'), 'budget': (budget, '/budget'), 'tasks': (tasks, '/tasks'),
          'decisions': (decisions, '/decisions'), 'challenge': (challenge, '/challenge'), 'alerts': (alerts, '/members'),
          'phones': (phones, None), 'closing': (closing, None)}


def record(name, url, out):
    scene, path = SCENES[name]
    part = out.with_name('part-' + out.name)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        args = (browser, url, part)
        take = Desktop(*args, path=path) if path else Phones(*args) if scene is phones else Take(*args)
        scene(take)
        take.close()
        browser.close()
    part.replace(out)


# ---------------------------------------------------------------- joining and encoding

def length(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)]))


def chain(files):
    """One ffmpeg filter that crossfades the scenes into each other."""
    parts, at, last = [], length(files[0]), '0:v'
    for i, f in enumerate(files[1:], 1):
        parts.append(f'[{last}][{i}:v]xfade=transition=fade:duration={XFADE}:offset={at - XFADE:.3f}[v{i}]')
        at, last = at + length(f) - XFADE, f'v{i}'
    return ';'.join(parts), last, at


def ffmpeg(files, tail, *out):
    graph, last, _ = chain(files)
    return ['ffmpeg', '-v', 'error', '-y', *[a for f in files for a in ('-i', str(f))],
            '-filter_complex', f'{graph};[{last}]{tail}[out]', '-map', '[out]', *out]


def encode(files):
    subprocess.run(ffmpeg(files, 'scale=1600:1000:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', '29', '-profile:v', 'high',
                          '-movflags', '+faststart', '-an', str(MEDIA / 'tour.mp4')), check=True)


def encode_webp(files, width=960, fps=12, quality=55):
    """GitHub shows only images inline, so the README plays this and links to the mp4."""
    height = round(width * H / W / 2) * 2
    proc = subprocess.Popen(ffmpeg(files, f'fps={fps},scale={width}:{height}:flags=lanczos,format=rgb24', '-f', 'rawvideo', '-'),
                            stdout=subprocess.PIPE)
    frames, times, prev = [], [], None
    while len(raw := proc.stdout.read(width * height * 3)) == width * height * 3:
        img = Image.frombytes('RGB', (width, height), raw)
        # A frame that looks the same only makes the last one longer.
        if prev and max(hi for _, hi in ImageChops.difference(img, prev).getextrema()) <= 6:
            times[-1] += 1000 / fps
            continue
        frames.append(img)
        times.append(1000 / fps)
        prev = img
    if proc.wait():
        raise SystemExit('ffmpeg failed')
    edges = [0]
    for ms in times:
        edges.append(edges[-1] + ms)
    frames[0].save(MEDIA / 'tour.webp', save_all=True, append_images=frames[1:], loop=0, quality=quality, method=4,
                   duration=[round(b) - round(a) for a, b in zip(edges, edges[1:])])


def video(url, only, keep):
    takes = Path(keep) if keep else Path(tempfile.mkdtemp(prefix='forever-tour-'))
    takes.mkdir(parents=True, exist_ok=True)
    files = [takes / f'{n}.mkv' for n in SCENES]
    todo = [n for n, f in zip(SCENES, files) if n in only or (not only or not f.exists())]
    with mp.get_context('spawn').Pool(min(5, len(todo))) as pool:
        for job in [pool.apply_async(record, (n, url, takes / f'{n}.mkv')) for n in todo]:
            job.get()
    encode(files)
    encode_webp(files)
    print(f'tour: {length(MEDIA / "tour.mp4"):.1f} s')
    if not keep:
        shutil.rmtree(takes)


# ---------------------------------------------------------------- screenshots

def stills(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        def snap(name, path, size=(1440, 900), dark=False, scroll=0):
            # Reduced motion settles the headings that otherwise fade in with the scroll.
            ctx = context(browser, size, 2, reduced_motion='reduce')
            page = ctx.new_page()
            page.clock.install(time=NOW)
            page.goto(url + path)
            if dark:
                page.get_by_label('Toggle theme').click()
            page.wait_for_timeout(1500)
            page.evaluate('y => scrollTo(0, y)', scroll)
            page.mouse.move(0, 0)
            page.wait_for_timeout(700)
            img = Image.open(io.BytesIO(page.screenshot())).convert('RGB')
            img.save(MEDIA / f'{name}.webp', quality=86, method=6)
            ctx.close()

        snap('budget', '/budget', size=(1440, 1080))
        snap('budget-dark', '/budget', size=(1440, 1080), dark=True)
        snap('tasks', '/tasks')
        snap('decisions', '/decisions')
        snap('challenge', '/challenge')
        snap('guests', '/guests')
        snap('phone-home', '/', size=PHONE)
        snap('phone-budget', '/budget', size=PHONE, scroll=880)
        snap('phone-tasks', '/tasks', size=PHONE, scroll=430)
        snap('phone-challenge-dark', '/challenge', size=PHONE, dark=True)
        browser.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('what', nargs='?', choices=['all', 'video', 'stills'], default='all')
    ap.add_argument('--only', nargs='*', default=[], choices=list(SCENES), help='re-record just these scenes (with --keep)')
    ap.add_argument('--keep', help='a folder to keep the recorded scenes in')
    args = ap.parse_args()
    MEDIA.mkdir(parents=True, exist_ok=True)
    with Server() as server:
        if args.what != 'video':
            stills(server.url)
        if args.what != 'stills':
            video(server.url, args.only, args.keep)
    for f in sorted(MEDIA.iterdir()):
        print(f'{f.stat().st_size / 1e6:6.2f} MB  {f.relative_to(REPO)}')


if __name__ == '__main__':
    sys.exit(main())
