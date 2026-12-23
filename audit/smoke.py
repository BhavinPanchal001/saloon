import re,json,asyncio
from pathlib import Path
from playwright.async_api import async_playwright
routes=re.findall(r'path: "([^"]+)"',Path('src/router/AppRouter.jsx').read_text())
async def run():
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  sem=asyncio.Semaphore(4)
  async def test(r,w):
   async with sem:
    p=await b.new_page(viewport={'width':w,'height':850})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:120]))
    await p.route('**/*',lambda req:req.continue_() if req.request.url.startswith('http://localhost:4173/') else req.fulfill(status=503,json={'message':'Audit offline'}))
    if r not in routes[:4]:await p.add_init_script("localStorage.setItem('glowy-auth',JSON.stringify({state:{user:{id:1,role:'super_admin',name:'Audit',permissions:['*'],token:'audit'},isAuthenticated:true},version:0}))")
    await p.goto('http://localhost:4173'+re.sub(r':\w+','1',r.replace('*','/missing')))
    await p.wait_for_timeout(400)
    t=await p.locator('body').inner_text()
    print(w,r,p.url.split('4173')[-1],await p.evaluate('document.documentElement.scrollWidth-innerWidth'),len(t),errors,t[:100] if 'Unexpected Application Error' in t or not t else '-',flush=True)
    await p.close()
  await asyncio.gather(*(test(r,w) for w in [390,1440] for r in routes))
  await b.close()
asyncio.run(run())
