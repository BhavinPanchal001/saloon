"""Local Chromium regression check. Requires synthetic admin login and preview builds."""
import asyncio, json, os, re
from pathlib import Path
from playwright.async_api import async_playwright

routes = re.findall(r'path: "([^"]+)"', Path('src/router/AppRouter.jsx').read_text())
site = ['/', '/boutique', '/my-appointments', '/privacy-policy', '/terms-conditions']

async def run():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path='/usr/bin/chromium')
        async def sweep(width, website):
            page = await browser.new_page(viewport={'width':width, 'height':850})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)[:120]))
            page.on('response', lambda res: errors.append(f"{res.status} {res.url.split('?')[0]}") if res.status >= 400 else None)
            async def local(route):
                url = route.request.url
                if url.startswith('http://localhost:5001/api/'):
                    await route.continue_(url=url.replace('localhost:5001','127.0.0.1:5006'))
                elif url.startswith(('http://localhost:4177/', 'http://localhost:4180/')):
                    await route.continue_()
                else:
                    await route.abort()
            await page.route('**/*', local)
            origin = 'http://localhost:4180' if website else 'http://localhost:4177'
            for path in site if website else routes[:4] + ['/'] + routes[4:]:
                if not website and path == '/':
                    await page.goto(origin + '/login')
                    await page.locator('input[name=email]').fill(os.environ['AUDIT_EMAIL'])
                    await page.locator('input[name=password]').fill(os.environ['AUDIT_PASSWORD'])
                    await page.locator('button[type=submit]').click()
                    await page.wait_for_url('**/dashboard')
                errors.clear()
                await page.goto(origin + re.sub(r':\w+', '1', path.replace('*','/missing')), wait_until='domcontentloaded')
                await page.wait_for_timeout(450)
                text = await page.locator('body').inner_text()
                print(json.dumps(dict(width=width,site=website,path=path,landed=page.url.split(origin)[-1],
                    overflow=await page.evaluate('document.documentElement.scrollWidth-innerWidth'),
                    controls=await page.locator('button,input,select,textarea,a[href],[role=button]').count(),
                    length=len(text),errors=errors,crash='Unexpected Application Error' in text)),flush=True)
            await page.close()
        await asyncio.gather(*(sweep(w,s) for w in (390,1440) for s in (True,False)))
        await browser.close()

asyncio.run(run())
