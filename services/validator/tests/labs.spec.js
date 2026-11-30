// Per-lab regression tests generated from labs/*/lab-manifest.yaml.
//
//  @vulnerable  the reference exploit must execute in Chromium (dialog on
//               the app origin, on the lab's route) for the victim user.
//  @secure      with the secure implementation active, the same exploit
//               must not execute anywhere during the victim simulation.
import { test, expect } from '@playwright/test';
import { loadManifests } from '../src/manifests.js';
import { controlRequest, runAttacker, runVictim } from '../src/runner.js';

const only = process.env.LAB ? process.env.LAB.split(',') : null;
const labs = loadManifests().filter((lab) => !only || only.includes(lab.id));

test.describe.configure({ mode: 'serial' });

for (const lab of labs) {
  test.describe(lab.id, () => {
    test(`exploit executes on the vulnerable build @vulnerable`, async ({ browser }) => {
      await controlRequest('/control/activate', { labId: lab.id, profile: 'vulnerable' });
      const attackerLog = await runAttacker(browser, lab);
      const result = await runVictim(browser, lab, { deliveredUrl: lab.regression?.deliver });
      await test.info().attach('victim-run', { body: JSON.stringify({ attackerLog, result }, null, 2), contentType: 'application/json' });
      expect(result.error, `victim simulation failed: ${result.error}`).toBeNull();
      expect(result.executions.length, 'no dialog was observed').toBeGreaterThan(0);
      expect(result.solved, `dialog fired outside ${lab.completion.route_pattern}: ${JSON.stringify(result.executions)}`).toBe(true);
    });

    test(`exploit is neutralised on the secure build @secure`, async ({ browser }) => {
      await controlRequest('/control/activate', { labId: lab.id, profile: 'secure' });
      let attackerOutcome = 'stored';
      try {
        await runAttacker(browser, lab);
      } catch (err) {
        // Server-side validation rejecting the payload is a valid defence.
        attackerOutcome = `rejected: ${err.message}`;
      }
      const result = await runVictim(browser, lab, { deliveredUrl: lab.regression?.deliver });
      await test.info().attach('victim-run', { body: JSON.stringify({ attackerOutcome, result }, null, 2), contentType: 'application/json' });
      expect(result.executions, 'a dialog opened on the secure build').toHaveLength(0);
      expect(result.solved).toBe(false);
    });
  });
}

test.afterAll(async () => {
  // Leave the application on the secure profile with a fresh database.
  await controlRequest('/control/activate', { labId: null, profile: 'secure' }).catch(() => {});
});
