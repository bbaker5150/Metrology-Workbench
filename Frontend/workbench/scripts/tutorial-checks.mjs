import { prepareWorkspacePolish } from './workspace-polish-checks.mjs';

export const prepareTutorial = session => prepareWorkspacePolish(session);

// Plays the whole tutorial inside the hosted single-file app, then checks the
// parts that depend on the browser: placement, zoom, menus and session safety.
export async function checkTutorial({ frame, page, saved, until, check }) {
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

  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  check('tutorial opens on its welcome card', await stepIs('welcome'));
  await button('Continue').click();
  const played = [];
  for (let step = 0; step < 50 && await card.getAttribute('data-step') !== 'finish'; step += 1) {
    const id = await card.getAttribute('data-step');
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
  await button('Finish').click();
  check('tutorial closes when finished', await until(async () => await card.count() === 0));
  check('tutorial leaves the user\'s own session alone', JSON.stringify(saved()) === original);

  await frame.getByRole('button', { name: 'Open walkthrough', exact: true }).click();
  await button('Start Over').click();
  await button('Continue').click();
  check('Start Over begins again with nothing done yet', await stepIs('analysis-sessions') && await until(() => button('Continue').isDisabled()));
  await button('Chapter selection').click();
  await button('Back').click();
  check('Back leaves chapter selection for the step it was opened from', await stepIs('analysis-sessions'));

  check('a chapter 1 step opened without a tutorial session makes one', await jump('1.2 Session Info', 'session-info')
    && await until(() => button('Do it for me').isEnabled()) && await card.locator('.tutorial-notice').count() === 0);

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
  if (process.env.FEEDBACK_SCREENSHOT_DIRECTORY) await page.screenshot({ path: `${process.env.FEEDBACK_SCREENSHOT_DIRECTORY}/tutorial-short.png` });
  await button('Close walkthrough').click();
  await page.setViewportSize({ width: 1600, height: 1050 });
  // Hand the next checks the session they started with.
  await sessionPicker.click();
  await frame.getByRole('option', { name: originalName }).first().click();
  await page.locator('iframe#app').evaluate(node => { node.style.height = '900px'; });
}
