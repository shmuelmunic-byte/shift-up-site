from playwright.sync_api import sync_playwright
url = 'file:///C:/dev/shift-up-site/docs/admin-redesign/mockup.html'
with sync_playwright() as p:
    b = p.chromium.launch()
    for n, w, h in [('desktop', 1440, 1000), ('phone', 375, 812)]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
        pg.goto(url); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'mockup-{n}.png', full_page=False)
    b.close()
