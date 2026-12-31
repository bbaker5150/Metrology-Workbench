// Focused source-only library checks. No release build or tenant writes.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const output = path.resolve('tmp/library-surfaces');
mkdirSync(output, { recursive: true });
const virtual = path.resolve('__library-surfaces.jsx').replaceAll('\\', '/');
const source = `
import '/src/index.css';import '/src/app/workbench.css';import '/src/modules/uncertainty/App.css';
import React from 'react';import {createRoot} from 'react-dom/client';import axios from 'axios';
import Library from '/src/modules/uncertainty/features/instruments/components/InstrumentLibraryModal.jsx';
import {ThemeProvider} from '/src/shared/ThemeContext.jsx';
import {applyInstrumentNoteChange,buildInstrumentNotesReview,INSTRUMENT_NOTES_REVIEW} from '/src/modules/uncertainty/utils/instrumentNotes.js';
axios.get=async()=>({data:{canValidate:false,reviews:[]}});
const instruments=['Alpha','Bravo','Charlie'].map((name,index)=>({id:name.toLowerCase(),scope:index===1?'validated':'local',description:name,manufacturer:'Fixture',model:'M'+index,notes:index<2?[{id:'note-'+index,text:'Verify the warm-up time before using this instrument for a measurement.',author:{id:'fixture-author',name:'Alex Example'},createdAt:'2026-12-04T12:00:00Z'}]:[],functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[{id:'r'+index,min:0,max:10,unit:'V',resolution:0.01,tolerances:{reading:{value:1,unit:'%'}}}]}]}));
const volts=(id,min,max,qualifier)=>({id,min,max,unit:'V',resolution:0.0001,tolerances:{reading:{value:0.003,unit:'%'}},...(qualifier&&{qualifier})});
const mixed=[{id:'plain',scope:'local',description:'Digit Multimeter',manufacturer:'Fixture',model:'P1',functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[volts('p0',0,0.1),volts('p1',0.100000001,1),volts('p2',1.000000001,10),volts('p3',10.00000001,100),volts('p4',100.0000001,1000)]}]},
 {id:'qualified',scope:'local',description:'Measurement Standard',manufacturer:'Fixture',model:'Q1',functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[volts('q0',0,5,{name:'Frequency',min:10,max:20,unit:'Hz'})]}]}];
const many=Array.from({length:30},(_,index)=>({id:'many-'+index,scope:'local',description:'Long Descriptive Name '+index,manufacturer:'Maker '+index%10,model:'M'+index,functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[0,1,2,3,4].map(range=>volts('m'+index+'-'+range,range,range+1,index===4&&{name:'Frequency',min:10,max:20,unit:'Hz'}))}]}));
const records=Object.fromEntries(instruments.map(instrument=>[instrument.id,instrument]));
window.noteRequests=[];window.savedInstruments=records;
axios.post=async(url,operation)=>{
 const id=decodeURIComponent(url.split('/').filter(Boolean).at(-2));
 const previous=records[id];if(!previous)throw new Error('Unknown fixture instrument: '+id);
 window.noteRequests.push({url,operation});
 const notes=applyInstrumentNoteChange(previous,operation,{actor:{id:'current-user',name:'Current User'},canEdit:previous.scope==='local'});
 const data=['validated','shared'].includes(previous.scope)?{...previous,id:'pending-'+id,scope:'pending',sourceId:id,notes,reviewVersion:'1',[INSTRUMENT_NOTES_REVIEW]:buildInstrumentNotesReview(previous)}:{...previous,notes};
 records[data.id]=data;return {data};
};
function Harness(){const [zoom,setZoom]=React.useState(1);const [fixture,setFixture]=React.useState(instruments);window.setLibraryZoom=setZoom;window.showMixedQualifiers=()=>setFixture(mixed);window.showMany=()=>setFixture(many);return <Library key={fixture===mixed?'mixed':fixture===many?'many':'plain'} isOpen zoom={zoom} instruments={fixture} onClose={()=>{}} onSaveToLibrary={async value=>value} onDelete={async()=>{}}/>;}
document.body.classList.add('uncertainty-active');
createRoot(document.getElementById('root')).render(<ThemeProvider><Harness/></ThemeProvider>);
`;
let server, browser, page;
try {
  server = await createServer({
    cacheDir: path.resolve('node_modules/.vite-library-surfaces'),
    server: { host: '127.0.0.1', port: 4254, strictPort: true, open: false, hmr: false },
    plugins: [{ name: 'library-surfaces', enforce: 'pre', resolveId: id => id === '/__library-surfaces.jsx' ? virtual : undefined,
      load: id => id === virtual ? source : undefined,
      configureServer(vite) { vite.middlewares.use(async (request, response, next) => {
        if(request.url==='/__library-surfaces-host'){
          response.setHeader('Content-Type','text/html');
          return response.end('<html><body style="margin:0"><iframe title="Sandboxed library fixture" sandbox="allow-scripts allow-same-origin" src="/__library-surfaces" style="display:block;border:0;width:100vw;height:100vh"></iframe></body></html>');
        }
        if (request.url !== '/__library-surfaces') return next();
        response.setHeader('Content-Type', 'text/html');
        response.end(await vite.transformIndexHtml(request.url, '<html><body><div id="root"></div><script type="module" src="/__library-surfaces.jsx"></script></body></html>'));
      }); },
    }],
  });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined });
  page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4254/__library-surfaces-host', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.frameLocator('iframe').getByRole('dialog', { name: 'Instrument library' }).waitFor({timeout:90000});
  const app = page.frames().find(frame => frame.url().endsWith('/__library-surfaces'));
  assert.ok(app,'Sandboxed library document loaded');
  const library = app.getByRole('dialog', { name: 'Instrument library' });
  await library.waitFor({ timeout: 90000 });
  const first = library.locator('tr[data-instrument-id="alpha"]').first();
  const other = library.locator('tr[data-instrument-id="bravo"]').first();
  const openNoteEditor = async row => {
    await row.locator('.cell-library-notes').hover({position:{x:4,y:4}});
    await page.waitForTimeout(150);
    await row.getByRole('button',{name:'Add note',exact:true}).click();
  };
  const color = locator => locator.evaluate(node => {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    context.fillStyle = getComputedStyle(node).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data];
  });
  // The table fits its columns to their content, so hold a narrow notes column
  // with a rule while the range column absorbs the difference.
  const setNotesWidth = width => library.evaluate((node, width) => {
    const id = 'smoke-notes-width', cols = [...node.querySelectorAll('colgroup col')];
    const [range, notes] = [1, 5].map(index => cols[index].getBoundingClientRect().width);
    const style = document.getElementById(id) || document.head.appendChild(Object.assign(document.createElement('style'), { id }));
    const rule = (index, value) => `.instrument-library-window colgroup col:nth-child(${index}) { --instrument-live-column-width: ${value}px !important; }`;
    style.textContent = width ? rule(2, range + notes - width) + rule(6, width) : '';
  }, width);
  const checkNotesControls = async dark => {
    const notesCell = first.locator('.cell-library-notes');
    const add = first.getByRole('button', { name: 'Add note', exact: true });
    const summary = first.locator('.instrument-library-notes-summary');
    const geometry = () => summary.evaluate(node => {
      const heading = node.closest('.instrument-library-notes-heading').getBoundingClientRect();
      const button = node.getBoundingClientRect(), chevron = node.querySelector('.instrument-library-notes-chevron').getBoundingClientRect();
      return { x: chevron.left-heading.left, y: chevron.top-heading.top, rightGap: button.right-chevron.right };
    });
    const waitOpacity = value => app.waitForFunction(value => {
      const button = document.querySelector('tr[data-instrument-id="alpha"] .instrument-library-note-add');
      return Number(getComputedStyle(button).opacity) === value;
    }, value);
    for (const width of [190,130]) {
      await setNotesWidth(width);
      assert.ok(Math.abs((await notesCell.boundingBox()).width-width)<1,'Notes column uses the requested narrow width');
      await page.mouse.click(5,5);
      await waitOpacity(0);
      await notesCell.hover({position:{x:4,y:4}});
      await waitOpacity(1);
      await page.mouse.click(5,5);
      await summary.focus();
      await page.keyboard.press('Tab');
      assert.ok(await add.evaluate(node=>node===document.activeElement),'Keyboard Tab reaches the hidden-at-rest add control');
      await waitOpacity(1);
      await page.mouse.click(5,5);
      await waitOpacity(0);
      const collapsed = await geometry();
      assert.ok(Math.abs(collapsed.rightGap-(await add.boundingBox()).width)<1,'Chevron sits beside the add button without touching it');
      await page.screenshot({path:path.join(output,`notes-controls-collapsed-${dark?'dark':'light'}-${width}.png`)});
      await summary.click();
      const expanded = await geometry();
      assert.ok(Math.abs(expanded.x-collapsed.x)<.5 && Math.abs(expanded.y-collapsed.y)<.5,'Chevron stays in place when Notes expands');
      await page.screenshot({path:path.join(output,`notes-controls-expanded-${dark?'dark':'light'}-${width}.png`)});
      await summary.click();
    }
    await setNotesWidth(0);
  };
  // One size to read and edit, one for labels in capitals, one for the title.
  const checkTextSizes = async state => {
    const strays = await app.evaluate(() => {
      const scale = new Set(['9px', '11px', '14px']), found = [];
      for (const root of document.querySelectorAll('.instrument-library-window, .library-menu')) {
        for (const node of root.querySelectorAll('*')) {
          if (node.closest('svg, sup, sub') || !node.checkVisibility({ visibilityProperty: true })) continue;
          const text = node.matches('input:not([type="checkbox"], [type="radio"]), textarea') ? node.value || node.placeholder
            : [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.data).join('').trim();
          const size = getComputedStyle(node).fontSize;
          if (text && !scale.has(size)) found.push(`${size} "${text.slice(0, 24)}" in ${node.className || node.tagName}`);
        }
      }
      return found;
    });
    assert.deepEqual(strays, [], `Library text keeps to its three sizes: ${state}`);
  };
  for (const dark of [false, true]) {
    await app.evaluate(dark => { document.body.classList.toggle('dark-mode', dark); document.body.classList.toggle('light-mode', !dark); }, dark);
    await page.mouse.click(5, 5);
    const resting = await color(other.locator('.cell-description'));
    if (!dark) assert.deepEqual(resting, [255, 255, 255, 255], 'Unselected library instruments start white');
    else assert.ok(resting.slice(0, 3).every(value => value < 80), 'Dark library instruments keep a dark neutral surface');
    await first.locator('.cell-description').hover();
    assert.notDeepEqual(await color(first.locator('.cell-description')), resting, 'Hovered instrument receives the blue cue');
    assert.deepEqual(await color(other.locator('.cell-description')), resting, 'Hovering a column does not tint another instrument');
    await first.locator('.cell-description').click({ position: { x: 3, y: 3 } });
    await page.mouse.move(5, 5);
    assert.notDeepEqual(await color(first.locator('.cell-description')), resting, 'Selected instrument retains the blue cue');
    assert.deepEqual(await color(other.locator('.cell-description')), resting);
    await page.screenshot({ path: path.join(output, `library-${dark ? 'dark' : 'light'}.png`) });
    await first.getByRole('button', { name: 'View note', exact: true }).click();
    await page.screenshot({ path: path.join(output, `notes-expanded-${dark ? 'dark' : 'light'}.png`) });
    await openNoteEditor(first);
    await first.getByRole('textbox', { name: 'New instrument note' }).fill('Record the ambient temperature with the result.');
    await page.screenshot({ path: path.join(output, `notes-editor-${dark ? 'dark' : 'light'}.png`) });
    assert.equal(await first.getByRole('button',{name:/^(Save note|Submit note|Cancel)$/}).count(),0,'Notes editing has no extra form action buttons');
    await first.getByRole('textbox', { name: 'New instrument note' }).press('Escape');
    await first.getByRole('button', { name: 'Collapse note', exact: true }).click();
    await checkNotesControls(dark);
  }
  await app.evaluate(() => { document.body.classList.add('light-mode'); document.body.classList.remove('dark-mode'); });
  await checkTextSizes('at rest');
  for (const column of ['.cell-description', '[data-range-cell]', '.cell-tolerance', '.cell-distribution', '.cell-value:not([data-range-cell])']) {
    await first.locator(`${column} button`).first().click();
    await page.waitForTimeout(200);
    await checkTextSizes(`editing ${column}`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
  }
  for (const [documentZoom, libraryZoom] of [[1, 1], [1, .9], [.9, 1], [1.25, 1]]) {
    await app.evaluate(([documentZoom, libraryZoom]) => { document.documentElement.style.zoom = String(documentZoom); window.setLibraryZoom(libraryZoom); }, [documentZoom, libraryZoom]);
    await first.locator('.cell-description').click({ position: { x: 3, y: 3 } });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    const edge = await library.evaluate(node => {
      const headerBottom = Math.max(...[...node.querySelectorAll('thead tr:first-child th')].map(cell => cell.getBoundingClientRect().bottom));
      const outline = node.querySelector('.instrument-selection-outline path');
      return { headerBottom, outlineTop: outline.getBoundingClientRect().top, stroke: getComputedStyle(outline).strokeWidth };
    });
    assert.ok(edge.outlineTop - edge.headerBottom >= .7, `First row's full selection stroke clears its header at ${documentZoom}/${libraryZoom}: ${JSON.stringify(edge)}`);
    const before = await library.boundingBox();
    await first.locator('.cell-description').click({ button: 'right', position: { x: 3, y: 3 } });
    const menu = app.getByRole('menu', { name: 'Actions' });
    await menu.waitFor();
    await page.waitForTimeout(120);
    const menuGeometry = await menu.evaluate(node => {
      const box = node.getBoundingClientRect(), target = node.querySelector('[role="menuitem"]');
      const hit = target.getBoundingClientRect();
      return { x: box.left, y: box.top, right: box.right, bottom: box.bottom, width: window.innerWidth, height: window.innerHeight,
        reachable: node.contains(document.elementFromPoint(hit.left + hit.width / 2, hit.top + hit.height / 2)) };
    });
    assert.ok(menuGeometry.reachable, `Context menu must receive clicks above its library: ${JSON.stringify(menuGeometry)}`);
    assert.ok(menuGeometry.x >= 7 && menuGeometry.y >= 7 && menuGeometry.right <= menuGeometry.width - 7 && menuGeometry.bottom <= menuGeometry.height - 7, JSON.stringify(menuGeometry));
    await menu.getByRole('menuitem', { name: 'Copy Instrument', exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    const after = await library.boundingBox();
    assert.equal(after.x, before.x, 'No library dragging is needed to use the menu');
    assert.equal(after.y, before.y);
    await page.screenshot({ path: path.join(output, `selected-${documentZoom}-${libraryZoom}.png`) });
  }
  await app.evaluate(() => { document.documentElement.style.zoom = '1'; window.setLibraryZoom(1); });
  await first.locator('.cell-description').hover();
  await page.waitForTimeout(150);
  await first.locator('.cell-description').click({ position: { x: 3, y: 3 } });
  await first.locator('.cell-description').click({ button: 'right' });
  await app.getByRole('menu', { name: 'Actions' }).waitFor();
  await page.keyboard.press('Escape');
  await app.getByRole('menu', { name: 'Actions' }).waitFor({ state: 'detached' });
  assert.ok(await first.locator('.cell-tolerance').count(), 'Escape dismisses the menu before anything else in the library');
  assert.ok(await first.locator('[data-cell-selected]').count(), 'Escape dismisses the menu without clearing its instrument selection');
  const blank = library.locator('tr[data-instrument-id="charlie"]').first();
  assert.equal((await blank.locator('.cell-library-notes').innerText()).trim(),'','Empty notes show no placeholder dash');
  const requests = () => app.evaluate(()=>window.noteRequests.length);
  let count = await requests();
  await openNoteEditor(first);
  const noteInput = first.getByRole('textbox',{name:'New instrument note'});
  await noteInput.fill('Saved once with Enter.');
  await noteInput.press('Enter');
  await noteInput.waitFor({state:'detached'});
  assert.equal(await requests(),count+1,'Enter persists one note');
  assert.equal(await app.evaluate(()=>window.savedInstruments.alpha.notes.at(-1).text),'Saved once with Enter.');
  await blank.locator('.cell-description').click({position:{x:5,y:5}});
  assert.equal(await requests(),count+1,'Blur after Enter cannot persist a duplicate');
  count = await requests();
  await openNoteEditor(first);
  await noteInput.fill('Saved once by clicking a plain cell.');
  await blank.locator('.cell-description').click({position:{x:5,y:5}});
  await noteInput.waitFor({state:'detached'});
  assert.equal(await requests(),count+1,'A plain outside table-cell click persists one note');
  assert.equal(await app.evaluate(()=>window.savedInstruments.alpha.notes.at(-1).text),'Saved once by clicking a plain cell.');
  assert.equal(await app.getByRole('alertdialog').count(),0,'Plain-cell editing does not open another action');
  await other.getByRole('button',{name:'View note',exact:true}).click();
  assert.equal(await other.getByRole('button',{name:/^(Edit note|Delete note)$/}).count(),0,'Existing shared notes are read-only');
  const mutedShared = await other.locator('.instrument-library-note p').evaluate(node=>{
    const probe=document.createElement('span');probe.style.color='var(--text-color-muted)';node.append(probe);
    const colors={actual:getComputedStyle(node).color,expected:getComputedStyle(probe).color};probe.remove();return colors;
  });
  assert.equal(mutedShared.actual,mutedShared.expected,'Existing shared notes use the muted read-only color');
  count = await requests();
  await openNoteEditor(other);
  const sharedInput = other.getByRole('textbox',{name:'New instrument note'});
  await sharedInput.fill('A shared note to review.');
  await sharedInput.press('Enter');
  await sharedInput.waitFor({state:'detached'});
  assert.equal(await requests(),count+1,'Shared note Enter creates one submission');
  const pending = await app.evaluate(()=>window.savedInstruments['pending-bravo']);
  assert.equal(pending.scope,'pending');
  assert.equal(pending.notes.at(-1).text,'A shared note to review.');
  assert.equal(pending.notes[0].text,'Verify the warm-up time before using this instrument for a measurement.');
  assert.match(await other.locator('.cell-sync').innerHTML(),/pending|Awaiting|validation/i,'Shared note submission displays pending validation status');
  await page.screenshot({path:path.join(output,'notes-seamless-saved-light.png')});
  await app.evaluate(()=>{document.body.classList.add('dark-mode');document.body.classList.remove('light-mode');});
  await page.waitForTimeout(200);
  await page.screenshot({path:path.join(output,'notes-seamless-saved-dark.png')});
  // A range without a qualifier spans the columns another instrument's
  // qualifiers add. Its editor and buttons must still fit inside the cell.
  await setNotesWidth(0);
  await app.evaluate(()=>window.showMixedQualifiers());
  await library.locator('tr[data-instrument-id="qualified"]').first().waitFor();
  const checkRangeControls = async (name, id, selector, nth, buttons) => {
    const cell = library.locator(`tr[data-instrument-id="${id}"] ${selector}`).nth(nth);
    await cell.locator('.inline-range-editor .inline-tolerance-summary').first().click();
    await cell.locator('.inline-range-editor.is-editing').waitFor();
    await page.waitForTimeout(250);
    const fit = await cell.evaluate(node=>{
      const style=getComputedStyle(node), box=node.getBoundingClientRect();
      return {left:box.left,right:box.right-parseFloat(style.borderRightWidth),buttons:[...node.querySelectorAll('.range-row-controls > button, .library-range-toggle')].map(button=>{
        const rect=button.getBoundingClientRect();
        return {name:button.getAttribute('aria-label')||button.textContent.trim(),left:rect.left,right:rect.right};
      })};
    });
    assert.equal(fit.buttons.length,buttons,`${name} shows its buttons`);
    for (const button of fit.buttons) assert.ok(button.left>=fit.left && button.right<=fit.right,`${name}: "${button.name}" (${button.left} to ${button.right}) stays inside its cell (${fit.left} to ${fit.right})`);
    await page.screenshot({path:path.join(output,`range-controls-${name.replaceAll(' ','-')}.png`)});
    await page.keyboard.press('Escape');
    await page.mouse.click(5,5);
    await cell.locator('.inline-range-editor.is-editing').waitFor({state:'detached'});
  };
  for (const [theme,width,height] of [['light',1366,768],['dark',1600,1000]]) {
    await page.setViewportSize({width,height});
    await app.evaluate(dark=>{document.body.classList.toggle('dark-mode',dark);document.body.classList.toggle('light-mode',!dark);},theme==='dark');
    await page.waitForTimeout(250);
    const range='[data-range-cell]:not([data-qualifier-cell])';
    await checkRangeControls(`${theme} unqualified range`,'plain',range,0,3);
    await checkRangeControls(`${theme} unqualified range beside its toggle`,'plain',range,2,4);
    await checkRangeControls(`${theme} qualified range`,'qualified',range,0,2);
    await checkRangeControls(`${theme} qualifier`,'qualified','[data-qualifier-cell]',0,3);
  }
  // Picking one manufacturer empties the list on the way. The menu must stay
  // open and attached to its button, wherever the list was scrolled to.
  await app.evaluate(()=>window.showMany());
  await library.locator('tr[data-instrument-id="many-0"]').first().waitFor();
  const filterMenu = app.locator('.instrument-library-filter-menu');
  // Menus belong to the library: none may hang over the page beside it.
  const insideLibrary = async (menu,name) => {
    const [outer,inner] = [await library.boundingBox(),await menu.boundingBox()];
    assert.ok(inner.x>=outer.x&&inner.x+inner.width<=outer.x+outer.width+1,`${name} stays within the library: ${JSON.stringify([outer,inner])}`);
  };
  for (const [theme,width,height] of [['light',1366,768],['dark',1600,1000]]) {
    await page.setViewportSize({width,height});
    await app.evaluate(dark=>{document.body.classList.toggle('dark-mode',dark);document.body.classList.toggle('light-mode',!dark);},theme==='dark');
    await page.mouse.move(5,5);
    await page.waitForTimeout(300);
    const more = await library.locator('.library-range-toggle').first().evaluate(node=>{
      const probe=document.createElement('span');probe.style.color='var(--text-color-muted)';node.append(probe);
      const colors={actual:getComputedStyle(node).color,expected:getComputedStyle(probe).color};probe.remove();return colors;
    });
    assert.equal(more.actual,more.expected,`${theme}: the range list button takes the color of the table's other controls`);
    await library.locator('.instrument-table-scroll').evaluate(node=>{node.scrollTop=node.scrollHeight;});
    await page.waitForTimeout(150);
    const trigger = library.getByRole('button',{name:'Filter and sort instruments'});
    await trigger.click();
    await filterMenu.waitFor();
    await insideLibrary(filterMenu,`${theme} filter menu`);
    const edge = async () => { const box=await trigger.boundingBox(); return box.x+box.width; };
    const before = await edge();
    await filterMenu.getByRole('checkbox',{name:'Select all Manufacturer values'}).click();
    await page.waitForTimeout(250);
    assert.equal(await library.locator('tr[data-instrument-id]').count(),0,'Clearing every value empties the list');
    await filterMenu.getByRole('checkbox',{name:'Maker 7',exact:true}).click();
    await page.waitForTimeout(250);
    assert.deepEqual(await library.locator('tr[data-instrument-id]').evaluateAll(rows=>[...new Set(rows.map(row=>row.dataset.instrumentId))]),['many-7','many-17','many-27'],'One manufacturer is listed in order');
    assert.ok(Math.abs(await edge()-before)<1,`${theme}: filtering leaves the button above its menu (${before} to ${await edge()})`);
    await page.screenshot({path:path.join(output,`filtered-${theme}.png`)});
    await filterMenu.getByRole('button',{name:'Clear filters'}).click();
    await filterMenu.getByRole('button',{name:'Done'}).click();
  }
  // Hiding every qualified instrument removes the qualifier column. Showing
  // them again must give each column the width it had.
  for (const width of [1366,1130]) {
    await page.setViewportSize({width,height:768});
    await app.evaluate(()=>window.showMixedQualifiers());
    await library.locator('tr[data-instrument-id="qualified"]').first().waitFor();
    await page.waitForTimeout(300);
    const layout = () => library.evaluate(node=>({left:node.getBoundingClientRect().left,width:node.getBoundingClientRect().width,
      columns:Object.fromEntries([...node.querySelectorAll('thead th')].map(cell=>[cell.dataset.instrumentColumn,Math.round(cell.getBoundingClientRect().width)]))}));
    const before = await layout();
    const search = library.getByRole('textbox',{name:'Search instruments'});
    await search.fill('Digit');
    await page.waitForTimeout(300);
    const during = await layout();
    assert.equal(during.columns.qualifier,undefined,'The search leaves only instruments without a qualifier');
    assert.ok(Math.abs(during.columns.range-before.columns.range-before.columns.qualifier)<=1,`Range fills the qualifier's room at ${width}: ${JSON.stringify([before,during])}`);
    await search.fill('');
    await page.waitForTimeout(300);
    assert.deepEqual(await layout(),before,`Clearing a search restores the library's columns at ${width}`);
    await app.evaluate(()=>window.showMany());
    await library.locator('tr[data-instrument-id="many-0"]').first().waitFor();
  }
  // The simplified view: names with their ranges in a list, in a smaller window
  // that grows only while an instrument's specifications are open.
  await page.setViewportSize({width:1366,height:768});
  await app.evaluate(()=>window.showMixedQualifiers());
  await library.locator('tr[data-instrument-id="qualified"]').first().waitFor();
  await page.waitForTimeout(300);
  const detailedWidth = (await library.boundingBox()).width;
  const viewButton = library.getByRole('button',{name:'Library view',exact:true});
  const toggleView = async () => {
    await viewButton.click();
    await library.getByRole('checkbox',{name:'Show simplified view'}).click();
    await viewButton.click();
    await page.waitForTimeout(300);
  };
  await toggleView();
  const simplified = await library.boundingBox();
  assert.ok(simplified.width<detailedWidth-200,`The simplified library is smaller (${simplified.width} against ${detailedWidth})`);
  assert.deepEqual(await library.locator('thead th').evaluateAll(cells=>cells.map(cell=>cell.dataset.instrumentColumn)),['description','notes','sync']);
  for (const theme of ['light','dark']) {
    await app.evaluate(dark=>{document.body.classList.toggle('dark-mode',dark);document.body.classList.toggle('light-mode',!dark);},theme==='dark');
    await page.waitForTimeout(200);
    const faults = await library.locator('.instrument-simplified-row').evaluateAll(rows=>rows.flatMap(row=>{
      const cell=row.querySelector('.cell-description').getBoundingClientRect(), label=row.querySelector('.instrument-range-menu .range-summary-label'), found=[];
      const button=row.querySelector('.instrument-range-menu .inline-menu-select-trigger').getBoundingClientRect(), text=label.getBoundingClientRect();
      if (text.top<button.top-1||text.bottom>button.bottom+1||text.right>cell.right) found.push(`clipped: ${label.textContent}`);
      for (const node of row.querySelectorAll('.instrument-simplified-name *')) if (!node.closest('svg')&&!['9px','11px','14px'].includes(getComputedStyle(node).fontSize)) found.push(`${getComputedStyle(node).fontSize}: ${node.className}`);
      return found;
    }));
    assert.deepEqual(faults,[],`${theme}: simplified rows show their whole range at the library's text size`);
    await library.locator('.instrument-range-menu .inline-menu-select-trigger').first().click();
    await insideLibrary(app.locator('.inline-unit-menu[role="listbox"], .inline-unit-menu').last(),`${theme} range list`);
    await page.screenshot({path:path.join(output,`simplified-${theme}.png`)});
    await page.keyboard.press('Escape');
    await library.getByRole('button',{name:'Filter and sort instruments'}).click();
    await insideLibrary(filterMenu,`${theme} filter menu over the simplified view`);
    await page.keyboard.press('Escape');
  }
  const qualified = library.locator('tr[data-instrument-id="qualified"]');
  await qualified.first().hover();
  await qualified.getByRole('button',{name:/^View or Edit Instrument Specifications/}).click();
  await page.waitForTimeout(300);
  assert.ok((await library.boundingBox()).width>simplified.width+200,'Opening an instrument makes room for its specifications');
  await page.screenshot({path:path.join(output,'simplified-open.png')});
  await qualified.first().hover();
  await qualified.getByRole('button',{name:/^Hide Instrument Specifications/}).click();
  await page.waitForTimeout(300);
  assert.equal((await library.boundingBox()).width,simplified.width,'Closing it gives the room back');
  await toggleView();
  assert.ok(Math.abs((await library.boundingBox()).width-detailedWidth)<=1,'The detailed view returns to its own width');
  // Scaling the whole app must not part menus from their buttons.
  await app.evaluate(()=>{document.documentElement.style.zoom='1.25';window.dispatchEvent(new Event('resize'));});
  await page.waitForTimeout(400);
  const scaled = await library.boundingBox();
  assert.ok(scaled.x>=0&&scaled.x+scaled.width<=1366,`The library stays on screen in a scaled app: ${JSON.stringify(scaled)}`);
  const scaledTrigger = library.getByRole('button',{name:'Filter and sort instruments'});
  await scaledTrigger.click();
  await filterMenu.waitFor();
  const [button,menu] = [await scaledTrigger.boundingBox(),await filterMenu.boundingBox()];
  assert.ok(Math.abs(menu.x+menu.width-button.x-button.width)<=2&&menu.y>=button.y+button.height&&menu.y<=button.y+button.height+8,`The filter hangs from its button in a scaled app: ${JSON.stringify([button,menu])}`);
  await page.screenshot({path:path.join(output,'filter-scaled.png')});
  await page.keyboard.press('Escape');
  await app.evaluate(()=>{document.documentElement.style.zoom='';});
  assert.deepEqual(errors, []);
  console.log('PASS sandboxed library surfaces, range buttons inside their cells beside qualified instruments, filter menus that stay open under their button and inside the library, a simplified view that opens and closes, a scaled app, zoomed outlines/context menus, seamless notes persistence, hover/keyboard add controls and stable chevrons at 190/130px in both themes. Screenshots: ' + output);
} catch (error) {
  console.error(error);
  await page?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
