import { solve, solveElectronics } from './engine.mjs?v=motores';

const samplesPerCycle = 160;
const warmupCycles = 24;
export const capturedCycles = 5;
export const settlingCycles = warmupCycles;
const rms = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

function directions(values) {
  return {
    forward: values.some(value => value > 1e-6),
    reverse: values.some(value => value < -1e-6),
  };
}

export function captureAC(voltageRms, frequency, blocks, closed) {
  const hasStorage = blocks.flat().some(part => part.kind === 'capacitor' || part.kind === 'motor');
  const electronic = blocks.flat().some(part => part.kind);
  const dt = 1 / (frequency * samplesPerCycle);
  const warmup = hasStorage ? warmupCycles * samplesPerCycle : 0;
  let state = new Map();
  const samples = [];
  for (let index = 0; index <= warmup + capturedCycles * samplesPerCycle; index++) {
    const angle = 2 * Math.PI * (index % samplesPerCycle) / samplesPerCycle;
    const voltage = Math.SQRT2 * voltageRms * Math.sin(angle);
    const reading = electronic ? solveElectronics(voltage, blocks, closed, state, dt, true) : solve(voltage, blocks, closed);
    if (hasStorage) state = reading.nextState;
    if (index >= warmup) samples.push(reading);
  }
  const cycle = samples.slice(-(samplesPerCycle + 1), -1);
  const first = cycle[0];
  const currents = cycle.map(sample => sample.totalCurrent);
  const groups = first.groups.map((group, block) => group.map((part, branch) => {
    const readings = cycle.map(sample => sample.groups[block][branch]);
    const branchCurrents = readings.map(reading => reading.current);
    return {
      ...part,
      drop: rms(readings.map(reading => reading.drop)),
      current: rms(branchCurrents),
      power: mean(readings.map(reading => reading.power)),
      ...directions(branchCurrents),
    };
  }));
  return {
    samples,
    samplesPerCycle,
    summary: {
      ...first,
      groups,
      totalCurrent: rms(currents),
      totalPower: mean(cycle.map(sample => sample.totalPower)),
      nodeVoltages: first.nodeVoltages.map((_, index) => rms(cycle.map(sample => sample.nodeVoltages[index]))),
      ...directions(currents),
    },
  };
}

export function captureDC(voltage, blocks, closed, storedVoltages, seconds) {
  const electronic = blocks.flat().some(part => part.kind);
  const count = 400;
  let charge = storedVoltages;
  return Array.from({ length: count + 1 }, (_, index) => {
    if (!electronic) return solve(voltage, blocks, closed);
    const reading = solveElectronics(voltage, blocks, closed, charge, index === 0 ? 0 : seconds / count);
    charge = reading.nextState;
    return reading;
  });
}

export function readProbes(samples, positive, negative) {
  const read = (sample, node) => node === 'reference' ? 0 : sample.nodeVoltages[node];
  return samples.map(sample => read(sample, positive) - read(sample, negative));
}

export function waveformStats(values) {
  return { rms: rms(values.slice(0, -1)), peakToPeak: Math.max(...values) - Math.min(...values) };
}
