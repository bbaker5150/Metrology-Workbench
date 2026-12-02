// Focused source UI checks; no release build or tenant writes.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
app.commandLine.appendSwitch('remote-debugging-port', '9288');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'tasking-library-tools-'));
app.setPath('userData', path.join(output, 'profile'));
const source = `
import '/src/index.css';import '/src/app/workbench.css';import '/src/modules/uncertainty/App.css';
import React from 'react';import {createRoot} from 'react-dom/client';import axios from 'axios';
import Library from '/src/modules/uncertainty/features/instruments/components/InstrumentLibraryModal.jsx';
import Feedback from '/src/modules/uncertainty/components/modals/BugReportModal.jsx';
import ExportMenu from '/src/modules/uncertainty/components/common/SessionExportMenu.jsx';
import Converter from '/src/modules/uncertainty/components/tools/UnitConverter.jsx';
import {ThemeProvider} from '/src/shared/ThemeContext.jsx';
axios.get=async()=>({data:{canValidate:false,reviews:[]}});
document.body.classList.add('uncertainty-active');
const instruments=[{id:'meter',scope:'validated',manufacturer:'Bench',model:'Multimeter',functions:[{id:'voltage',name:'DC Voltage',unit:'mV',ranges:[{id:'range',min:0,max:100,unit:'mV',distribution:'2',tolerances:{reading:{value:.005,unit:'%',distribution:'2'},range:{high:.0035,low:-.0035,unit:'%',distribution:'2'}}}]}]}];
function Harness(){const [active,setActive]=React.useState('library');return <div className="uncertainty-module">
<button onClick={()=>setActive('library')}>Show library</button><button onClick={()=>setActive('feedback')}>Show feedback</button><button onClick={()=>setActive('converter')}>Show converter</button>
<ExportMenu onPdf={()=>window.exported='pdf'} onBackup={()=>window.exported='json'}/>
<Library isOpen={active==='library'} instruments={instruments} onClose={()=>setActive('')} />
<Feedback isOpen={active==='feedback'} onClose={()=>setActive('')} onSave={async()=>{window.reportSaved=true}} />
<Converter isOpen={active==='converter'} onClose={()=>setActive('')}/></div>}
createRoot(document.getElementById('root')).render(<ThemeProvider><Harness/></ThemeProvider>);
`;
app.whenReady().then(async()=>{
  let server,win,browser,page,status=0;
  const timer=setTimeout(()=>app.exit(1),240000);
  try{
    const {createServer}=await import('vite');
    const virtual=path.resolve('__tasking-library-tools.jsx').replaceAll('\\','/');
    server=await createServer({cacheDir:path.resolve('node_modules/.vite-tasking-december-instruments'),
      server:{host:'127.0.0.1',port:4248,strictPort:true,open:false,hmr:false},
      plugins:[{name:'tasking-library-tools',resolveId:id=>id==='/__tasking-library-tools.jsx'?virtual:undefined,
        load:id=>id===virtual?source:undefined,configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
          if(req.url!=='/__tasking-library-tools')return next();res.setHeader('Content-Type','text/html');
          res.end(await vite.transformIndexHtml(req.url,'<html><body><div id="root"></div><script type="module" src="/__tasking-library-tools.jsx"></script></body></html>'));
        });}}]});
    await server.listen();win=new BrowserWindow({show:false,width:1400,height:950,webPreferences:{offscreen:true,backgroundThrottling:false}});
    await win.loadURL('http://127.0.0.1:4248/__tasking-library-tools');
    browser=await require('playwright').chromium.connectOverCDP('http://127.0.0.1:9288');
    page=browser.contexts()[0].pages()[0];page.setDefaultTimeout(30000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const library=page.getByRole('dialog',{name:'Instrument library'});await library.waitFor({timeout:90000});
    assert.equal(await library.locator('.instrument-library-header').evaluate(el=>getComputedStyle(el).cursor),'move');
    for(const heading of await library.locator('th').all())assert.notEqual(await heading.evaluate(el=>getComputedStyle(el).cursor),'move');
    for(const dark of [false,true]){
      await page.evaluate(dark=>{document.body.classList.toggle('dark-mode',dark);document.body.classList.toggle('light-mode',!dark);},dark);
      const pill=library.locator('.instrument-range-menu .inline-menu-select-trigger').first();await pill.waitFor();
      const layout=await pill.evaluate(el=>({height:el.getBoundingClientRect().height,overflow:el.scrollHeight-el.clientHeight,
        sections:[...el.querySelectorAll('.range-summary-section')].map(section=>({text:section.textContent,bottom:section.getBoundingClientRect().bottom})),bottom:el.getBoundingClientRect().bottom}));
      assert.ok(layout.sections.length>=2,JSON.stringify(layout));
      assert.ok(layout.height>24,'Fixture must exercise a wrapped range pill');
      assert.ok(layout.overflow<=1&&layout.sections.every(section=>section.bottom<=layout.bottom+1),JSON.stringify(layout));
      await page.screenshot({path:path.join(output,`library-${dark?'dark':'light'}.png`)});
    }
    console.log('PASS library title-only drag cursor and complete range summaries in light/dark');
    await page.getByRole('button',{name:'Close instrument library'}).click();
    await page.getByRole('button',{name:'Show feedback'}).click();
    const feedback=page.locator('.bug-report-window');
    const checkFooter=async()=>{
      const geometry=await feedback.evaluate(el=>{const box=el.getBoundingClientRect(),button=el.querySelector('.bug-report-footer button').getBoundingClientRect();return {right:box.right-button.right,bottom:box.bottom-button.bottom};});
      assert.ok(geometry.right>=0&&geometry.right<25&&geometry.bottom>=0&&geometry.bottom<25,JSON.stringify(geometry));
    };
    await checkFooter();
    await feedback.evaluate(el=>{el.style.height='440px';el.querySelector('.modal-body-scrollable').scrollTop=10000;});
    await checkFooter();
    await page.screenshot({path:path.join(output,'feedback-footer.png')});
    await page.getByPlaceholder('Brief summary...').fill('Fixture feedback');await page.getByPlaceholder('Describe the issue...').fill('Fixture details');
    await page.getByRole('button',{name:'Submit report'}).click();await page.waitForFunction(()=>window.reportSaved===true);
    console.log('PASS feedback footer stays bottom-right after resizing/scrolling and submits');
    await page.getByRole('button',{name:'Show converter'}).click();
    const converter=page.getByRole('dialog',{name:'Unit converter'});
    await page.getByRole('spinbutton',{name:'Value to convert'}).fill('2');
    assert.equal(Number(await converter.getByLabel('Converted value').innerText()),2000);
    const unitBounds=await converter.locator('.conv-side').first().evaluate(el=>({input:el.querySelector('input').getBoundingClientRect().right,prefix:el.querySelector('.inline-menu-select-trigger').getBoundingClientRect().right}));
    assert.ok(Math.abs(unitBounds.input-unitBounds.prefix)<1,JSON.stringify(unitBounds));
    for(const dark of [false,true]){await page.evaluate(dark=>{document.body.classList.toggle('dark-mode',dark);document.body.classList.toggle('light-mode',!dark);},dark);await page.screenshot({path:path.join(output,`converter-${dark?'dark':'light'}.png`)});}
    await page.getByRole('button',{name:'Conversion category'}).click();await page.getByRole('option',{name:'Temperature',exact:true}).click();
    await page.getByRole('button',{name:'From unit base unit'}).click();await page.getByPlaceholder('Search units...').fill('°F');
    await page.getByRole('listbox',{name:'From unit'}).getByRole('option').first().click();
    await page.getByRole('button',{name:'To unit base unit'}).click();await page.getByPlaceholder('Search units...').fill('°C');
    await page.getByRole('listbox',{name:'To unit'}).getByRole('option').first().click();
    await page.getByRole('spinbutton',{name:'Value to convert'}).fill('32');assert.ok(Math.abs(Number(await converter.getByLabel('Converted value').innerText()))<1e-10);
    await page.getByRole('button',{name:'Temperature conversion'}).click();await page.getByRole('option',{name:/^Temperature difference/}).click();
    await page.getByRole('spinbutton',{name:'Value to convert'}).fill('1.8');assert.equal(Number(await converter.getByLabel('Converted value').innerText()),1);
    console.log('PASS shared converter controls, linear scale and absolute/difference temperature');
    await page.getByRole('button',{name:'Close unit converter'}).click();
    await page.getByRole('button',{name:'Export session',exact:true}).click();
    await page.getByRole('menuitem',{name:/Session backup/}).click();assert.equal(await page.evaluate(()=>window.exported),'json');
    await page.getByRole('button',{name:'Export session',exact:true}).click();
    await page.getByRole('menuitem',{name:/PDF report/}).click();assert.equal(await page.evaluate(()=>window.exported),'pdf');
    assert.deepEqual(errors,[]);console.log('PASS export menu dispatches both formats without errors');console.log('Artifacts:',output);
  }catch(error){console.error(error);await page?.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});status=1;}
  finally{clearTimeout(timer);await browser?.close();win?.destroy();await server?.close();app.exit(status);}
});
