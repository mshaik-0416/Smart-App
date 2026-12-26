
/* Local UI smoke test using a synthetic FHIR fixture and mocked external services.
 * This does not test the real SMART server, encryption library or remote viewer. */
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const http=require("node:http");
const path=require("node:path");
const fs=require("node:fs");
const root=path.resolve(__dirname,"..");
const server=http.createServer((req,res)=>{
 const file=path.join(root,req.url.split("?")[0]==="/"?"/index.html":req.url.split("?")[0]);
 if(!file.startsWith(root+"/")||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 res.setHeader("Content-Type",file.endsWith(".js")?"text/javascript":file.endsWith(".css")?"text/css":"text/html");res.end(fs.readFileSync(file));
});
const pt={resourceType:"Patient",id:"p1",name:[{given:["Synthetic"],family:"Sample"}],gender:"female",birthDate:"1980-01-01"};
const subject={reference:"Patient/p1"};
const obs=(id,val,date)=>({resourceType:"Observation",id,status:"final",subject,code:{coding:[{system:"http://loinc.org",code:"2093-3",display:"Cholesterol"}]},effectiveDateTime:date,valueQuantity:{value:val,unit:"mg/dL"}});
const values={Condition:[{resourceType:"Condition",id:"c1",subject,clinicalStatus:{coding:[{code:"inactive",display:"inactive"}]},code:{text:"Demo condition"}}],AllergyIntolerance:[],MedicationRequest:[{resourceType:"MedicationRequest",id:"rx",subject,status:"active",intent:"order",medicationCodeableConcept:{text:"Demo medicine"}}],Immunization:[],Observation:[obs("one",120,"2020-01-01"),obs("two",140,"2021-01-01")]};
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
 try {
 const page=await browser.newPage({viewport:{width:1260,height:900}});const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 const stub=`window.FHIR={oauth2:{ready:()=>Promise.resolve({state:{serverUrl:"https://launch.smarthealthit.org/v/r4/sim/demo/fhir",scope:"launch/patient patient/Observation.read",tokenResponse:{scope:"launch/patient patient/Observation.read"}},patient:{id:"p1",read:()=>Promise.resolve(${JSON.stringify(pt)})},request:(url)=>{const values=${JSON.stringify(values)};const items=values[url.split("?")[0]]||[];return Promise.resolve({entry:items.map(resource=>({resource}))});}})}};`;
 await page.route("https://cdn.jsdelivr.net/**",async route=>{
   const u=route.request().url();
   const body=u.includes("fhirclient")?stub:u.includes("qrcodejs")?'window.QRCode=function(holder){holder.textContent="MOCK QR";};QRCode.CorrectLevel={M:0};':'export class CompactEncrypt {constructor(value){window.__mockEncryptedInput=new TextDecoder().decode(value);}setProtectedHeader(){return this;}async encrypt(){return "mock-ciphertext";}}';
   await route.fulfill({contentType:"text/javascript",headers:{"access-control-allow-origin":"*"},body});
 });
 await page.route("https://api.vaxx.link/**",r=>r.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({id:"demo",managementToken:"mock"})}));
 await page.goto("http://127.0.0.1:"+server.address().port+"/");
 await page.locator("#visit-checklist").waitFor();
 assert.equal(await page.locator("#share-choice input:checked").count(),0);
 assert.match(await page.locator("#allergies-note").innerText(),/does not confirm/);
 assert.match(await page.locator("#insights-stats").innerText(),/Active problems\s+0/);
 await page.locator("#visit-checklist input").first().check();
 assert.match(await page.locator("#visit-checklist").innerText(),/1 of 4 complete/);
 await page.locator("#share").click();assert.match(await page.locator("#share-status").innerText(),/Choose at least one/);
 await page.locator('#share-choice input[value="medications"]').check();
 await page.locator("#share").click();
 await page.locator("#share-open").waitFor();
 assert.match(await page.locator("#share-open").getAttribute("href"),/viewer.tcpdev.org/);
 const shared=await page.evaluate(()=>JSON.parse(window.__mockEncryptedInput));
 assert.ok(shared.entry.some(e=>e.resource.resourceType==="MedicationRequest"));
 assert.ok(!shared.entry.some(e=>e.resource.resourceType==="Observation"));
 await page.locator('#share-choice input[value="results"]').check();
 assert.equal(await page.locator("#share-link").isVisible(),false);
 assert.equal(await page.locator("#share-open").isVisible(),false);
 assert.equal(await page.locator("#qr").isVisible(),false);
 assert.match(await page.locator("#share-status").innerText(),/not revoked/);
 await page.locator("#share-choice").scrollIntoViewIfNeeded();
 await page.screenshot({path:process.env.SMOKE_SCREENSHOT||"/tmp/myvisit-share-smoke.png"});
 assert.deepEqual(errors,[]);
 console.log("PASS: mocked launch, data display, checklist, explicit sharing opt-in, recipient link, withheld results, stale link removal; no browser errors.");
 } finally {await browser.close(); server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
