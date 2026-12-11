export const presets = {
  mixed: { voltage: 20, blocks: [[{id: 1, ohms: 5}], [{id: 3, ohms: 10}, {id: 4, ohms: 15}, {id: 5, ohms: 20}], [{id: 2, ohms: 10}]] },
  series: { voltage: 12, blocks: [[{id: 1, ohms: 2}], [{id: 2, ohms: 4}], [{id: 3, ohms: 6}]] },
  parallel: { voltage: 12, blocks: [[{id: 1, ohms: 6}, {id: 2, ohms: 12}, {id: 3, ohms: 24}]] },
  divider: { voltage: 9, blocks: [[{id: 1, ohms: 1000}], [{id: 2, ohms: 2000}]] },
  rc: { voltage: 9, blocks: [[{id: 1, ohms: 100}], [{id: 2, kind: 'capacitor', microfarads: 10000}]] },
  custom: { voltage: 12, blocks: [[{id: 1, ohms: 10}]] },
};

export function solve(voltage, blocks, closed) {
  const equivalents = blocks.map(block =>
    block.length === 1 ? block[0].ohms : 1 / block.reduce((sum, resistor) => sum + 1 / resistor.ohms, 0)
  );
  const loadResistance = equivalents.reduce((sum, ohms) => sum + ohms, 0);
  const totalCurrent = closed ? voltage / loadResistance : 0;
  const nodeVoltages = [voltage];
  let downstreamResistance = 0;
  for (let index = blocks.length; index > 0; index--) {
    nodeVoltages[index] = closed ? totalCurrent * downstreamResistance : voltage;
    downstreamResistance += equivalents[index - 1];
  }
  const groups = blocks.map((block, index) => {
    const drop = totalCurrent * equivalents[index];
    return block.map(resistor => {
      const current = drop / resistor.ohms;
      return { ...resistor, drop, current, power: drop * current };
    });
  });
  return { equivalents, loadResistance, totalCurrent, totalPower: voltage * totalCurrent, groups, nodeVoltages };
}

// Each series block has one voltage across all its parallel components.
const leakage = 1e-9;
const capacitorResistance = 0.1;
const wireResistance = 1e-7;

export const hasDirectWirePath = blocks =>
  blocks.length > 0 && blocks.every(block => block.some(part => part.kind === 'wire'));

function componentModel(part, stored, dt, modelInductance) {
  switch (part.kind) {
    case 'wire':
      return { conductance: 1 / wireResistance, offset: 0 };
    case 'capacitor': {
      const farads = part.microfarads * 1e-6;
      const conductance = 1 / (capacitorResistance + dt / farads);
      return { conductance, offset: -conductance * stored };
    }
    case 'diode':
    case 'led': {
      const knee = part.reversed ? -part.forward : part.forward;
      const slope = part.reversed ? -1 : 1;
      return { conductance: leakage + (part.reversed ? 1 : 0),
        offset: part.reversed ? -knee : 0, knee, slope };
    }
    case 'switch':
      return { conductance: part.on ? 20 : leakage, offset: 0 };
    case 'motor': {
      // The running load is represented by an additional series resistance.
      const resistance = part.ohms * (part.stalled ? 1 : 4);
      const reactanceStep = modelInductance && dt > 0 ? part.millihenries * 1e-3 / dt : 0;
      const conductance = 1 / (resistance + reactanceStep);
      return { conductance, offset: conductance * reactanceStep * stored };
    }
    default:
      return { conductance: 1 / part.ohms, offset: 0 };
  }
}

function blockModel(models) {
  const changes = models.filter(model => model.knee !== undefined).sort((a,b) => a.knee - b.knee);
  const baseG = models.reduce((sum, model) => sum + model.conductance, 0);
  const baseOffset = models.reduce((sum, model) => sum + model.offset, 0);
  return current => {
    let conductance = baseG;
    let offset = baseOffset;
    for (const { knee, slope } of changes) {
      if (current <= conductance * knee + offset) return (current - offset) / conductance;
      conductance += slope;
      offset -= slope * knee;
    }
    return (current - offset) / conductance;
  };
}

export function solveElectronics(voltage, blocks, closed, storedState, dt = 0, modelInductance = false) {
  const models = blocks.map(block => block.map(part => componentModel(part, storedState.get(part.id) ?? 0, dt, modelInductance)));
  const dropsAt = models.map(blockModel);
  let totalCurrent = 0;
  if (closed) {
    const circuitDrop = current => dropsAt.reduce((sum, drop) => sum + drop(current), 0);
    let low = -1;
    let high = 1;
    while (circuitDrop(low) > voltage) low *= 2;
    while (circuitDrop(high) < voltage) high *= 2;
    for (let iteration = 0; iteration < 60; iteration++) {
      const middle = (low + high) / 2;
      if (circuitDrop(middle) < voltage) low = middle;
      else high = middle;
    }
    totalCurrent = (low + high) / 2;
  }
  const drops = dropsAt.map(drop => drop(totalCurrent));
  const nextState = new Map();
  const groups = blocks.map((block, index) => block.map((part, branch) => {
    const drop = drops[index];
    const model = models[index][branch];
    const current = model.conductance * drop + model.offset +
      (model.knee === undefined ? 0 : model.slope * Math.max(0, drop - model.knee));
    if (part.kind === 'capacitor') nextState.set(part.id, (storedState.get(part.id) ?? 0) + dt * current / (part.microfarads * 1e-6));
    if (part.kind === 'motor' && modelInductance) nextState.set(part.id, current);
    return { ...part, drop, current, power: drop * current };
  }));
  const nodeVoltages = [voltage];
  for (const drop of drops) nodeVoltages.push(nodeVoltages.at(-1) - drop);
  if (closed) nodeVoltages[blocks.length] = 0;
  return { totalCurrent, totalPower: voltage * totalCurrent, groups, nodeVoltages, nextState };
}
