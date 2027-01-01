import assert from 'node:assert/strict';

const shownCards = state => { let count = 0; state.app.scene.traverse(o => { if (o.userData.launcherCard) count++; }); return count; };

// The Launcher reads its app list in an effect after mount, so on a busy machine the list can arrive after
// componentApp's fixed 30 ms settle. Until it does there are no cards, Next page stays hidden and a swipe has no page to
// turn to, so a test that reads or presses them waits here first.
export async function waitForFirstAppList(state) {
  const deadline = Date.now() + 5000;
  while (!shownCards(state) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(shownCards(state), 'the Launcher shows its first app list before the test uses it');
}
