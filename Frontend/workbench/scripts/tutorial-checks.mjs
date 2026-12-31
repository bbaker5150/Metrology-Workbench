import { prepareWorkspacePolish } from './workspace-polish-checks.mjs';

export const prepareTutorial = session => prepareWorkspacePolish(session);

// Plays the whole tutorial inside the hosted single-file app, then checks the
// parts that depend on the browser: placement, zoom, menus and session safety.
export async function checkTutorial({ frame, page, sessions, saved, until, check }) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.locator('iframe#app').evaluate(node => { node.style.height = '100vh'; });
  const card = frame.getByRole('dialog', { name: 'Uncertalytics walkthrough', exact: true });
  const button = name => card.getByRole('button', { name, exact: true });
  const stepIs = id => until(async () => await card.getAttribute('data-step') === id);
  const jump = async (label, id) => {
    await card.getByRole('button', { name: /^chapter selection$/i }).click();
    await button(label).click();
    return stepIs(id);
  };
  const fits = () => until(() => card.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth
      && [...node.querySelectorAll('button')].filter(item => !item.closest('.tutorial-body, .tutorial-chapters')).every(item => {
        const box = item.getBoundingClientRect();
        return item.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      });
  }));
  const sessionPicker = frame.getByRole('combobox', { name: 'Analysis Session' });
  const originalName = saved().name;
  const original = JSON.stringify(saved());
  const isOwn = doc => /^Tutorial Session/.test(doc.name), isListed = doc => !doc._uncertaintyArchive;
  const ownSessions = () => [...sessions.values()].filter(doc => isOwn(doc) && isListed(doc));
  const choice = name => card.locator('.tutorial-choices button').filter({ hasText: name });

  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  check('tutorial opens on its welcome card', await stepIs('welcome'));
  await button('Continue').click();
  const needsExpanded = { resolution: '[data-tour="tmde-table"] .inline-resolution-editor', biases: '[data-tour="uut-table"] [title="Edit bias"]',
    'additional-uncertainties': '[data-tour="uut-table"] [aria-label="Add a secondary uncertainty"]' };
  const played = [];
  for (let step = 0; step < 50 && await card.getAttribute('data-step') !== 'finish'; step += 1) {
    const id = await card.getAttribute('data-step');
    if (needsExpanded[id]) check(`tutorial ${id}: shows its expanded cell`, await until(() => frame.locator(needsExpanded[id]).isVisible()));
    const action = button('Do it for me');
    if (await action.count()) {
      const waits = await button('Continue').isDisabled();
      await action.click();
      check(`tutorial ${id}: waits for its action, then unlocks Continue`, waits && await until(() => button('Continue').isEnabled()));
    }
    // Its body invites a double-click on the splitter, which parks it at an edge.
    if (id === 'splitter-bar') {
      const box = await frame.locator('.tutorial-highlight').first().boundingBox();
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 3);
      await page.waitForTimeout(300);
    }
    if (id === 'uut-creation') check('tutorial makes room for the instrument tables whatever the splitter was left at',
      await until(async () => (await frame.locator('[data-tour="uut-table"]').boundingBox())?.width > 600));
    if (!id.startsWith('chapter-')) {
      played.push(id);
      check(`tutorial ${id}: highlights its part of the app`, await until(async () => await frame.locator('.tutorial-highlight').count() > 0)
        && await card.locator('.tutorial-notice').count() === 0);
    }
    await button('Continue').click();
    await until(async () => await card.getAttribute('data-step') !== id);
  }
  check('tutorial plays all 34 steps to the end', played.length === 34 && await stepIs('finish'));
  check('the ruler ends green, with a check', await until(() => card.locator('.tutorial-scale.is-finished .tutorial-scale-badge').isVisible()));
  await button('Finish').click();
  check('tutorial closes when finished', await until(async () => await card.count() === 0));
  check('tutorial leaves the user\'s own session alone', JSON.stringify(saved()) === original);

  // Every way in but Resume starts a new run, in a session of its own.
  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  check('a finished run is not offered to resume', await button('Start Fresh').count() === 1 && await choice('Resume').count() === 0);
  const [finished] = ownSessions(), finishedRun = JSON.stringify(finished);
  await jump('2.2 UUT Creation', 'fresh');
  await button('Keep and Start').click();
  check('a step picked after finishing is not done yet, in a new session', await stepIs('uut-creation') && await until(() => ownSessions().length === 2)
    && await until(() => button('Do it for me').isEnabled()) && await button('Continue').isDisabled());
  await button('Do it for me').click();
  await until(() => button('Continue').isEnabled());
  await button('Close walkthrough').click();
  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  await choice('Resume').click();
  check('Resume goes on in the same session', await stepIs('uut-creation') && await until(() => button('Continue').isEnabled()) && ownSessions().length === 2);
  await jump('1.1 Analysis Sessions', 'fresh');
  await button('Back').click();
  await button('Back').click();
  check('Back from starting fresh returns to the run', await stepIs('uut-creation') && await button('Continue').isEnabled());
  await button('Close walkthrough').click();

  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  await choice('Start fresh').click();
  await button('Keep and Start').click();
  await button('Continue').click();
  check('starting fresh begins again with nothing done yet', await stepIs('analysis-sessions') && await until(() => button('Continue').isDisabled()));
  check('keeping the earlier runs leaves them as they were', ownSessions().length === 2 && JSON.stringify(ownSessions().find(doc => doc.id === finished.id)) === finishedRun);
  await button('Chapter selection').click();
  await button('Back').click();
  check('Back leaves chapter selection for the step it was opened from', await stepIs('analysis-sessions'));

  check('a chapter 1 step opened without a tutorial session makes one', await jump('1.2 Session Info', 'session-info')
    && await until(() => button('Do it for me').isEnabled()) && await card.locator('.tutorial-notice').count() === 0);

  await jump('2.9 Biases', 'biases');
  const bias = frame.locator(needsExpanded.biases), area = frame.locator('[data-tour="uut-table"] .function-header-collapse-btn');
  check('a step opened from the chapter list expands its cell', await until(() => bias.isVisible()));
  await page.waitForTimeout(1600);
  await card.locator('h3').click();
  await page.waitForTimeout(100);
  check('using the tutorial card keeps the cell expanded', await bias.isVisible());
  // Expanding again draws a new, unmarked button.
  const expandsAgain = async collapse => {
    await bias.evaluate(node => { node.dataset.seen = 'true'; });
    await collapse();
    return until(async () => await frame.locator(`${needsExpanded.biases}:not([data-seen])`).count() === 1);
  };
  check('a cell that collapses midway expands again', await expandsAgain(() => page.keyboard.press('Escape')));
  check('a measurement area that collapses midway expands again', await expandsAgain(() => area.click())
    && await card.locator('.tutorial-notice').count() === 0);

  await jump('5.3 New Test Point Shortcut', 'point-shortcut');
  const points = frame.locator('.point-grid-item'), valueOf = point => point.locator('[data-sidebar-column="value"]');
  const typeSixAndSeven = async point => {
    await until(async () => await points.count() === 2);
    await valueOf(point).click();
    for (const meters of ['6', '7']) {
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(300);
      await page.keyboard.type(meters);
    }
    await page.keyboard.press('Enter');
  };
  await typeSixAndSeven(points.first());
  check('typing over the copied test point does not finish step 5.3', await until(() => button('Put it back').isVisible()) && await button('Continue').isDisabled());
  await button('Put it back').click();
  check('the missing test point can be put back', await until(() => button('Continue').isEnabled()) && await points.count() === 4);

  await button('Close walkthrough').click();
  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  const earlier = ownSessions().map(doc => doc.id), others = () => JSON.stringify([...sessions.values()].filter(doc => !isOwn(doc)));
  const othersBefore = others();
  await choice('Start fresh').click();
  await button('Delete and Start').click();
  check('earlier tutorial sessions can be deleted when starting fresh, and only those', await stepIs('chapter-1') && earlier.length === 3
    && await until(() => ownSessions().length === 0) && others() === othersBefore);
  await jump('5.3 New Test Point Shortcut', 'point-shortcut');
  await typeSixAndSeven(points.last());
  await until(() => button('Continue').isEnabled());
  await button('Continue').click();
  const goal = card.locator('.tutorial-goals li').first(), isTicked = () => goal.evaluate(node => node.classList.contains('is-done'));
  check('step 5.4 starts with no test point selected', await stepIs('select-points')
    && await until(async () => await frame.locator('.point-grid-item:is(.active, .active-point)').count() === 0) && !await isTicked());
  const ctrlClick = point => valueOf(point).click({ modifiers: ['Control'], position: { x: 3, y: 3 } });
  await ctrlClick(points.nth(1));
  await ctrlClick(points.nth(2));
  await page.waitForTimeout(1200);
  check('step 5.4 says which test point is still to select', !await isTicked() && /7 m/.test(await card.locator('.tutorial-hint').innerText()));
  await ctrlClick(points.nth(3));
  check('Ctrl+clicking the three test points selects all three', await until(isTicked));

  await jump('3.3 Error Sources', 'error-sources');
  const menu = frame.locator('[data-tour="budget-component-menu"]');
  check('tutorial opens the error source menu when returning to it', await until(async () => await menu.count() === 1));
  await page.waitForTimeout(500);
  await card.locator('h3').click();
  check('using the tutorial card keeps the error source menu open', await menu.count() === 1);

  await jump('2.7 Distribution', 'distribution');
  const cell = frame.locator('[data-tour="tmde-table"] tr[data-instrument-id] .cell-distribution').first();
  const aligned = () => cell.evaluate(node => {
    const target = node.getBoundingClientRect(), box = document.querySelector('.tutorial-highlight')?.getBoundingClientRect();
    // The outline stays 5 px outside its target, but always inside the window.
    return Boolean(box) && [['left', -5, innerWidth], ['top', -5, innerHeight], ['right', 5, innerWidth], ['bottom', 5, innerHeight]].every(
      ([side, gap, size]) => Math.abs(box[side] - Math.max(2, Math.min(size - 2, target[side] + gap))) < 2.5);
  });
  for (const zoom of [1.25, 0.8, 1]) {
    await frame.locator('html').evaluate((node, value) => { node.style.zoom = String(value); }, zoom);
    await cell.scrollIntoViewIfNeeded();
    check(`tutorial highlight stays aligned at zoom ${zoom}`, await until(aligned) && await fits());
  }
  await page.setViewportSize({ width: 1000, height: 600 });
  await jump('2.9 Biases', 'biases');
  check('the longest tutorial step fits a short window', await fits());
  await jump('4.3 Reorder Instruments', 'reorder-instruments');
  await page.waitForTimeout(1600);
  // Leave the lower half showing below the table's header, which stays in place.
  const controls = frame.locator('[data-tour="uut-table"] .instrument-order-controls').first();
  const below = await controls.evaluate(async node => {
    const pane = node.closest('.results-content'), header = node.closest('table').tHead;
    for (let tries = 0; tries < 3; tries += 1) {
      const box = node.getBoundingClientRect();
      pane.scrollTop += box.top + box.height / 2 - header.getBoundingClientRect().bottom;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    const box = document.querySelector('.tutorial-highlight')?.getBoundingClientRect();
    return box ? Math.round(box.top - header.getBoundingClientRect().bottom) : null;
  });
  check('a highlight stops at the header its row scrolls under', below !== null && Math.abs(below) < 2, below);
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tutorial-short.png` });
  await button('Close walkthrough').click();
  await page.setViewportSize({ width: 1600, height: 1050 });
  // Hand the next checks the session they started with.
  await sessionPicker.click();
  await frame.getByRole('option', { name: originalName }).first().click();
  await page.locator('iframe#app').evaluate(node => { node.style.height = '900px'; });
}
