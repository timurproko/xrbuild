import { observeHeadset } from './immersive.mjs';

export async function collectInputs(run, variant, io) {
  const { step, api, sleep, ask, reading, relaunch } = io;
  const rows = [];
  for (const style of variant.controllers && !variant.hands ? ['realistic','simple','off'] : [undefined]) {
    const general = { inputs: variant.inputs ?? ['hand','controller'], ...(style ? { controllerModels: style } : {}) };
    await relaunch(() => observeHeadset(run, { general }, api, sleep, step, async (read, settings) => {
      const sample = async (label) => {
        const initial = await read(); let head = initial;
        // Pickup and aim need a sample after the wearer's answer, not the last second's pose.
        for (const until = Date.now()+3500; Date.now()<until; ) {
          await sleep(100); head = await read();
          if (head.diagnostic && head.diagnostic !== initial.diagnostic) break;
        }
        const row = { ...settings, label, hands: head.inputs?.hands ?? null, controllers: head.inputs?.controllers ?? null, tracked: head.inputs?.tracked ?? null, diagnostic: head.diagnostic !== initial.diagnostic ? head.diagnostic ?? null : null };
        rows.push(row); reading(row);
      };
      if (style) {
        const name = { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' }[style];
        await ask(`${name}: point at a button. Styles switch automatically. Where is the dot?`, ['On target','Offset','No dot','Could not tell']);
        await sample(`${name}: aim`);
        await ask(`${name}: how does the dot look?`, ['Sharp','Blurred','No dot','Could not tell']);
      } else if (variant.controllers) {
        await ask('Put both controllers down and raise your hands.', ['Hands raised','Could not tell']);
        await sample('Before pickup');
        await ask('Pick up one controller and touch a button with your other hand.', ['Picked up','Could not tell']);
        await sample('After pickup');
      } else {
        await ask('Raise your hands, then press a controller trigger. What worked?', ['Hands only','Controller also worked','Neither','Could not tell']);
        await sample('Hands only');
      }
    }));
  }
  return rows;
}

export async function collectAppearance(run, part, presets, io) {
  const { step, api, sleep, ask, reading, relaunch } = io;
  const [mode] = part.id.split('-'), style = part.name.split(' · ')[0];
  const preset = presets.find(p => p.name === style && p.id !== 'default');
  if (!preset) throw new Error(`The required ${style} Hands preset is not available. No other preset was substituted.`);
  if (style === 'Meta OS') await ask('Look at your hands in the headset system menu. Bend your fingers and inspect the wrist edge, then return.', ['Reference seen','Reference unavailable']);
  return relaunch(() => observeHeadset(run, { general: { mode, inputs: ['hand'] }, hands: { presetId: preset.id } }, api, sleep, step, async (read, settings) => {
    reading({ ...settings, style });
    if (mode !== settings.mode) throw new Error(`The requested ${mode.toUpperCase()} appearance is unavailable in this session.`);
    const choices = style === 'Meta OS' ? ['Matches reference','Different','No hands','Could not compare'] : style === 'Off' ? ['Not visible','Still visible','Could not tell'] : ['Skeleton visible','Unexpected appearance','No hands','Could not tell'];
    await ask(`${style} in ${mode.toUpperCase()}: bend your fingers. How do they look?`, choices);
    await ask('Look at the wrist edge. What do you see?', choices);
    for (const side of ['left','right']) await ask(`Touch a button with your ${side} hand. Did it respond?`, ['Responded','Did not respond','Could not tell']);
    return { requested: style, mode: settings.mode, observed: true };
  }));
}
