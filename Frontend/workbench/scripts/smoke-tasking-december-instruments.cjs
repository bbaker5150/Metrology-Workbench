// Actual workbench shell, module, CSS and dialogs with isolated in-memory data.
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
app.disableHardwareAcceleration();
app.on("window-all-closed", () => {});
app.commandLine.appendSwitch("remote-debugging-port", "9287");
const output = fs.mkdtempSync(path.join(os.tmpdir(), "tasking-december-instruments-"));
const followupOnly = process.env.A12F_INSTRUMENT_SMOKE === '1';
app.setPath("userData", path.join(output, "profile"));
const source = `
import '/src/index.css';
import React from 'react';import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router';import axios from 'axios';
import WorkbenchShell from '/src/app/WorkbenchShell.jsx';
import UncertaintyApp from '/src/modules/uncertainty/UncertaintyApp.jsx';
import {ThemeProvider} from '/src/shared/ThemeContext.jsx';
import {NotificationProvider} from '/src/shared/NotificationContext.jsx';
const range={id:'range1',min:0,max:100,unit:'V',measuringResolution:0.01,measuringResolutionUnit:'V',measuringResolutionDistribution:'3.464',tolerances:{reading:{high:1,low:-1,unit:'%',distribution:'1.732',symmetric:true}}};
const uut={id:'u1',description:'Micrometer',measurementArea:'Length',measurementAreaId:'length',instrument:{id:'def1',manufacturer:'Bench',model:'M1',description:'Micrometer',functions:[{id:'length-fn',name:'Length',unit:'V',ranges:[range,{...range,id:"range2",min:100,max:200}]}]}};
let session={id:902,name:'September follow-up',measurementAreas:[{id:'length',name:'Length',color:'#4c9ada'}],uuts:[uut,...Array.from({length:5},(_,i)=>({...uut,id:"u"+(i+2),description:"Micrometer "+(i+2)}))],tmdes:[{...uut,id:'t1',name:'Length reference',description:'Length reference'}, {...uut,id:'t-other',measurementAreaId:'other',measurementArea:'Other',measurementAreaNames:['Other'],name:'Length reference',description:'Length reference'}],testPoints:Array.from({length:3},(_,i)=>({id:'p'+i,measurementAreaId:'length',associatedUutIds:['u1'],activeUutId:'u1',measurementType:'direct',testPointInfo:{parameter:{name:'Length',value:i===0?'123456789.123456':String(i+1),unit:i===0?'':'V'}},uutTolerance:{...range,functionId:'length-fn',functionName:'Length',rangeId:'range1'},tmdeTolerances:[],components:[{id:"manual-"+i,name:"Manual source",value:1,value_native:1,unit_native:"V",isBaseUnitValue:false,dof:null}],specifications:{}})),uncReq:{uncertaintyConfidence:95,reliability:95,reqPFA:2,calInt:12}};
session.uuts=[uut];session.tmdes=[];session.testPoints=session.testPoints.map((p,i)=>({...p,components:[],testPointInfo:{parameter:{name:'Length',value:String((i+1)*50),unit:'V'}}}));
uut.instrument.functions[0].ranges=Array.from({length:20},(_,i)=>({...range,id:'qualified-'+i,qualifierGroupId:'common-range',qualifier:{id:'q'+i,text:'Qualifier '+i,qualifier:{id:'nested'+i,text:'Ambient condition '+i}}}));
session.uuts=[uut]; session.tmdes=[{id:'t1',name:'Reference meter',measurementAreaId:'length',measurementArea:'Length',instrument:{functions:[{id:'voltage',name:'Length',ranges:[range]}]}}];
if(location.search.includes('followup')) session.tmdes[0].instrument.tmdeSecondaryUncertainties=[{id:'equation-source',name:'Thermal drift',kind:'equation',tolerance:{},dynamicDefinition:{id:'eq-def',kind:'equation',mode:'tolerance',measurementUnit:'V',outputUnit:'V',distribution:'1.732',equation:'a/3',pointVariable:'',variables:{a:{name:'Coefficient',value:'0.03'}},columns:[{id:'u',name:'Uncertainty'}],rows:[]}}];
if(location.search.includes('empty')) {session.measurementAreas=[];session.testPoints=[];session.uuts=[];session.tmdes=[];}
let issues=[];window.savedSession=()=>session;window.savedIssues=()=>issues;
axios.get=async url=>({data:String(url).includes('/sessions/')?[session]:String(url).includes('/uncertainty/bug_reports/')?[]:String(url).includes('/bug_reports/')?issues:[]});
axios.put=async(url,data)=>{if(String(url).includes('/sessions/'))session=structuredClone(data);return {data};};
axios.post=async(url,data)=>{if(String(url).includes('/bug_reports/')){if(window.failIssueSave){window.failIssueSave=false;throw Error('offline');}const saved={...data,id:issues.length+1,created_at:new Date().toISOString()};issues.push(saved);return {data:saved};}return {data};};
axios.patch=async(url,data)=>({data});axios.delete=async()=>({data:{}});
localStorage.setItem('uncertalytics.uiPreferences.v1:902',JSON.stringify({expandedFunctions:['length'],expandedUuts:['length::u1']}));
createRoot(document.getElementById('root')).render(<ThemeProvider><NotificationProvider><MemoryRouter initialEntries={['/uncertalytics']}><Routes><Route element={<WorkbenchShell/>}><Route path='/uncertalytics' element={<UncertaintyApp/>}/></Route></Routes></MemoryRouter></NotificationProvider></ThemeProvider>);
`;
app.whenReady().then(async () => {
  let server,
    win,
    browser,
    page,
    status = 0;
  const timer = setTimeout(() => app.exit(1), 360000);
  try {
    const { createServer } = await import("vite");
    const virtual = path.resolve("__tasking-december-instruments.jsx").replaceAll("\\", "/");
    server = await createServer({
      cacheDir: path.resolve("node_modules/.vite-tasking-december-instruments"),
      optimizeDeps: { force: false },
      server: { host: "127.0.0.1", port: 4247, strictPort: false, open: false, hmr: false },
      plugins: [
        {
          name: "tasking-december-instruments",
          resolveId: (id) =>
            id === "/__tasking-december-instruments.jsx" ? virtual : undefined,
          load: (id) => (id === virtual ? source : undefined),
          configureServer(vite) {
            vite.middlewares.use(async (req, res, next) => {
              if (req.url.split('?')[0] !== "/__tasking-december-instruments") return next();
              res.setHeader("Content-Type", "text/html");
              res.end(
                await vite.transformIndexHtml(
                  req.url,
                  '<html><body><div id="root"></div><script type="module" src="/__tasking-december-instruments.jsx"></script></body></html>',
                ),
              );
            });
          },
        },
      ],
    });
    await server.listen();
    win = new BrowserWindow({
      show: false,
      width: 1500,
      height: 1000,
      webPreferences: { offscreen: true, backgroundThrottling: false },
    });
    await win.loadURL(
      "http://127.0.0.1:" +
        server.httpServer.address().port +
        "/__tasking-december-instruments" + (followupOnly ? '?followup=1' : ''),
    );
    const { chromium } = require("playwright");
    browser = await chromium.connectOverCDP("http://127.0.0.1:9287");
    page = browser.contexts()[0].pages()[0];
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.getByRole("combobox", { name: "Analysis Session" }).waitFor();
    await page.locator('.point-grid-item').first().waitFor();
    await page.locator('[data-tour="tab-overview"]').click();
    if (!followupOnly) {
    const firstRange = page.locator('tr[data-range-group="uut:u1"] [data-range-cell]').first();
    await firstRange.locator('.inline-tolerance-summary').click();
    const base = page.getByRole('button', {name:'Range unit base unit'}).first();
    const minimum = page.getByPlaceholder('min', {exact:true}).first();
    await minimum.fill('0.5');
    await base.click();
    await page.waitForTimeout(150);
    await page.getByPlaceholder('Search units...').waitFor();
    assert.equal(await page.getByPlaceholder('Search units...').evaluate(el=>el===document.activeElement),true);
    await page.getByPlaceholder('Search units...').fill('A');
    const ampere=page.getByRole('listbox',{name:'Range unit'}).getByRole('option').first();
    assert.equal(await ampere.innerText(),'A\nCurrent');
    await page.getByPlaceholder('Search units...').fill('V');
    await page.getByRole('listbox',{name:'Range unit'}).getByRole('option').first().click();
    await minimum.waitFor();
    assert.equal(await base.evaluate(el=>el===document.activeElement),true);
    await page.waitForFunction(()=>String(window.savedSession().uuts[0].instrument.functions[0].ranges[0].min)==='0.5');
    assert.equal(await page.evaluate(()=>window.savedSession().uuts[0].instrument.functions[0].ranges.length),20);
    await page.screenshot({path:path.join(output,'first-unit-qualified.png')});
    await minimum.fill('0.75');
    await minimum.press('Enter');
    await page.waitForFunction(()=>String(window.savedSession().uuts[0].instrument.functions[0].ranges[0].min)==='0.75');
    assert.equal(await page.locator('tr[data-range-group="uut:u1"]').count(),20);
    // Enter commits only the field; its expanded range stays ready to edit.
    await minimum.waitFor();
    assert.equal(await minimum.evaluate(element=>element===document.activeElement),false);
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    const expression = page.getByRole('combobox',{name:'Unit expression'});
    await expression.waitFor();
    assert.equal(await expression.evaluate(el=>el===document.activeElement),true,'Custom opens ready for typing');
    assert.equal(await page.getByRole('button',{name:'Multiply',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Edit as text',exact:true}).count(),0);
    const rangeSelection = () => page.locator('tr[data-range-group="uut:u1"]').evaluateAll(rows => rows.map(row => ({ id: row.getAttribute('data-range-row-id'), selected: row.getAttribute('data-range-selected'), className: row.className })));
    const beforeEscape = await rangeSelection();
    assert.equal(beforeEscape.length, 20);
    assert.equal(await page.getByRole('dialog',{name:'Custom unit'}).getByText('Equation',{exact:true}).count(),0,'The composer has no redundant Equation heading');
    await page.keyboard.type('ft/s^2*(lb/l');
    const typingSuggestions = page.getByRole('listbox',{name:'Unit suggestions'});
    await typingSuggestions.waitFor();
    assert.equal(await expression.evaluate(element=>element===document.activeElement),true,'Autocomplete retains focus in the expression');
    assert.equal(await page.getByPlaceholder('Search units...').count(),0,'Typing suggestions use the original input');
    const suggestionBox = await typingSuggestions.locator('xpath=..').boundingBox();
    const expressionBox = await expression.boundingBox();
    assert.ok(Math.abs(suggestionBox.x-expressionBox.x)<10 && suggestionBox.y>=expressionBox.y+expressionBox.height-2,'Suggestions remain anchored under the expression');
    await page.screenshot({path:path.join(output,'custom-unit-autocomplete.png')});
    await page.evaluate(()=>document.body.classList.replace('light-mode','dark-mode'));
    await page.screenshot({path:path.join(output,'custom-unit-autocomplete-dark.png')});
    await page.evaluate(()=>document.body.classList.replace('dark-mode','light-mode'));
    await typingSuggestions.getByRole('option',{name:/^lbf(?:\s|$)/}).click();
    assert.equal(await expression.inputValue(),'ft/s^2*(lb/lbf');
    assert.equal(await expression.evaluate(element=>element===document.activeElement),true,'Choosing a suggestion keeps the raw editor focused');
    await page.waitForFunction(caret=>document.querySelector('[aria-label="Unit expression"]').selectionStart===caret,'ft/s^2*(lb/lbf'.length);
    await page.keyboard.type(')');
    await expression.press('Enter');
    await page.getByRole('button',{name:'Change unit 3: lbf',exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    await expression.press('Home');
    for (let index=0;index<'ft/s^2*(lb'.length;index+=1) await expression.press('ArrowRight');
    await typingSuggestions.waitFor();
    const typingOptions = await typingSuggestions.getByRole('option').evaluateAll(options=>options.map(option=>option.querySelector('span').textContent));
    const typingForceIndex = typingOptions.indexOf('lbf');
    assert.ok(typingForceIndex>=0,'lb prefix offers lbf');
    for (let index=0;index<=typingForceIndex;index+=1) await expression.press('ArrowDown');
    await expression.press('Enter');
    assert.equal(await expression.inputValue(),'ft/s^2*(lbf/lbf)','Keyboard autocomplete only replaces the caret token');
    await page.waitForFunction(caret=>document.querySelector('[aria-label="Unit expression"]').selectionStart===caret,'ft/s^2*(lbf'.length);
    assert.deepEqual(await rangeSelection(),beforeEscape);
    await expression.fill('lb');
    await typingSuggestions.waitFor();
    await expression.press('Escape');
    assert.equal(await typingSuggestions.count(),0);
    assert.equal(await page.getByRole('dialog',{name:'Custom unit'}).count(),1,'First Escape dismisses suggestions only');
    await expression.press('Escape');
    await page.getByRole('dialog',{name:'Custom unit'}).waitFor({state:'hidden'});
    assert.deepEqual(await rangeSelection(),beforeEscape);
    await minimum.waitFor();
    assert.equal(await page.evaluate(()=>window.savedSession().customUnits?.length || 0),0,'Autocomplete never saves until Use unit');
    console.log('PASS typed prefix autocomplete, pointer and keyboard insertion, caret recovery, and nested Escape retain the parent instrument');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.type('(m/s)^-2');
    assert.equal(await expression.inputValue(),'(m/s)^-2','Literal keyboard minus remains part of the expression');
    await expression.press('Enter');
    await page.getByRole('button',{name:'Edit unit equation'}).waitFor();
    assert.deepEqual(await rangeSelection(), beforeEscape, 'Snapping the expression retains exact range selection');
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),'(m/s)^-2');
    assert.equal(await expression.evaluate(el=>el===document.activeElement),true);
    assert.deepEqual(await rangeSelection(), beforeEscape, 'Clicking the preview to edit retains exact range selection');
    await expression.press('Escape');
    await page.getByRole('dialog',{name:'Custom unit'}).waitFor({state:'hidden'});
    assert.deepEqual(await rangeSelection(), beforeEscape, 'Closing custom composer retains exact range selection');
    await minimum.waitFor();
    assert.equal(await base.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.evaluate(()=>window.savedSession().customUnits?.length || 0),0,'Escape never saves the draft');
    console.log('PASS direct keyboard typing, negative powers, Enter/re-edit and Escape preserve the parent range and 20 expanded rows');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.type('(m/s)^-2');
    await expression.press('Tab');
    await page.getByRole('button',{name:'Edit unit equation'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Use unit'}).evaluate(el=>el===document.activeElement),true,'Blur snapping preserves focus on Use unit');
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    await expression.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('3');
    assert.equal(await expression.inputValue(),'(m/s)^-3');
    await page.getByRole('button',{name:'Use unit'}).click();
    await page.waitForFunction(()=>window.savedSession().customUnits?.includes('(m/s)^-3') && window.savedSession().uuts[0].instrument.functions[0].ranges[0].unit==='(m/s)^-3');
    await minimum.waitFor();
    assert.equal(await base.evaluate(el=>el===document.activeElement),true);
    console.log('PASS clicking Use unit saves the newest typed draft after a previous preview');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.insertText('ft/s^2*(lb/lbf)');
    assert.equal(await expression.inputValue(),'ft/s^2*(lb/lbf)','Pasted expression stays exact');
    await expression.press('Enter');
    const factorLabels = await page.getByRole('button',{name:/^Change unit /}).evaluateAll(elements=>elements.map(element=>element.getAttribute('aria-label')).sort());
    assert.deepEqual(factorLabels,['Change unit 1: ft/s²','Change unit 2: lb','Change unit 3: lbf']);
    await page.screenshot({path:path.join(output,'custom-unit-clickable.png')});
    const beforeFactorMenu = await rangeSelection();
    const compoundFactor = page.getByRole('button',{name:'Change unit 1: ft/s²',exact:true});
    for (const glyph of ['ft','s']) {
      await compoundFactor.locator('.mord').filter({hasText:new RegExp('^'+glyph+'$')}).last().click();
      await page.getByRole('listbox',{name:'Equation unit 1'}).waitFor();
      await page.getByPlaceholder('Search units...').press('Escape');
    }
    assert.deepEqual(await rangeSelection(),beforeFactorMenu);
    const denominator = page.getByRole('button',{name:'Change unit 3: lbf',exact:true});
    await denominator.evaluate(element=>{ window.factorMenuAnchor=element; });
    await denominator.focus();
    await denominator.press('Enter');
    const unitSearch = page.getByPlaceholder('Search units...');
    await unitSearch.waitFor();
    assert.equal(await page.evaluate(()=>window.factorMenuAnchor.isConnected),true,'The rendered factor remains the connected menu anchor');
    assert.equal(await unitSearch.evaluate(element=>element===document.activeElement),true);
    const factorBox = await denominator.boundingBox();
    const unitMenu = page.getByRole('listbox',{name:'Equation unit 3'}).locator('xpath=..');
    const menuBox = await unitMenu.boundingBox();
    assert.ok(Math.abs(menuBox.x-factorBox.x)<250 && menuBox.y>20,'Factor menu is anchored to the clicked unit: '+JSON.stringify({factorBox,menuBox}));
    await page.screenshot({path:path.join(output,'custom-unit-picker.png')});
    await page.evaluate(()=>document.body.classList.replace('light-mode','dark-mode'));
    await page.screenshot({path:path.join(output,'custom-unit-picker-dark.png')});
    await page.evaluate(()=>document.body.classList.replace('dark-mode','light-mode'));
    await unitSearch.press('Escape');
    assert.equal(await page.getByRole('listbox',{name:'Equation unit 3'}).count(),0);
    assert.equal(await page.getByRole('dialog',{name:'Custom unit'}).count(),1);
    assert.equal(await denominator.evaluate(element=>element===document.activeElement),true);
    assert.deepEqual(await rangeSelection(),beforeFactorMenu);
    await page.getByRole('button',{name:'Change unit 1: ft/s²',exact:true}).click();
    await unitSearch.press('Tab');
    const numerator = page.getByRole('button',{name:'Change unit 2: lb',exact:true});
    assert.equal(await numerator.evaluate(element=>element===document.activeElement),true,'Menu Tab follows source order to numerator');
    await numerator.press('Tab');
    assert.equal(await denominator.evaluate(element=>element===document.activeElement),true,'Term Tab follows source order to denominator');
    await denominator.click();
    await unitSearch.press('Tab');
    assert.equal(await page.getByRole('button',{name:'Use unit'}).evaluate(element=>element===document.activeElement),true,'Last menu Tab reaches Use unit');
    await page.getByRole('button',{name:'Change unit 1: ft/s²',exact:true}).click();
    await unitSearch.press('Shift+Tab');
    assert.equal(await page.getByRole('button',{name:'Edit unit equation'}).evaluate(element=>element===document.activeElement),true,'First menu Shift+Tab reaches Edit equation');
    await numerator.click();
    await unitSearch.waitFor();
    const factorDialog = page.getByRole('dialog',{name:'Custom unit'});
    const factorDialogBefore = await factorDialog.boundingBox();
    const factorToolbar = await factorDialog.locator('.correlation-modal-toolbar').boundingBox();
    await page.mouse.move(factorToolbar.x+80,factorToolbar.y+16);
    await page.mouse.down(); await page.mouse.move(factorToolbar.x+120,factorToolbar.y+36,{steps:4}); await page.mouse.up();
    assert.equal(await page.getByRole('listbox',{name:'Equation unit 2'}).count(),0,'Header drag dismisses the anchored menu');
    const factorDialogAfter = await factorDialog.boundingBox();
    assert.ok(factorDialogAfter.x-factorDialogBefore.x>30 && factorDialogAfter.y-factorDialogBefore.y>10,'Menu dismissal preserves toolbar dragging');
    assert.deepEqual(await rangeSelection(),beforeFactorMenu);
    console.log('PASS source-order menu Tab and header-drag dismissal preserve the equation and parent context');
    await denominator.focus();
    await denominator.press('Escape');
    await page.getByRole('dialog',{name:'Custom unit'}).waitFor({state:'hidden'});
    assert.deepEqual(await rangeSelection(),beforeFactorMenu);
    await minimum.waitFor();
    console.log('PASS all three KaTeX units open keyboard-searchable anchored menus; Escape closes the menu before the composer without changing context');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.insertText('ft/s^2*(lb/lbf)');
    await expression.press('Enter');
    await page.getByRole('button',{name:'Change unit 1: ft/s²',exact:true}).click();
    await unitSearch.fill('m(ft/s^2)');
    await unitSearch.press('Enter');
    const prefixedFactor=page.getByRole('button',{name:'Change unit 1: m(ft/s²)',exact:true});
    await prefixedFactor.waitFor();
    assert.equal(await prefixedFactor.evaluate(element=>element===document.activeElement),true);
    await page.getByRole('button',{name:'Change unit 2: lb',exact:true}).waitFor();
    await page.getByRole('button',{name:'Change unit 3: lbf',exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),'m(ft/s^2)*(lb/lbf)');
    await expression.fill('V*V');
    for (const symbol of ['MV','mV']) {
      await expression.press('Enter');
      await page.getByRole('button',{name:/^Change unit 2:/}).click();
      await unitSearch.fill(symbol);
      assert.equal(await page.getByRole('listbox',{name:'Equation unit 2'}).getByRole('option').first().locator('span').first().innerText(),symbol,'Exact prefix case ranks first');
      await unitSearch.press('Enter');
      await page.getByRole('button',{name:`Change unit 2: ${symbol}`,exact:true}).waitFor();
      await page.getByRole('button',{name:'Edit unit equation'}).click();
      assert.equal(await expression.inputValue(),`V*${symbol}`);
    }
    console.log('PASS keyboard prefix searches distinguish mega MV from milli mV');
    await expression.fill('m*m*m');
    await expression.press('Enter');
    await page.getByRole('button',{name:'Change unit 2: m',exact:true}).click();
    await unitSearch.fill('km');
    await unitSearch.press('Enter');
    await page.getByRole('button',{name:'Change unit 2: km',exact:true}).waitFor();
    await page.getByRole('button',{name:'Change unit 1: m',exact:true}).waitFor();
    await page.getByRole('button',{name:'Change unit 3: m',exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),'m*km*m','Only the selected occurrence changes');
    await page.getByRole('button',{name:'Use unit'}).click();
    await page.waitForFunction(()=>window.savedSession().customUnits?.includes('m*km*m') && window.savedSession().uuts[0].instrument.functions[0].ranges[0].unit==='m*km*m');
    await minimum.waitFor();
    console.log('PASS factor prefixes and repeated occurrences retain their exact edited expression and save to the session');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.insertText('ft/s^2*(lb/lbf)');
    await page.screenshot({path:path.join(output,'custom-unit-typed.png')});
    await page.evaluate(()=>document.body.classList.replace('light-mode','dark-mode'));
    await page.screenshot({path:path.join(output,'custom-unit-typed-dark.png')});
    await page.evaluate(()=>document.body.classList.replace('dark-mode','light-mode'));
    const beforeClickAway = await rangeSelection();
    await page.locator('.app-chrome-brand-name').click();
    await page.waitForTimeout(100);
    assert.equal(await page.getByRole('dialog',{name:'Custom unit'}).count(),1,'Outside click must not unmount the composer through its parent range');
    await page.getByRole('button',{name:'Edit unit equation'}).waitFor();
    assert.deepEqual(await rangeSelection(), beforeClickAway, 'Click-away snapping keeps the parent selection and expanded ranges');
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),'ft/s^2*(lb/lbf)');
    console.log('PASS clicking noninteractive app chrome snaps the typed equation without closing its parent range');
    await expression.press('Tab');
    await page.getByRole('button',{name:'Edit unit equation'}).waitFor();
    assert.equal(await page.getByRole('group',{name:'Unit equation'}).locator('.katex').count(),1);
    await page.screenshot({path:path.join(output,'custom-unit-equation.png')});
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),'ft/s^2*(lb/lbf)');
    assert.equal(await expression.evaluate(el=>el===document.activeElement),true);
    console.log('PASS typed equation snaps on blur to KaTeX and reopens with the exact draft');
    const longExpression = Array(8).fill('ft/s^2*(lb/lbf)').join('*');
    await expression.fill(longExpression);
    await expression.press('Enter');
    const longPreview = page.getByRole('group',{name:'Unit equation'});
    await longPreview.waitFor();
    const equationGeometry = () => longPreview.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const terms = element.querySelectorAll('.katex-html .base');
      return { left: bounds.left, right: bounds.right, first: terms[0].getBoundingClientRect().left,
        last: terms[terms.length-1].getBoundingClientRect().right, client: element.clientWidth, scroll: element.scrollWidth };
    });
    const longStart = await equationGeometry();
    assert.ok(longStart.scroll > longStart.client && longStart.first >= longStart.left - 1, 'Long preview starts visibly and scrolls: ' + JSON.stringify(longStart));
    await page.screenshot({path:path.join(output,'custom-unit-long-start.png')});
    await longPreview.evaluate(element => { element.scrollLeft = element.scrollWidth; });
    const longEnd = await equationGeometry();
    assert.ok(longEnd.last <= longEnd.right + 2, 'End of long equation remains reachable: ' + JSON.stringify(longEnd));
    await page.screenshot({path:path.join(output,'custom-unit-long-end.png')});
    await page.getByRole('button',{name:'Edit unit equation'}).click();
    assert.equal(await expression.inputValue(),longExpression);
    console.log('PASS long KaTeX preview exposes both ends through horizontal scrolling and preserves the typed draft',JSON.stringify({longStart,longEnd}));
    await expression.fill('m/(s/(A/(V/K)))');
    await page.getByRole('button',{name:'Use unit'}).click({delay:150});
    await page.waitForFunction(()=>window.savedSession().customUnits?.includes('m/(s/(A/(V/K)))') && window.savedSession().uuts[0].instrument.functions[0].ranges[0].unit==='m/(s/(A/(V/K)))',null,{timeout:3000});
    await minimum.waitFor();
    console.log('PASS a held pointer press saves a tall nested fraction without losing the click to preview reflow');
    await base.click();
    await page.getByRole('button',{name:'Custom'}).click();
    await expression.waitFor();
    await page.keyboard.insertText('ft/s^2*(lb/lbf)');
    const composer=page.getByRole('dialog',{name:'Custom unit'});
    const composerBefore=await composer.boundingBox();
    const toolbar=composer.locator('.correlation-modal-toolbar');
    const toolbarBox=await toolbar.boundingBox();
    await page.mouse.move(toolbarBox.x+80,toolbarBox.y+16);
    await page.mouse.down(); await page.mouse.move(toolbarBox.x+120,toolbarBox.y+36,{steps:4}); await page.mouse.up();
    const composerAfter=await composer.boundingBox();
    assert.ok(composerAfter.x-composerBefore.x>30 && composerAfter.y-composerBefore.y>10,'Composer follows the compact floating toolbar drag');
    assert.equal(await expression.inputValue(),'ft/s^2*(lb/lbf)','Dragging preserves the typed expression');
    await page.getByRole('button',{name:'Use unit'}).click();
    await page.waitForFunction(()=>window.savedSession().customUnits?.includes('ft/s^2*(lb/lbf)') && window.savedSession().uuts[0].instrument.functions[0].ranges[0].unit==='ft/s^2*(lb/lbf)');
    await minimum.waitFor();
    await base.click();
    await page.getByPlaceholder('Search units...').fill('V');
    await page.getByRole('listbox',{name:'Range unit'}).getByRole('option',{name:'V Voltage',exact:true}).click();
    await base.press('Escape');
    const tmdeRange=page.locator('tr[data-range-group="tmde:t1"] [data-range-cell]').first();
    await tmdeRange.locator('.inline-tolerance-summary').click();
    await page.getByRole('button',{name:'Range unit base unit'}).click();
    await page.getByRole('option',{name:'ft/s^2*(lb/lbf) Custom unit',exact:true}).waitFor();
    await page.getByRole('option',{name:'(m/s)^-3 Custom unit',exact:true}).waitFor();
    await page.getByRole('option',{name:'m*km*m Custom unit',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    console.log('PASS compound unit survives same-save race and is reusable in a different instrument selector');
    console.log('PASS Enter commits without collapsing the 20-row expanded instrument');
    console.log('PASS first UUT unit opens on one press, saves a pending bound, and retains 20 nested qualifier rows');
    await page.locator('.point-grid-item').first().click();
    await page.locator('[data-tour="tab-budget"]').click();
    const add=page.getByRole('button',{name:'Add component to budget'}).first();
    await add.click();
    const menu=page.getByRole('dialog',{name:'Add component to budget'});
    await menu.waitFor();
    const before=await menu.boundingBox();
    await menu.getByRole('button').filter({hasText:'Reference meter'}).first().click();
    await page.waitForFunction(()=>window.savedSession().testPoints[0].components.length===1);
    await page.waitForTimeout(150);
    const after=await menu.boundingBox();
    assert.ok(after.x>100 && after.y>50,JSON.stringify({before,after}));
    console.log('PASS budget Add remains anchored after component addition',JSON.stringify({before,after}));
    await page.keyboard.press('Escape');
    const last=page.getByTitle('Remove Component',{exact:true}).first();
    await last.scrollIntoViewIfNeeded();
    const scrollBefore=await page.locator('.analysis-content').evaluate(el=>({top:el.scrollTop,height:el.scrollHeight,client:el.clientHeight}));
    const headerBefore=await add.boundingBox();
    await last.locator('xpath=ancestor::tr').hover();
    await last.click();
    await page.waitForFunction(()=>window.savedSession().testPoints[0].components.length===0);
    await page.waitForTimeout(200);
    const scrollAfter=await page.locator('.analysis-content').evaluate(el=>({top:el.scrollTop,height:el.scrollHeight,client:el.clientHeight}));
    const headerAfter=await add.boundingBox();
    assert.ok(Math.abs(scrollAfter.top-Math.min(scrollBefore.top,Math.max(0,scrollAfter.height-scrollAfter.client)))<5,JSON.stringify({scrollBefore,scrollAfter}));
    assert.ok(headerAfter.y>-40 && headerAfter.y<1000,JSON.stringify({headerBefore,headerAfter}));
    await page.screenshot({path:path.join(output,'empty-budget.png')});
    console.log('PASS last budget removal preserves the viewport subject to available scroll height',JSON.stringify({scrollBefore,scrollAfter,headerBefore,headerAfter}));
    }
    if (followupOnly) {
      const firstRange = page.locator('tr[data-range-group="uut:u1"] [data-range-cell]').first();
      await firstRange.locator('.inline-tolerance-summary').click();
      const minimum = page.getByPlaceholder('min',{exact:true}).first();
      await minimum.fill('0.75');
      await minimum.press('Enter');
      await page.waitForFunction(()=>String(window.savedSession().uuts[0].instrument.functions[0].ranges[0].min)==='0.75');
      assert.equal(await minimum.isVisible(),true);
      assert.equal(await minimum.evaluate(element=>element===document.activeElement),false);
      assert.equal(await firstRange.locator('.inline-range-editor').evaluate(element=>getComputedStyle(element).outlineStyle),'none');
      assert.equal(await page.locator('tr[data-range-group="uut:u1"]').count(),20);
      await page.screenshot({path:path.join(output,'instrument-enter-expanded.png')});
      console.log('PASS Enter saves only the field, retains expanded instrument rows, and leaves no container focus outline');

      const secondQualifier = page.locator('tr[data-range-group="uut:u1"] td[data-qualifier-cell="2"]').first();
      await secondQualifier.hover();
      await secondQualifier.getByRole('button',{name:'Add nested qualifier',exact:true}).click();
      const qualifier = page.getByRole('textbox',{name:'Qualifier value'});
      await qualifier.fill('Test7');
      const qualifierCell = page.locator('tr[data-range-group="uut:u1"] td[data-qualifier-cell="3"]').first();
      await qualifierCell.scrollIntoViewIfNeeded();
      const qualifierGeometry = () => qualifierCell.evaluate(cell=>{
        const field=cell.querySelector('textarea').getBoundingClientRect(),controls=cell.querySelector('.range-row-controls').getBoundingClientRect(),rect=cell.getBoundingClientRect();
        return {field:{left:field.left,right:field.right,top:field.top,bottom:field.bottom},controls:{left:controls.left,right:controls.right,top:controls.top,bottom:controls.bottom},cell:{right:rect.right,width:rect.width}};
      });
      await page.waitForFunction(()=>{
        const field=document.querySelector('td[data-qualifier-cell="3"] textarea');if(!field)return false;
        const controls=field.closest('td').querySelector('.range-row-controls');const a=field.getBoundingClientRect(),b=controls.getBoundingClientRect();return Math.abs(a.top+a.bottom-b.top-b.bottom)<5;
      });
      let q = await qualifierGeometry();
      assert.ok(q.field.right+2<=q.controls.left && q.controls.right<=q.cell.right && q.cell.right-q.controls.right<12,JSON.stringify(q));
      await qualifier.fill('Newly added qualifier Test7');
      await page.waitForTimeout(80);
      q = await qualifierGeometry();
      assert.ok(q.field.right+2<=q.controls.left && Math.abs((q.field.top+q.field.bottom)-(q.controls.top+q.controls.bottom))<5,JSON.stringify(q));
      await page.screenshot({path:path.join(output,'qualifier-default-width.png')});
      await qualifier.press('Enter');
      await page.waitForFunction(()=>window.savedSession().uuts[0].instrument.functions[0].ranges[0].qualifier.qualifier.qualifier.text==='Newly added qualifier Test7');
      assert.equal(await qualifier.isVisible(),true);
      const qualifierHeader=page.locator('[data-tour="uut-table"] th[data-instrument-column="qualifier3"]');
      const resize=qualifierHeader.getByRole('button',{name:'Resize Qualifier column',exact:true});
      await resize.scrollIntoViewIfNeeded();
      const resizeBox=await resize.boundingBox(),columnBox=await qualifierHeader.boundingBox();
      await page.mouse.move(resizeBox.x+resizeBox.width/2,resizeBox.y+resizeBox.height/2);await page.mouse.down();
      await page.mouse.move(resizeBox.x+resizeBox.width/2+96-columnBox.width,resizeBox.y+resizeBox.height/2,{steps:6});await page.mouse.up();
      await qualifier.waitFor({state:'hidden'});
      await qualifierCell.locator('.inline-tolerance-summary').click();
      await qualifier.waitFor();
      q=await qualifierGeometry();
      assert.ok(q.cell.width<120,'The authored qualifier width is retained while reopening: '+JSON.stringify(q));
      assert.ok(q.controls.top>=q.field.bottom-2,'Only an explicitly narrowed qualifier wraps its controls: '+JSON.stringify(q));
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('uncertalytics:uut:instrument-column-widths:v2')).__qualifierWidths.includes('qualifier3')),true);
      await page.screenshot({path:path.join(output,'qualifier-authored-narrow.png')});
      console.log('PASS a new qualifier keeps its name and right-aligned controls together, grows with text, and wraps after explicit narrowing');

      const source = page.locator('tr[data-uncertainty-source-id="equation-source"]');
      await source.getByRole('button',{name:'Equation',exact:true}).click();
      const preview=source.getByRole('button',{name:'Edit uncertainty equation',exact:true});
      await preview.locator('.katex').waitFor();
      assert.equal(await source.getByRole('textbox',{name:'Uncertainty equation'}).count(),0);
      assert.equal(await source.evaluate(row=>row.querySelector('input')===document.activeElement),false);
      await page.screenshot({path:path.join(output,'saved-equation-preview.png')});
      await preview.click();
      const equation=source.getByRole('textbox',{name:'Uncertainty equation'});
      await equation.fill('a/4');await equation.press('Enter');
      await preview.locator('.katex').waitFor();
      assert.equal(await source.locator('.inline-tolerance-editor').count(),1);
      await page.waitForFunction(()=>window.savedSession().tmdes[0].instrument.tmdeSecondaryUncertainties[0].dynamicDefinition.equation==='a/4');
      console.log('PASS saved additional equations open as KaTeX and local Enter returns to preview while retaining the instrument editor');

      await page.locator('.point-grid-item').first().click();
      await page.locator('[data-tour="tab-budget"]').click();
      const instruments=page.locator('[data-detail-section="instruments"]');
      const rule=instruments.locator('.detail-workspace-section-rule'),label=instruments.locator('.detail-workspace-section-label');
      await rule.hover();
      assert.notEqual(await rule.evaluate(element=>getComputedStyle(element).cursor),'grab');
      assert.equal(await rule.evaluate(element=>element.draggable),false);
      await label.hover();
      assert.equal(await label.evaluate(element=>getComputedStyle(element).cursor),'grab');
      const detailRange=page.locator('tr[data-range-group="uut:u1"] [data-range-cell]').first();
      await detailRange.locator('.inline-tolerance-summary').click();
      const detailMinimum=detailRange.getByPlaceholder('min',{exact:true});
      await detailMinimum.fill('0.8');
      await rule.click();
      await page.waitForFunction(()=>String(window.savedSession().uuts[0].instrument.functions[0].ranges[0].min)==='0.8');
      await detailRange.locator('.inline-range-editor.is-editing').waitFor({state:'hidden'});
      console.log('PASS section dragging is confined to its label and clicking the divider commits and dismisses an instrument edit');

      await page.goto(page.url().replace('?followup=1','?empty=1'));
      const hint=page.locator('.results-sidebar .measurement-area-empty-hint');await hint.waitFor();
      const sidebar=page.locator('.results-sidebar'),divider=page.getByRole('separator',{name:'Resize measurement point list'});
      const viewportWidth=await page.evaluate(()=>innerWidth);
      for(const width of [300,610,860,300]){
        const side=await sidebar.boundingBox(),handle=await divider.boundingBox();
        await page.mouse.move(handle.x+handle.width/2,handle.y+100);await page.mouse.down();
        await page.mouse.move(handle.x+handle.width/2+width-side.width,handle.y+100,{steps:5});await page.mouse.up();
        await page.waitForTimeout(80);
        const geometry=await hint.evaluate(element=>{
          const arrow=element.lastElementChild.getBoundingClientRect(),button=element.closest('.panel-card, .results-sidebar').querySelector('.sidebar-area-entry button').getBoundingClientRect();
          const text=document.createRange();text.selectNode(element.firstChild);const words=text.getBoundingClientRect();
          return {arrow:(arrow.left+arrow.right)/2,button:(button.left+button.right)/2,textRight:words.right,arrowLeft:arrow.left};
        });
        assert.ok(Math.abs(geometry.arrow-geometry.button)<2 && geometry.arrowLeft-geometry.textRight>=7,JSON.stringify({width,...geometry}));
      }
      assert.equal(await page.evaluate(()=>innerWidth),viewportWidth);
      await page.screenshot({path:path.join(output,'empty-measurement-list-resized.png')});
      console.log('PASS the empty measurement-list arrow follows split-pane resizing without a window resize or text overlap');
    }
    assert.deepEqual(errors,[]);
    console.log('Artifacts:',output);
  } catch (error) {
    console.error(error);
    if (page)
      await page
        .screenshot({ path: path.join(output, "failure.png") })
        .catch(() => {});
    status = 1;
  } finally {
    clearTimeout(timer);
    await browser?.close();
    win?.destroy();
    await server?.close();
    app.exit(status);
  }
});
