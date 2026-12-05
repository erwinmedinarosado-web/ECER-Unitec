export const presets = {
  mixed: { voltage: 20, blocks: [[{id: 1, ohms: 5}], [{id: 3, ohms: 10}, {id: 4, ohms: 15}, {id: 5, ohms: 20}], [{id: 2, ohms: 10}]] },
  series: { voltage: 12, blocks: [[{id: 1, ohms: 2}], [{id: 2, ohms: 4}], [{id: 3, ohms: 6}]] },
  parallel: { voltage: 12, blocks: [[{id: 1, ohms: 6}, {id: 2, ohms: 12}, {id: 3, ohms: 24}]] },
  divider: { voltage: 9, blocks: [[{id: 1, ohms: 1000}], [{id: 2, ohms: 2000}]] },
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
