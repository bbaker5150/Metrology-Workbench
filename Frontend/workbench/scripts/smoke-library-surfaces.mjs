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
axios.get=async()=>({data:{canValidate:false,reviews:[]}});
const instruments=['Alpha','Bravo','Charlie'].map((name,index)=>({id:name.toLowerCase(),scope:index===1?'validated':'local',description:name,manufacturer:'Fixture',model:'M'+index,notes:index<2?[{id:'note-'+index,text:'Verify the warm-up time before using this instrument for a measurement.',author:{id:'fixture-author',name:'Alex Example'},createdAt:'2026-12-04T12:00:00Z'}]:[],functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[{id:'r'+index,min:0,max:10,unit:'V',resolution:0.01,tolerances:{reading:{value:1,unit:'%'}}}]}]}));
function Harness(){const [zoom,setZoom]=React.useState(1);window.setLibraryZoom=setZoom;return <Library isOpen zoom={zoom} instruments={instruments} onClose={()=>{}} onSaveToLibrary={async value=>value} onDelete={async()=>{}}/>;}
document.body.classList.add('uncertainty-active');
createRoot(document.getElementById('root')).render(<ThemeProvider><Harness/></ThemeProvider>);
`;
let server, browser, page;
try {
  server = await createServer({
    cacheDir: path.resolve('node_modules/.vite-library-surfaces'),
    server: { host: '127.0.0.1', port: 4254, strictPort: true, open: false, hmr: false },
    plugins: [{ name: 'library-surfaces', resolveId: id => id === '/__library-surfaces.jsx' ? virtual : undefined,
      load: id => id === virtual ? source : undefined,
      configureServer(vite) { vite.middlewares.use(async (request, response, next) => {
        if (request.url !== '/__library-surfaces') return next();
        response.setHeader('Content-Type', 'text/html');
        response.end(await vite.transformIndexHtml(request.url, '<html><body><div id="root"></div><script type="module" src="/__library-surfaces.jsx"></script></body></html>'));
      }); },
    }],
  });
  await server.listen();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4254/__library-surfaces', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const library = page.getByRole('dialog', { name: 'Instrument library' });
  await library.waitFor({ timeout: 90000 });
  const first = library.locator('tr[data-instrument-id="alpha"]').first();
  const other = library.locator('tr[data-instrument-id="bravo"]').first();
  const color = locator => locator.evaluate(node => {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    context.fillStyle = getComputedStyle(node).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data];
  });
  for (const dark of [false, true]) {
    await page.evaluate(dark => { document.body.classList.toggle('dark-mode', dark); document.body.classList.toggle('light-mode', !dark); }, dark);
    await page.mouse.click(5, 5);
    const resting = await color(other.locator('.cell-description'));
    if (!dark) assert.deepEqual(resting, [255, 255, 255, 255], 'Unselected library instruments start white');
    else assert.ok(resting.slice(0, 3).every(value => value < 80), 'Dark library instruments keep a dark neutral surface');
    await first.locator('.cell-description').hover();
    assert.notDeepEqual(await color(first.locator('.cell-description')), resting, 'Hovered instrument receives the blue cue');
    assert.deepEqual(await color(other.locator('.cell-description')), resting, 'Hovering a column does not tint another instrument');
    await first.locator('.instrument-library-name').click();
    await page.mouse.move(5, 5);
    assert.notDeepEqual(await color(first.locator('.cell-description')), resting, 'Selected instrument retains the blue cue');
    assert.deepEqual(await color(other.locator('.cell-description')), resting);
    await page.screenshot({ path: path.join(output, `library-${dark ? 'dark' : 'light'}.png`) });
    await first.getByRole('button', { name: 'View note', exact: true }).click();
    await page.screenshot({ path: path.join(output, `notes-expanded-${dark ? 'dark' : 'light'}.png`) });
    await first.getByRole('button', { name: 'Add note', exact: true }).click();
    await first.getByRole('textbox', { name: 'New instrument note' }).fill('Record the ambient temperature with the result.');
    await page.screenshot({ path: path.join(output, `notes-editor-${dark ? 'dark' : 'light'}.png`) });
    await first.getByRole('button', { name: 'Cancel', exact: true }).click();
    await first.getByRole('button', { name: 'Collapse note', exact: true }).click();
  }
  await page.evaluate(() => { document.body.classList.add('light-mode'); document.body.classList.remove('dark-mode'); });
  for (const [documentZoom, libraryZoom] of [[1, 1], [1, .9], [.9, 1], [1.25, 1]]) {
    await page.evaluate(([documentZoom, libraryZoom]) => { document.documentElement.style.zoom = String(documentZoom); window.setLibraryZoom(libraryZoom); }, [documentZoom, libraryZoom]);
    await first.locator('.instrument-library-name').click();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    const edge = await library.evaluate(node => {
      const headerBottom = Math.max(...[...node.querySelectorAll('thead tr:first-child th')].map(cell => cell.getBoundingClientRect().bottom));
      const outline = node.querySelector('.instrument-selection-outline path');
      return { headerBottom, outlineTop: outline.getBoundingClientRect().top, stroke: getComputedStyle(outline).strokeWidth };
    });
    assert.ok(edge.outlineTop - edge.headerBottom >= .7, `First row's full selection stroke clears its header at ${documentZoom}/${libraryZoom}: ${JSON.stringify(edge)}`);
    const before = await library.boundingBox();
    await first.locator('.instrument-library-name').click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Actions' });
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
  await page.evaluate(() => { document.documentElement.style.zoom = '1'; window.setLibraryZoom(1); });
  await first.locator('.cell-description').hover();
  await page.waitForTimeout(150);
  await first.locator('.instrument-library-specifications').click();
  await first.locator('.cell-description').click({ button: 'right' });
  await page.getByRole('menu', { name: 'Actions' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('menu', { name: 'Actions' }).waitFor({ state: 'detached' });
  assert.ok(await first.locator('.cell-tolerance').count(), 'Escape dismisses the menu before collapsing instrument specifications');
  assert.ok(await first.locator('[data-cell-selected]').count(), 'Escape dismisses the menu without clearing its instrument selection');
  assert.deepEqual(errors, []);
  console.log('PASS library neutral/hover/selected surfaces, full first-row outlines at 90/100/125%, visible portaled context menus, actions and Escape. Screenshots: ' + output);
} catch (error) {
  console.error(error);
  await page?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
