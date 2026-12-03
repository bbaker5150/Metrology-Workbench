import { checkTabularZoom } from "./tabular-zoom-checks.mjs";
import { checkQualifierRanges } from "./qualifier-range-checks.mjs";
import { prepareInputTasking } from "./input-tasking-checks.mjs";
export function prepareTaskingTypeB(session) {
  prepareInputTasking(session);
  const component = (kind, name, point) => {
    const id = `${kind}-${point}`;
    const def = { id, kind, name, measurementUnit: "V", outputUnit: "V", mode: "standard", distribution: "1", columns: [{ id: "u", name: "Uncertainty" }], rows: [{ id: "r", point, values: { u: { value: .1 } } }], equation: "x/100", pointVariable: "x", variables: { x: { value: "" } } };
    return { id: `record-${id}`, kind, name, budgetComponent: { id: `component-${id}`, name, type: "B", isManual: true, dynamicDefinitionId: id, dynamicOutputId: "u", dynamicDefinition: def } };
  };
  session.uuts[0].instrument.typeBComponents = [component("table", "UUT matching table", 5), component("table", "UUT nonmatching table", 9), component("equation", "UUT point equation", 5)];
  session.tmdes[0].instrument.typeBComponents = [component("equation", "TMDE point equation", 5)];
  const blank = structuredClone(session.testPoints[0]);
  Object.assign(blank, { id: "blank-inputs", equationString: "a+b+d+d/c", variableMappings: { a: "", b: "", c: "", d: "" }, variableNominals: {}, components: [] });
  blank.testPointInfo.parameter.value = "";
  session.testPoints.push(blank);
}
export async function checkTaskingTypeB({ frame, page, saved, until, check }) {
  await page.setViewportSize({ width: 1600, height: 1050 });
  const expand = frame.getByRole("button", { name: "Expand measurement area", exact: true });
  if (await expand.count()) await expand.first().click();
  const point = frame.locator('[data-point-id="point"]');
  await point.locator('[data-sidebar-column="pfa"]').click();
  const add = frame.getByRole("button", { name: "Add component to budget", exact: true });
  await add.first().click();
  const menu = frame.getByRole("dialog", { name: "Add component to budget", exact: true });
  // Source options start with the component name; their separate Disassociate
  // action includes that name later in its accessible label.
  check("matching instrument tables are offered from the UUT", await menu.getByRole("button", { name: /^UUT matching table\b/ }).count() === 1);
  check("nonmatching instrument tables are omitted", await menu.getByRole("button", { name: /^UUT nonmatching table\b/ }).count() === 0);
  check("TMDE equations are available without adding its accuracy first", await menu.getByRole("button", { name: /^TMDE point equation\b/ }).count() === 1);
  await menu.getByRole("button", { name: /^UUT matching table\b/ }).click();
  await menu.getByRole("button", { name: /^TMDE point equation\b/ }).click();
  await frame.locator(".analysis-tabs").click({ position: { x: 5, y: 5 } });
  check("reusable components attach only to the selected input", await until(() => saved().testPoints[0].components.filter(c => c.associatedTypeBId).length === 2 && saved().testPoints[0].components.filter(c => c.associatedTypeBId).every(c => c.variableSymbol === "a")));
  check("instrument equation evaluates at the destination nominal", await until(async () => (await frame.locator(".budget-dynamic-row").filter({ hasText: "TMDE point equation" }).innerText()).includes("0.05")));
  const row = frame.locator(".budget-dynamic-row").filter({ hasText: "TMDE point equation" });
  const target = frame.locator(".instrument-equipment-table").first().locator("tr.instrument-function-row").first();
  const handle = row.locator(".budget-source-cell");
  await handle.scrollIntoViewIfNeeded();
  const start = await handle.boundingBox();
  await page.mouse.move(start.x + 8, start.y + start.height - 5);
  await page.mouse.down();
  await page.mouse.move(start.x + 8 + 15, start.y + start.height - 5, { steps: 8 });
  await target.scrollIntoViewIfNeeded();
  const end = await target.boundingBox();
  await page.mouse.move(end.x + 30, end.y + end.height / 2, { steps: 12 });
  await page.mouse.move(end.x + 32, end.y + end.height / 2);
  await page.mouse.up();
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tasking-drop.png` });
  check("dropping a budget component requests association confirmation", await until(async () => await frame.getByText("Associate Type B component", { exact: true }).count() === 1));
  await frame.getByRole("button", { name: "Confirm", exact: true }).click();
  check("confirmed drop stores an instrument definition without source input binding", await until(() => saved().uuts[0].instrument.typeBComponents.length === 4 && !saved().uuts[0].instrument.typeBComponents.at(-1).budgetComponent.variableSymbol));
  check("source cells support drag without a separate grip icon", await frame.locator(".budget-component-drag").count() === 0);
  await frame.evaluate(() => location.reload());
  await frame.getByRole("combobox", { name: "Analysis Session" }).waitFor();
  await frame.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
  await frame.getByRole("button", { name: "Instrument Library", exact: true }).click();
  const library = frame.getByRole("dialog", { name: "Instrument library", exact: true });
  check("library uses the same instrument table as the workspace", await library.locator(".instrument-equipment-table").count() === 1 && await library.locator(".library-table").count() === 0);
  check("library omits function sections and Type B authoring", await library.locator(".function-spec-section, .typeb-card, .budget-dynamic-row").count() === 0 && await library.getByRole("button", { name: "Add Type B component", exact: true }).count() === 0);
  check("opening the library preserves the associated instrument components", saved().uuts[0].instrument.typeBComponents.length === 4);
  await library.getByRole("button", { name: "Close instrument library", exact: true }).click();
  // Reusable table/equation authoring is tested in the budget where it remains
  // available. The library uses the TMDE range and additional-uncertainty editors.
  const definitionsBefore = new Set((saved().dynamicBudgetDefinitions || []).map(d => d.id));
  await add.first().click();
  await frame.getByRole("button", { name: /^Add manual component/ }).click();
  const addedManual = frame.locator('.budget-inline-manual-row.is-editing-name:not(.budget-dynamic-row)');
  await addedManual.locator('[data-budget-field="tolerance"]').click();
  await addedManual.getByRole('button', { name: 'Change uncertainty type' }).click();
  await addedManual.getByRole('button', { name: 'Table', exact: true }).click();
  const newTable = frame.locator('.budget-dynamic-row.is-editing-tolerance');
  await newTable.getByRole('button', { name: 'Edit error source name' }).click();
  // The shared tolerance editor closes when focus moves to the name cell,
  // so the row switches from editing-tolerance to editing-name.
  const sourceName = frame.getByRole('textbox', { name: 'Error source name', exact: true });
  await sourceName.fill('Temporary switched table');
  await sourceName.press('Enter');
  const tableEditor = frame.locator(".budget-dynamic-row").filter({ hasText: "Temporary switched table" });
  await tableEditor.locator(".dynamic-tolerance-cell").click();
  await tableEditor.locator('[data-dynamic-cell="0:0"]').fill('5');
  await tableEditor.locator('[data-dynamic-cell="0:1"]').fill('.01');
  check('budget table inputs share the themed inline styling', await tableEditor.locator('[data-dynamic-cell="0:1"]').evaluate(node => getComputedStyle(node).borderRadius === '4px' && getComputedStyle(node).backgroundColor !== 'rgb(255, 255, 255)'));
  await tableEditor.getByLabel('Measurement point row 1', {exact:true}).fill('98');
  await tableEditor.getByRole('button', {name:'Add table row after row 1',exact:true}).click();
  await tableEditor.getByLabel('Measurement point row 2', {exact:true}).fill('100');
  await tableEditor.getByRole('button', {name:'Add table row after row 1',exact:true}).click();
  await tableEditor.getByLabel('Measurement point row 2', {exact:true}).fill('99');
  check('tabular add inserts between existing rows', await tableEditor.getByLabel('Measurement point row 3', {exact:true}).inputValue() === '100');
  check('tabular column fields fit their longest value with equal compact widths', await tableEditor.locator('[data-dynamic-cell$=":0"]').evaluateAll(inputs => {
    const widths=inputs.map(input=>input.getBoundingClientRect().width);
    return Math.max(...widths)-Math.min(...widths)<1 && widths.every(width=>width<70);
  }));
  check('tabular add precedes delete and internal separators remain consistent', await tableEditor.locator('.dynamic-lookup-table').evaluate(table => {
    const add=table.querySelector('.dynamic-row-add').getBoundingClientRect(), remove=table.querySelector('.dynamic-row-remove').getBoundingClientRect();
    return add.right <= remove.left + 1 && [...table.querySelectorAll('th,td')].every(cell=>getComputedStyle(cell).borderBottomWidth==='1px');
  }));
  check('tabular units sit beside their column names', await tableEditor.evaluate(row => {
    return ['Point','Uncertainty'].every((label,index)=>row.querySelectorAll('.dynamic-lookup-table th')[index].querySelector('.dynamic-unit-summary'));
  }));
  check('tabular inputs align across rows with internal dividers', await tableEditor.locator('.dynamic-lookup-table').evaluate(table => {
    const rows=[...table.tBodies[0].rows];
    return rows.every(row=> {
      const a=row.cells[0].querySelector('.dynamic-cell-value').getBoundingClientRect(), b=row.cells[1].querySelector('.dynamic-cell-value').getBoundingClientRect();
      const ac=row.cells[0].getBoundingClientRect(), bc=row.cells[1].getBoundingClientRect();
      return row.cells[1].textContent.trim()==='±' && Math.abs(a.top-b.top)<1 && Math.abs(a.height-b.height)<1 && Math.abs(a.left+a.width/2-ac.left-ac.width/2)<1 && Math.abs(b.left+b.width/2-bc.left-bc.width/2)<1 && getComputedStyle(row.cells[0]).borderRightWidth==='1px';
    }) && getComputedStyle(table.tHead.rows[0].cells[0]).borderRightWidth==='1px';
  }));
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tasking-builder-table.png` });
  await frame.getByRole("button", { name: "Switch to light mode", exact: true }).click();
  await until(() => (saved().dynamicBudgetDefinitions || []).some(d => !definitionsBefore.has(d.id)));
  const temporary = saved().dynamicBudgetDefinitions.find(d => !definitionsBefore.has(d.id));
  const temporaryRow = frame.locator(".budget-dynamic-row").filter({ hasText: temporary.name });
  await temporaryRow.hover();
  await temporaryRow.getByRole("button", { name: "Remove dynamic component", exact: true }).click();
  check("deleting the final table instance removes its unused saved definition", await until(() => !saved().dynamicBudgetDefinitions.some(d => d.id === temporary.id)));
  await add.first().click();
  check("deleted table is no longer offered by the Add menu", await menu.getByRole("button", { name: new RegExp(temporary.name) }).count() === 0);
  await frame.locator(".analysis-tabs").click({ position: { x: 5, y: 5 } });
  // The hovered column paints through the row's full height, including padding,
  // while adjacent columns keep their own surface.
  const blank = frame.locator('[data-point-id="blank-inputs"]');
  await frame.locator(".analysis-tabs").hover();
  await blank.locator('[data-sidebar-column="value"]').hover();
  check("hover fills the target column through the full measurement row", await blank.evaluate(row => {
    const target = row.querySelector('[data-sidebar-column="value"]');
    const sibling = row.querySelector('[data-sidebar-column="pfa"]');
    return target.classList.contains('is-cell-hovered') &&
      !sibling.classList.contains('is-cell-hovered') &&
      getComputedStyle(row).backgroundImage.includes('linear-gradient') &&
      getComputedStyle(target).backgroundColor === 'rgba(0, 0, 0, 0)' &&
      getComputedStyle(sibling).backgroundImage === 'none';
  }));
  check("measurement-area background reaches the full row width", await point.evaluate(node => {
    const group = node.closest(".measurement-group-container");
    const header = group.querySelector(".area-header-sticky").getBoundingClientRect();
    const row = node.getBoundingClientRect();
    return header.right >= row.right - 1;
  }));
  await blank.locator('[data-sidebar-column="pfa"]').click();
  await add.first().click();
  await frame.getByRole("button", { name: /^Add manual component/ }).click();
  const name = frame.getByRole("textbox", { name: "Error source name", exact: true });
  await name.fill("Recovered draft source");
  await until(() => saved().testPoints.find(p => p.id === "blank-inputs").components.length === 1);
  await frame.evaluate(() => location.reload());
  await frame.getByRole("combobox", { name: "Analysis Session" }).waitFor();
  check("refresh restores the selected point and an uncommitted manual draft", await until(async () => (await frame.getByRole("textbox", { name: "Error source name", exact: true }).count() === 1 && await frame.getByRole("textbox", { name: "Error source name", exact: true }).inputValue() === "Recovered draft source") || await frame.locator(".budget-inline-manual-row").filter({ hasText: "Recovered draft source" }).count() === 1));
  await frame.locator(".analysis-tabs").click({ position: { x: 5, y: 5 } });
  check("unnamed input components appear in just one budget", await until(async () => await frame.locator(".budget-inline-manual-row").filter({ hasText: "Recovered draft source" }).count() === 1));
  check("the recovered component keeps its equation-symbol binding", await until(() => saved().testPoints.find(p => p.id === "blank-inputs").components[0].variableSymbol === "a"));
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tasking-recovered-input.png` });
  await point.locator('[data-sidebar-column="pfa"]').click();
  await point.locator('[data-sidebar-column="pfa"]').click({ modifiers: ["Control"] });
  const breakdown = frame.locator(".breakdown-modal-content").filter({ has: frame.locator(".risk-input-trace") });
  await breakdown.waitFor();
  check("risk breakdown traces manual and reusable uncertainty sources", await breakdown.getByText("UUT matching table", { exact: true }).count() > 0 && await breakdown.getByText("TMDE point equation", { exact: true }).count() > 0);
  check("risk breakdown explains signed bias and metric equations", await breakdown.getByText("3. Apply signed bias", { exact: true }).count() === 1 && await breakdown.getByText("4. Follow the calculation for this metric", { exact: true }).count() === 1);
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tasking-risk-breakdown.png` });
  await breakdown.locator(".modal-close-button").click();
  const instrumentCell = frame.locator('.instrument-equipment-table').nth(1).locator('tr.instrument-function-row .cell-tolerance').first();
    await instrumentCell.locator('.inline-tolerance-summary').click();
    await instrumentCell.getByRole('button', {name:'Change uncertainty type',exact:true}).click();
    await instrumentCell.getByRole('button', {name:'Equation',exact:true}).click();
    const inlineEquation = instrumentCell.getByRole('textbox', {name:'Uncertainty equation',exact:true});
    await frame.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
    check("instrument equation uses the themed inline editor", await inlineEquation.evaluate(node => getComputedStyle(node).backgroundColor !== "rgb(255, 255, 255)" && getComputedStyle(node).borderRadius === "4px"));
    await frame.getByRole("button", { name: "Switch to light mode", exact: true }).click();
    await inlineEquation.fill('a+b');
    await inlineEquation.press('Enter');
    check('Enter commits the uncertainty equation while retaining its expanded editor and internal focus', await until(async () =>
      await instrumentCell.locator('.inline-tolerance-editor').count() === 1 && await inlineEquation.count() === 0 &&
      await instrumentCell.locator('.dynamic-equation-summary .katex').count() === 1 &&
      await instrumentCell.evaluate(cell => cell.querySelector('.inline-tolerance-editor')?.contains(document.activeElement))));
    const savedInstrumentEquation = () => {
      const tmde = saved().tmdes.find(item => item.id === 'tmde');
      const ranges = [...(tmde?.ranges || []), ...(tmde?.instrument?.functions || []).flatMap(fn => fn.ranges || [])];
      return ranges.some(range => range.id === 'tmde-low' && range.tolerances?.tmdeUncertaintyDefinition?.equation === 'a+b');
    };
    check('Enter persists the equation on the edited TMDE range', await until(savedInstrumentEquation));
    await frame.locator('.analysis-tabs').click({ position: { x: 5, y: 5 } });
    check('clicking away intentionally dismisses the instrument tolerance editor', await until(async () =>
      await instrumentCell.locator('.inline-tolerance-editor').count() === 0 && await instrumentCell.locator('.inline-tolerance-summary').count() === 1));
    await instrumentCell.locator('.inline-tolerance-summary').click();
    check('reopening tolerance preserves the saved KaTeX preview without automatically editing it', await until(async () =>
      await inlineEquation.count() === 0 && await instrumentCell.locator('.dynamic-equation-summary .katex').count() === 1 &&
      await instrumentCell.locator('input:focus').count() === 0));
    await instrumentCell.getByRole('button', {name:'Edit uncertainty equation',exact:true}).click();
    check('clicking the KaTeX preview reopens the committed equation with focus', await inlineEquation.inputValue() === 'a+b' && await inlineEquation.evaluate(input => input === document.activeElement));
    await inlineEquation.press('Tab');
    check('leaving the equation restores its compact KaTeX preview without losing the saved value', await until(async () =>
      await instrumentCell.locator('.dynamic-equation-summary .katex').count() === 1 && savedInstrumentEquation()));
    check('equation editor fits its column and settles without resizing feedback', await instrumentCell.evaluate(async cell => {
      const widths=[];
      for(let i=0;i<40;i++) { await new Promise(requestAnimationFrame); if(i>15) widths.push(cell.getBoundingClientRect().width); }
      const scroll=cell.querySelector('.dynamic-table-scroll');
      const equation=cell.querySelector('.dynamic-equation-inputs').getBoundingClientRect();
      const toolbar=cell.querySelector('.instrument-tolerance-toolbar').getBoundingClientRect();
      const toggle=cell.querySelector('.dynamic-budget-modebar').getBoundingClientRect();
      return Math.max(...widths)-Math.min(...widths)<1 && scroll.scrollWidth<=scroll.clientWidth+1
        && Math.abs(equation.left+equation.width/2-toolbar.left-toolbar.width/2)<1
        && Math.abs(equation.top+equation.height/2-toggle.top-toggle.height/2)<1;
    }));
    await instrumentCell.getByRole('button', {name:'Change uncertainty type',exact:true}).click();
  await instrumentCell.getByRole('button', {name:'Table',exact:true}).click();
  check('tabular auto width settles without growing on each frame', await instrumentCell.evaluate(async cell => {
    const table=cell.closest('.instrument-equipment-table');
    for(let i=0;i<8;i++) await new Promise(requestAnimationFrame);
    const widths=[];
    for(let i=0;i<20;i++) { await new Promise(requestAnimationFrame); widths.push(table.getBoundingClientRect().width); }
    return Math.max(...widths)-Math.min(...widths)<1;
  }));
  await checkTabularZoom({ editor: instrumentCell, check });
  const pointUnitSummary=instrumentCell.getByRole('button',{name:'Edit point unit',exact:true});
  await pointUnitSummary.click();
  check('Point header opens its own unit and prefix controls',await instrumentCell.getByRole('button',{name:'Point unit base unit',exact:true}).isVisible() && await instrumentCell.getByRole('button',{name:'Point unit prefix',exact:true}).isVisible());
  await instrumentCell.getByLabel('Measurement point row 1',{exact:true}).click();
  const unitSummary=instrumentCell.getByRole('button',{name:'Edit uncertainty unit',exact:true});
  check('tabular units start as a collapsed summary',await unitSummary.isVisible());
  await unitSummary.click();
  check('tabular unit summary opens both selectors',await instrumentCell.getByRole('button',{name:'Uncertainty unit base unit',exact:true}).isVisible() && await instrumentCell.getByRole('button',{name:'Uncertainty unit prefix',exact:true}).isVisible());
  for (const zoom of [0.8, 1, 1.25]) {
    await instrumentCell.evaluate((cell, zoom) => { cell.closest('table').style.zoom = zoom; window.dispatchEvent(new Event('resize')); }, zoom);
    check(`expanded uncertainty units fit on one line at zoom ${zoom}`, await until(() => instrumentCell.evaluate(cell => {
      const heading = cell.querySelectorAll('.dynamic-column-heading')[1];
      const bounds = heading.getBoundingClientRect(), parent = heading.closest('th').getBoundingClientRect();
      const unit = heading.querySelector('.dynamic-unit-control').getBoundingClientRect();
      return bounds.left >= parent.left - 1 && bounds.right <= parent.right + 1 && unit.top >= bounds.top && unit.bottom <= bounds.bottom + 1 && getComputedStyle(heading).flexWrap === 'nowrap';
    })));
  }
  await instrumentCell.evaluate(cell => { cell.closest('table').style.removeProperty('zoom'); window.dispatchEvent(new Event('resize')); });
  await instrumentCell.getByLabel('Measurement point row 1',{exact:true}).fill('0');
  check('tabular unit selectors collapse when editing a value',await unitSummary.isVisible());
  await instrumentCell.getByLabel('Uncertainty row 1',{exact:true}).fill('1');
  await instrumentCell.getByRole('button',{name:'Add table row after row 1',exact:true}).click();
  await instrumentCell.getByLabel('Measurement point row 2',{exact:true}).fill('1');
  await instrumentCell.getByLabel('Uncertainty row 2',{exact:true}).fill('2');
  await instrumentCell.getByRole('button',{name:'Change uncertainty type',exact:true}).click();
  await instrumentCell.getByRole('button',{name:'Change uncertainty type',exact:true}).click();
  for (const theme of ['light','dark']) {
    await frame.evaluate(theme=>{document.body.classList.toggle('light-mode',theme==='light');document.body.classList.toggle('dark-mode',theme==='dark');},theme);
    check(`tabular horizontal dividers span the compact table in ${theme} mode`, await instrumentCell.locator('.dynamic-table-scroll').evaluate(scroll=>{
      const bounds=scroll.getBoundingClientRect(), table=scroll.querySelector('table');
      const borderColor=getComputedStyle(table.rows[0].cells[0]).borderBottomColor;
      return bounds.width>0 && borderColor!=='rgba(0, 0, 0, 0)' && [...table.rows].every(row=>{
        const cells=[...row.cells], boxes=cells.map(cell=>cell.getBoundingClientRect());
        return Math.abs(boxes[0].left-bounds.left)<1 && Math.abs(boxes.at(-1).right-bounds.right)<1 && cells.every((cell,index)=>{
          const style=getComputedStyle(cell), box=boxes[index];
          return box.width>0 && box.height>0 && style.borderBottomStyle==='solid' && style.borderBottomWidth==='1px' && style.borderBottomColor===borderColor && (index===0 || Math.abs(boxes[index-1].right-box.left)<1);
        });
      });
    }));
    check(`instrument tabular grid centers inputs with internal dividers in ${theme} mode`, await instrumentCell.locator('.dynamic-lookup-table').evaluate(table=>{
      const header=table.tHead.rows[0].cells[0].getBoundingClientRect();
      return [...table.tHead.rows[0].cells].slice(0,-1).every((cell, index)=>{
        const range=document.createRange(); range.selectNodeContents(cell);
        const text=range.getBoundingClientRect(), box=cell.getBoundingClientRect();
        const widestContent = Math.max(text.width, ...[...table.tBodies[0].rows].map(row => row.cells[index].querySelector('.dynamic-cell-value').getBoundingClientRect().width));
        return box.width >= widestContent && box.width-widestContent<=12 && Math.abs((text.left-box.left)-(box.right-text.right))<2;
      }) && getComputedStyle(table).borderCollapse==='separate' && getComputedStyle(table).borderSpacing==='0px' && [...table.tBodies[0].rows].every(row=>{
        const cells=[row.cells[0],row.cells[1]], bounds=cells.map(cell=>cell.getBoundingClientRect());
        return Math.abs(bounds[0].right-bounds[1].left)<1 && Math.abs(bounds[0].right-header.right)<1 && cells.every(cell=>{
          const box=cell.getBoundingClientRect(), input=cell.querySelector('.dynamic-cell-value').getBoundingClientRect(), style=getComputedStyle(cell);
          return Math.abs(input.left+input.width/2-box.left-box.width/2)<1 && style.borderBottomWidth==='1px' && style.borderBottomColor===getComputedStyle(row.cells[0]).borderRightColor;
        });
      });
    }));
    check(`compact table and its column headings stay centered in ${theme} mode`, await instrumentCell.evaluate(cell=>{
      const table=cell.querySelector('.dynamic-lookup-table'), scroll=cell.querySelector('.dynamic-table-scroll').getBoundingClientRect();
      const headers=[...table.tHead.rows[0].cells].slice(0,-1), bounds=table.getBoundingClientRect();
      const editor=cell.querySelector('.inline-tolerance-editor').getBoundingClientRect();
      return bounds.width>0 && bounds.height>0 && Math.abs(bounds.left+bounds.width/2-scroll.left-scroll.width/2)<2 && Math.abs(bounds.left+bounds.width/2-editor.left-editor.width/2)<2 && headers.every(header=>{
        const heading=header.querySelector('.dynamic-column-heading'), unit=heading?.querySelector('.dynamic-unit-summary');
        if (!unit) return false;
        const column=header.getBoundingClientRect(), label=heading.getBoundingClientRect(), summary=unit.getBoundingClientRect();
        return label.width>0 && summary.width>0 && summary.height>0 && Math.abs(label.left+label.width/2-column.left-column.width/2)<2 && label.left>=column.left-1 && label.right<=column.right+1 && summary.left>=label.left-1 && summary.right<=label.right+1 && summary.top>=label.top-1 && summary.bottom<=label.bottom+1 && getComputedStyle(heading).flexWrap==='nowrap';
      });
    }));
    check(`tabular symmetry sits at the left opposite its gear in ${theme} mode`, await instrumentCell.evaluate(cell=>{
      const mode=cell.querySelector('.dynamic-symmetry-slot').getBoundingClientRect(), gear=cell.querySelector('[aria-label="Change uncertainty type"]').getBoundingClientRect();
      const toolbar=cell.querySelector('.instrument-tolerance-toolbar').getBoundingClientRect();
      return Math.abs(mode.left-toolbar.left)<8 && mode.right<gear.left && Math.abs(mode.top+mode.height/2-gear.top-gear.height/2)<2;
    }));
    check(`completed tabular values are plain until edited in ${theme} mode`, await instrumentCell.locator('input[data-has-value="true"]').evaluateAll(inputs=>inputs.every(input=>getComputedStyle(input).borderTopColor==='rgba(0, 0, 0, 0)' && getComputedStyle(input).backgroundColor==='rgba(0, 0, 0, 0)')));
    check(`tabular row actions fit without horizontal scrolling in ${theme} mode`, await instrumentCell.locator('.dynamic-table-scroll').evaluate(scroll=> {
      const bounds=scroll.getBoundingClientRect();
      return scroll.scrollWidth<=scroll.clientWidth+1 && [...scroll.querySelectorAll('.dynamic-row-action-cell > button')].every(button=>button.getBoundingClientRect().right<=bounds.right+1);
    }));
    const hoverRow=instrumentCell.locator('.dynamic-lookup-table tbody tr').first();
    await hoverRow.hover();
    const hoverGeometry=await hoverRow.evaluate(row=>{
      const style=getComputedStyle(row), bounds=row.getBoundingClientRect(), scroll=row.closest('.dynamic-table-scroll').getBoundingClientRect();
      return {cellColors:[...row.cells].map(cell=>getComputedStyle(cell).backgroundColor),rowColor:style.backgroundColor,left:bounds.left-scroll.left,right:bounds.right-scroll.right,width:bounds.width,height:bounds.height,hovered:row.matches(':hover')};
    });
    check(`tabular hover highlight spans the compact table in ${theme} mode`, hoverGeometry.hovered && hoverGeometry.width>0 && hoverGeometry.height>0 && hoverGeometry.rowColor!=='rgba(0, 0, 0, 0)' && hoverGeometry.cellColors.every(color=>color==='rgba(0, 0, 0, 0)' || color===hoverGeometry.rowColor) && Math.abs(hoverGeometry.left)<1 && Math.abs(hoverGeometry.right)<1, JSON.stringify(hoverGeometry));
    await instrumentCell.locator('.instrument-tolerance-toolbar').hover();
    check(`tabular actions stay hidden off-row in ${theme} mode`, await instrumentCell.locator('.dynamic-row-action-cell > button').evaluateAll(buttons=>buttons.every(button=>getComputedStyle(button).opacity==='0')));
    if(process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await instrumentCell.screenshot({path:`${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/instrument-tabular-${theme}.png`});
  }
  await instrumentCell.getByRole('button',{name:'Change uncertainty type',exact:true}).click();
  await instrumentCell.getByRole('button',{name:'Manual',exact:true}).click();
  await frame.locator('.analysis-tabs').click({position:{x:5,y:5}});

  await checkQualifierRanges({ frame, page, saved, until, check });

}
