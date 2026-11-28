import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const url = process.argv[2] || 'http://localhost:3000/'
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'chrome' : undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const sampleKey = 'hisaab-didi-demo-v2'
const liveKey = 'hisaab-didi-v1'
const errors = []
const btn = (page, name) => page.getByRole('button', {name, exact:true})
const click = async (scope, name) => {
  const target = btn(scope, name)
  await target.click()
  await target.page().waitForFunction(() => !document.querySelector('main[aria-busy="true"]'))
}
const saved = (page, key = sampleKey) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
const reply = (p) => p.locator('.answer p')
async function contains(p, text) { await reply(p).filter({hasText:text}).waitFor() }
async function audit(page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()
  assert.deepEqual(result.violations.map((v) => [v.id, v.nodes.map((node) => node.target)]), [])
}
try {
  const ctx = await browser.newContext({viewport:{width:1280,height:900}})
  ctx.on('page', (page) => page.on('pageerror',(e) => errors.push(e.message)))
  const p = await ctx.newPage()
  p.setDefaultTimeout(10000)
  await p.goto(url)
  await p.getByRole('heading',{name:'सुनीता का खाता'}).waitFor()
  await audit(p)
  const demoStep = async (name) => click(p.locator('.practice-body'),name)
  await click(p,'डेमो चलाएँ')
  await demoStep('मैं मैडम हूँ')
  await demoStep('सुनीता दीदी, चार हज़ार महीना, दो छुट्टी')
  await contains(p,'4,000 रुपये')
  await click(p,'Hinglish')
  await contains(p,'4,000 rupaye')
  await click(p,'हिन्दी')
  await demoStep('हाँ')
  await demoStep('मैं दीदी हूँ')
  await demoStep('हाँ')
  await contains(p,'दोनों की सहमति')
  await demoStep('इस महीने का हिसाब')
  await demoStep('ठीक है')
  assert.equal(await p.locator('.balance .btn').count(),0)
  await demoStep('मैं मैडम हूँ')
  await demoStep('ठीक है')
  await p.locator('.balance .btn').click()
  await contains(p,'पैसे नहीं कटे')
  await demoStep('नहीं, ये गलत है')
  const original = await saved(p)
  const advance = original.entries.find((r) => r.type === 'advance')
  // Tagged date may also have an attendance row early in the month.
  await p.locator('.voice-panel .options button').filter({hasText:new Intl.DateTimeFormat('hi-IN',{day:'numeric',month:'short'}).format(new Date(advance.date+'T12:00:00'))}).click()
  if (await reply(p).textContent().then((s) => s.includes('नंबर बोलिए'))) {
    await p.locator('.voice-panel .options button').filter({hasText:'पेशगी'}).click()
  }
  await p.locator('.status.disputed').waitFor()
  await p.locator('.entry-detail').filter({has:p.locator('.status.disputed')}).locator('summary').click()
  await click(p,'आपत्ति सुलझाएँ')
  await click(p,'रद्द करें')
  await demoStep('मैं दीदी हूँ')
  await demoStep('हाँ')
  await p.locator('.status.voided').waitFor()
  await demoStep('शोर वाला वाक्य'); await demoStep('शोर वाला वाक्य')
  await p.getByText('शोर ज़्यादा है। बटन दबाइए।').waitFor()
  await p.getByText('आवाज़ की जाँच',{exact:true}).click()
  await p.getByText('0.40',{exact:true}).waitFor()
  await p.getByText('en-IN',{exact:true}).waitFor()
  await demoStep('अधूरा सुनाई दिया')
  await contains(p,'मैंने सुना')
  await demoStep('नहीं, ये गलत है')
  await demoStep('दो हज़ार पेशगी दी')
  assert.match(await reply(p).textContent(),/दो, शून्य, शून्य, शून्य/)
  await demoStep('ठीक है')
  await contains(p,'माइक पर')
  await demoStep('हाँ')
  await p.locator('.status.pending').waitFor()
  assert.equal((await saved(p)).entries[0].status, 'pending')
  await click(p,'मेरा खाता खोलें')
  await p.getByRole('heading',{name:'अपना खाता शुरू करें'}).waitFor()
  await click(p,'मैं मैडम हूँ'); await click(p,'तनख़्वाह तय करें')
  await p.getByLabel('नाम',{exact:true}).fill('रीना')
  await p.getByLabel('महीने की तनख़्वाह',{exact:true}).fill('5200')
  await p.getByLabel('तय छुट्टियाँ',{exact:true}).selectOption('3')
  await click(p,'मंज़ूरी देखें')
  await click(p,'हाँ'); await click(p,'मैं दीदी हूँ'); await click(p,'हाँ')
  assert.equal((await saved(p,liveKey)).terms.name,'रीना')
  assert.equal((await saved(p,liveKey)).entries.length,0)
  await click(p,'हाज़िरी')
  const p2 = await ctx.newPage(); await p2.goto(url)
  await click(p2,'मैं मैडम हूँ'); await click(p2,'हाँ')
  await p.locator('.status.confirmed').waitFor()
  assert.equal((await saved(p,liveKey)).entries.length,1)
  await p2.close()
  await click(p,'पेशगी'); await click(p,'₹500')
  await click(p,'हाँ'); await click(p,'मैं मैडम हूँ'); await click(p,'हाँ')
  assert.equal(await p.locator('.balance-amount').textContent(),'₹4,700')
  await p.reload()
  assert.equal((await saved(p,liveKey)).terms.name,'रीना')
  await click(p,'डेमो आज़माएँ'); await click(p,'डेमो चलाएँ')
  p.once('dialog', (d)=>d.accept()); await click(p,'नमूना फिर शुरू करें')
  await p.locator('.status.pending').waitFor({state:'hidden'})
  assert.equal((await saved(p)).entries.length,3)
  assert.equal((await saved(p,liveKey)).entries.length,2)

  for (const language of ['हिन्दी','Hinglish']) {
    await click(p,language)
    for (const width of [320,375,768,1024,1440]) {
      await p.setViewportSize({width,height:812})
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),language+' overflows at '+width)
    }
    await audit(p)
  }
  await p.reload(); assert.equal(await p.locator('html').getAttribute('lang'),'hi-Latn-IN')
  await ctx.close()

  const fallback = await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'})
  await fallback.addInitScript(()=>{ window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined })
  const phone = await fallback.newPage(); await phone.goto(url)
  await phone.getByText('आवाज़ के लिए Chrome में खोलें। अभी बटन दबाइए।').waitFor()
  await click(phone,'हाज़िरी')
  await phone.evaluate(()=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v) {
      if (k.includes('demo-v2')) throw new DOMException('Quota','QuotaExceededError')
      return set.call(this,k,v)
    }
  })
  const before = await saved(phone)
  await click(phone,'अतिरिक्त काम')
  await phone.getByRole('alert').filter({hasText:'सहेजा नहीं जा सका'}).waitFor()
  assert.deepEqual(await saved(phone),before)
  await phone.evaluate((key)=>localStorage.setItem(key,'{broken'),liveKey)
  await click(phone,'मेरा खाता खोलें')
  await phone.getByRole('alert').filter({hasText:'पढ़ा नहीं जा सका'}).waitFor()
  assert.equal(await phone.evaluate((key)=>localStorage.getItem(key),liveKey),'{broken')
  await fallback.close()

  const rec = await browser.newContext({permissions:['microphone']})
  await rec.addInitScript(()=>{
    window.SpeechRecognition=class {
      start() {
        window.lastLanguage=this.lang
        this.onstart()
        if (window.silenceTest) return
        this.timer=setTimeout(()=>{
          const line=[{transcript:'आज एक्स्ट्रा बर्तन थे',confidence:.99}];line.isFinal=true
          this.onresult({results:[line],resultIndex:0})
        },600)
      }
      abort(){clearTimeout(this.timer)}
    }
    const play=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(){if(this.src.startsWith('data:audio/'))window.played=true;return play.call(this)}
  })
  const r = await rec.newPage();await r.goto(url)
  await click(r,'दबाएँ और बोलें');await click(r,'आवाज़ सहेजकर बोलें')
  await r.locator('.status.pending').waitFor()
  assert.match((await saved(r)).entries[0].audioBlob,/^data:audio\//)
  await click(r,'मैं मैडम हूँ');await click(r,'नहीं')
  await r.waitForFunction(()=>window.played===true)
  await r.locator('footer summary').first().click()
  r.once('dialog',(d)=>d.accept());await click(r,'सहेजी आवाज़ें मिटाएँ')
  await r.waitForFunction((key)=>JSON.parse(localStorage.getItem(key)).entries[0].audioBlob === null,sampleKey)
  assert.equal((await saved(r)).entries[0].audioBlob,null)
  await r.evaluate(()=>{window.silenceTest=true})
  await click(r,'दबाएँ और बोलें');await click(r,'बिना रिकॉर्डिंग बोलें')
  await contains(r,'ठीक से सुनाई नहीं दिया')
  await click(r,'दबाएँ और बोलें');await r.getByText('शोर ज़्यादा है। बटन दबाइए।').waitFor()
  await click(r,'दबाएँ और बोलें')
  assert.equal(await r.evaluate(()=>window.lastLanguage),'en-IN')
  await click(r,'सुनना बंद करें')
  assert.deepEqual(errors,[])
  console.log('Passed bilingual browser journeys, role and dispute consent, settlement, sandbox isolation, storage recovery, accessibility, responsive widths, silence fallback, capture, playback and erasure.')
} finally {await browser.close()}
