/*
  scene-meta.js: the static facts about each coin move and scene (no three.js), so a page can pick the
  right still before stage.js loads. scenes.js adds the motion to these.

    states, initial   the states a scene can show
    prev[state]       the state its intro starts from (the still shown while it loads)
    mark, marks       default coin and the ones it accepts
    progress, value   controls the scene reads (setProgress / setValue)
    live              keep the WebGL stage under reduced motion (the pose follows progress or value,
                      so no single still can stand in for it)
    ink               draws lines or glows in the page's ink colour, so its stills come per theme
                      (scene-state.webp for dark pages, scene-state-light.webp for light ones)
    fadeTop           fraction of the canvas height that fades in from its top edge (CSS mask), so a coin
                      falling in from above is never cut by a hard edge
    ship              'yes' (use it in the product), 'optional', or 'lab' (kept for review only; Dec 19
                      review: edge roll, slide and flip compete with the signature moments or are unseen)
*/
export const SCENE_META = {
  flip: {
    title: 'Flip',
    kind: 'move',
    use: '404 page: tap the coin to toss it (heads, tails). Lab only: nobody sees the 404 in the demo.',
    ship: 'lab',
    states: ['heads', 'tails'],
    initial: 'heads',
    prev: { heads: 'tails', tails: 'heads' },
    mark: 'gate',
    marks: ['gate', 'zec'],
  },
  'edge-spin': {
    title: 'Edge spin',
    kind: 'move',
    use: '"Confirming" -> "You\'re in": spins on its rim, settles like Euler\'s disk, lands face-up, then the gate opens (chrome) or turns gold (ZEC). The "You\'re in" signature.',
    ship: 'yes',
    states: ['confirming', 'in'],
    initial: 'in',
    prev: { confirming: 'confirming', in: 'confirming' },
    mark: 'gate',
    marks: ['gate', 'zec'],
    ink: true, // the open gate's light is gold on light pages
  },
  'edge-roll': {
    title: 'Edge roll',
    kind: 'move',
    use: 'Confirmations 0..N: position = progress, one tick per confirmation. The ZEC coin rolls in silver and turns gold once the last one lands. Lab only: it competes with edge spin; the product says "2 of 3 confirmations" next to CoinSpinner.',
    ship: 'lab',
    states: ['rolling'],
    initial: 'rolling',
    prev: {},
    mark: 'zec',
    marks: ['zec', 'gate'],
    progress: { initial: 0.34, label: 'Confirmations' },
    value: { initial: 3, min: 1, max: 12, step: 1, label: 'Ticks (N)' },
    live: true,
    ink: true,
  },
  slide: {
    title: 'Slide',
    kind: 'move',
    use: 'From a wallet card to the pay panel: travels between two DOM anchors. Lab only.',
    ship: 'lab',
    states: ['from', 'to'],
    initial: 'to',
    prev: { from: 'to', to: 'from' },
    mark: 'zec',
    marks: ['zec', 'gate'],
  },
  pop: {
    title: 'Pop',
    kind: 'move',
    use: 'A confirmed amount appears: scale in on the spring.',
    ship: 'yes',
    states: ['hidden', 'shown'],
    initial: 'shown',
    prev: { shown: 'hidden', hidden: 'shown' },
    mark: 'zec',
    marks: ['zec', 'gate'],
  },
  'rain-stack': {
    title: 'Rain and stack',
    kind: 'scene',
    use: 'Dashboard income: coins fall, bounce once and stack; the pile follows an amount.',
    ship: 'yes',
    fadeTop: 0.22,
    states: ['empty', 'stacked'],
    initial: 'stacked',
    prev: { stacked: 'empty', empty: 'stacked' },
    mark: 'zec',
    marks: ['zec'],
    value: { initial: 7, min: 0, max: 14, step: 1, label: 'Coins in the pile' },
    live: true,
  },
  vault: {
    title: 'Vault',
    kind: 'scene',
    use: 'Kepil deal page, driven by the deal status: the coin hops into the vault through its slot, is held, then hops out to the seller or back to the buyer.',
    ship: 'yes',
    states: ['buyer', 'held', 'released', 'refunded'],
    initial: 'held',
    prev: { buyer: 'buyer', held: 'buyer', released: 'held', refunded: 'held' },
    mark: 'zec',
    marks: ['zec'],
    ink: true,
  },
  shield: {
    title: 'Shield',
    kind: 'scene',
    use: '/start explainer: the coin travels a visible line into frosted glass, and its path disappears.',
    ship: 'optional',
    states: ['public', 'shielded'],
    initial: 'shielded',
    prev: { shielded: 'public', public: 'shielded' },
    mark: 'zec',
    marks: ['zec', 'gate'],
    ink: true,
  },
};

/** The state a scene's intro starts from (its still is what shows while the stage loads). */
export function introFrom(scene, state) {
  const m = SCENE_META[scene];
  if (!m) return state;
  const s = state && m.states.includes(state) ? state : m.initial;
  return m.prev?.[s] ?? s;
}
