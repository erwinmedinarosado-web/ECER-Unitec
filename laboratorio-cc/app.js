import { presets, solve, solveElectronics, hasDirectWirePath } from './engine.mjs?v=cable';
import { captureAC, captureDC, readProbes, waveformStats, settlingCycles } from './scope.mjs?v=cable';

const get = id => document.getElementById(id);
const palette = ['#5eead4', '#93c5fd', '#fda4af', '#fcd56c', '#c4b5fd', '#7dd3fc', '#bef264'];
const mainColor = '#5eead4';
const diagram = get('diagram');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const subscript = '₀₁₂₃₄₅₆₇₈₉';
const componentTypes = {
  resistor: { name: 'Resistor', prefix: 'R', field: 'ohms', unit: 'Ω', value: 10, min: .01, max: 1e7 },
  wire: { name: 'Cable' },
  capacitor: { name: 'Capacitor', prefix: 'C', field: 'microfarads', unit: 'µF', value: 10000, min: .01, max: 1e8 },
  diode: { name: 'Diodo', prefix: 'D', field: 'forward', unit: 'V', value: .7, min: .01, max: 20 },
  led: { name: 'LED', prefix: 'LED', field: 'forward', unit: 'V', value: 2, min: .01, max: 20 },
  switch: { name: 'Interruptor', prefix: 'S' },
  lamp: { name: 'Lámpara resistiva', prefix: 'L', field: 'ohms', unit: 'Ω', value: 100, min: .01, max: 1e7 },
  motor: { name: 'Motor', prefix: 'M', field: 'ohms', unit: 'Ω', value: 5, min: .1, max: 1e5 },
};
const typeFor = part => componentTypes[part.kind ?? 'resistor'];
const isResistor = part => typeFor(part) === componentTypes.resistor;
const componentName = part => part.kind === 'wire' ? `Cable ${part.id}`
  : typeFor(part).prefix + String(part.id).replace(/\d/g, digit => subscript[Number(digit)]);
const hasPolarity = kind => kind === 'diode' || kind === 'led';
const orientations = {
  right: 'Hacia la derecha (A → K)',
  left: 'Hacia la izquierda (K ← A)',
};
const orientationOptions = value => Object.entries(orientations).map(([key, label]) =>
  `<option value="${key}" ${value === key ? 'selected' : ''}>${label}</option>`
).join('');
const colorFor = id => palette[(id - 1) % palette.length];
const format = number => {
  if (Math.abs(number) < 1e-6) return '0';
  if (Math.abs(number) < 0.01 || Math.abs(number) >= 1e6) return number.toExponential(2);
  return new Intl.NumberFormat('es-PR', { maximumFractionDigits: 2 }).format(number);
};

let preset = 'mixed';
let voltage, blocks, closed, nextId, selected, result;
let changes = false;
let storedVoltages = new Map();
let elapsed = 0;
let sourceMode = 'dc';
let frequency = 60;
let acCapture;
const isAC = () => sourceMode === 'ac';
const hasElectronics = () => blocks.some(block => block.some(part => part.kind));
const hasCapacitor = () => blocks.some(block => block.some(part => part.kind === 'capacitor'));
const hasMotor = () => blocks.some(block => block.some(part => part.kind === 'motor'));
let paused = motionPreference.matches;
let showLabels = true;
let tracks = [];
let travelTime = 0;
let phase = 0;
let cableKey='';
let frame = 0;
let lastTime = 0;

function loadPreset(name) {
  cableKey='';
  preset = name;
  const values = structuredClone(presets[name]);
  voltage = values.voltage;
  blocks = values.blocks;
  nextId = Math.max(...blocks.flat().map(resistor => resistor.id)) + 1;
  closed = true;
  selected = null;
  changes = false;
  storedVoltages = new Map();
  elapsed = 0;
  phase = 0;
  get('preset').value = name;
  get('voltage').value = voltage;
  get('voltage').removeAttribute('aria-invalid');
  renderEditor();
  refresh();
}

function componentRow(part) {
  const type = typeFor(part);
  const name = componentName(part);
  const valueLabel = part.kind === 'motor' ? 'Resistencia del devanado (Ω)'
    : type.field === 'forward' ? 'Umbral de conducción (V)' : type.unit;
  const value = type.field
    ? `<div class="unit-input"><input id="res-${part.id}" data-value="${part.id}" aria-label="${name} · ${valueLabel}" type="number" min="${type.min}" max="${type.max}" step="any" value="${part[type.field]}" inputmode="decimal"><span>${type.unit}</span></div>`
    : '';
  const control = part.kind === 'switch'
    ? `<button id="res-${part.id}" data-toggle="${part.id}" aria-label="${part.on ? 'Abrir' : 'Cerrar'} ${name}">${part.on ? 'Abrir' : 'Cerrar'} ${name}</button>`
    : '';
  const polarity = hasPolarity(part.kind) ? `<label class="polarity-picker">Dirección de ${name}
    <select data-orientation="${part.id}">${orientationOptions(part.reversed ? 'left' : 'right')}</select>
  </label>` : '';
  const motorControls = part.kind === 'motor' ? `<div class="motor-controls">
    <div class="unit-input"><input data-value="${part.id}" data-field="millihenries" aria-label="${name} · Inductancia del devanado (mH)" type="number" min=".01" max="1000" step="any" value="${part.millihenries}" inputmode="decimal"><span>mH</span></div>
    <button type="button" data-toggle="${part.id}" aria-pressed="${Boolean(part.stalled)}" aria-label="Rotor bloqueado · ${name}">${part.stalled ? 'Rotor bloqueado' : 'Rotor libre'}</button>
  </div>` : '';
  return `<div class="resistor-row${part.kind === 'motor' ? ' motor-row' : ''}${polarity ? ' polarity-row' : ''}" data-reading="${part.id}">
    ${part.kind === 'wire'
    ? `<span id="res-${part.id}" class="wire-name" tabindex="-1" style="color:${colorFor(part.id)}">${name}</span>`
    : `<label for="res-${part.id}" style="color:${colorFor(part.id)}" title="${type.name}">${name}</label>`}
    ${value}${control}
    <button class="remove" data-remove="${part.id}" aria-label="Quitar ${name}" ${blocks.flat().length === 1 ? 'disabled' : ''}>×</button>
    ${motorControls}
    ${polarity}
  </div>`;
}

function renderEditor() {
  let groupNumber = 0;
  get('resistors').innerHTML = blocks.map((block, index) => {
    const rows = block.map(componentRow).join('');
    const title = block.length === 1 ? `Bloque ${index + 1}` : `Grupo en paralelo ${++groupNumber}`;
    return `<div class="group">
      <div class="group-title"><span>${title}</span><button data-branch="${index}" aria-label="Añadir rama en paralelo al bloque ${index + 1}" ${block.length >= 4 ? 'disabled' : ''}>+ Rama</button></div>
      ${rows}
    </div>`;
  }).join('');
  get('add-series').disabled = get('add-parallel').disabled = blocks.length >= 5;
  highlight();
}

function renderReadings() {
  const metrics = [
    ...(hasElectronics() ? [] : [['Resistencia equivalente', result.loadResistance, 'Ω']]),
    [isAC() ? 'Corriente eficaz' : 'Corriente total', result.totalCurrent, isAC() ? 'A RMS' : 'A'],
    [isAC() ? 'Potencia media' : 'Potencia total', result.totalPower, 'W'],
  ];
  get('metrics').innerHTML = metrics.map(([label, value, unit]) =>
    `<div class="metric"><span>${label}</span><strong>${format(value)} ${unit}</strong></div>`
  ).join('');
  get('measurements').innerHTML = result.groups.flat().sort((a, b) => a.id - b.id).map(resistor =>
    `<tr data-reading="${resistor.id}">
      <th scope="row" style="color:${colorFor(resistor.id)}">${componentName(resistor)}</th>
      <td>${format(resistor.drop)} V</td><td>${format(resistor.current)} A</td><td>${format(resistor.power)} W</td>
    </tr>`
  ).join('');
}

function renderSteps() {
  const steps = [];
  if (isAC()) {
    steps.push(['Fuente senoidal', `V(t) = √2 × ${format(voltage)} V × sen(2π × ${format(frequency)} Hz × t)`]);
    steps.push(['Tensión/voltaje y corriente eficaces', 'Las mediciones RMS se calculan sobre el último ciclo simulado. Usa el osciloscopio para ver la forma de onda con su signo.']);
    steps.push(['Potencia media', 'P es el promedio de V(t) × I(t). La corriente puede cambiar de sentido según el componente y el instante.']);
  } else if (hasElectronics()) {
    steps.push(['Leyes de Kirchhoff', 'Los elementos en paralelo comparten tensión/voltaje. La suma de sus corrientes da la corriente del bloque.']);
    if (hasCapacitor()) steps.push(['Capacitor', 'I = C × ΔV/Δt. Usa Avanzar para cargar o descargar el capacitor y medir su respuesta.']);
    const kinds = blocks.flat().map(part => part.kind);
    if (kinds.includes('diode') || kinds.includes('led')) steps.push(['Diodo y LED', 'El modelo usa el umbral configurado y 1 Ω en conducción. Al invertir el componente, cambia el sentido en que conduce.']);
    if (kinds.includes('lamp')) steps.push(['Lámpara', 'La lámpara se aproxima como una resistencia fija.']);
    steps.push(['Potencia de cada componente', 'P = V × I. Un capacitor puede absorber potencia al cargar y entregarla al descargar.']);
  }
  if (hasMotor()) {
    steps.push(['Modelo del motor', 'El rotor bloqueado usa la resistencia del devanado. El rotor libre añade una carga equivalente de 3 veces esa resistencia. En CA se incluye la inductancia del devanado.']);
  }
  if (blocks.some(block => block.some(part => part.kind === 'wire'))) {
    steps.push(['Trayecto de solo cable', 'La resistencia del cable se aproxima a cero. Una rama de cable en paralelo desvía la corriente y deja casi cero tensión/voltaje entre los extremos de ese bloque.']);
  }
  if (isAC() || hasElectronics()) {
    get('steps').innerHTML = steps.map(([title, expression]) => `<li><div><strong>${title}</strong><code>${expression}</code></div></li>`).join('');
    return;
  }
  const equivalentNames = [];
  blocks.forEach((block, index) => {
    if (block.length === 1) {
      equivalentNames.push(componentName(block[0]));
      return;
    }
    const equivalentName = 'Rₚ' + (index + 1);
    equivalentNames.push(equivalentName);
    steps.push(['Calcula la resistencia de las ramas en paralelo',
      `${equivalentName} = ( ${block.map(resistor => '1/' + format(resistor.ohms)).join(' + ')} )⁻¹ ≈ ${format(result.equivalents[index])} Ω`]);
  });
  steps.push(['Calcula la resistencia equivalente del circuito',
    `Rₑq = ${equivalentNames.join(' + ')} = ${result.equivalents.map(format).join(' + ')} Ω ≈ ${format(result.loadResistance)} Ω`]);
  if (closed) {
    steps.push(['Aplica la ley de Ohm',
      `I = V / Rₑq ≈ ${format(voltage)} V / ${format(result.loadResistance)} Ω ≈ ${format(result.totalCurrent)} A`]);
    result.groups.forEach(group => {
      if (group.length === 1) {
        const resistor = group[0];
        steps.push([`Caída de tensión/voltaje en ${componentName(resistor)}`,
          `V = I × R ≈ ${format(resistor.current)} A × ${format(resistor.ohms)} Ω ≈ ${format(resistor.drop)} V`]);
        return;
      }
      steps.push(['Calcula la tensión/voltaje común y la corriente de cada rama', [
        `Vₚ = I × Rₚ ≈ ${format(group[0].drop)} V`,
        ...group.map(resistor => `I(${componentName(resistor)}) = Vₚ / ${format(resistor.ohms)} Ω ≈ ${format(resistor.current)} A`),
      ].join(' · ')]);
    });
  } else {
    steps.push(['Comprueba el circuito abierto', 'La abertura interrumpe el recorrido de la corriente. La corriente y la caída de tensión/voltaje en cada resistor son cero.']);
  }
  steps.push(['Calcula la potencia total', `P = V × I ≈ ${format(voltage)} V × ${format(result.totalCurrent)} A ≈ ${format(result.totalPower)} W`]);
  get('steps').innerHTML = steps.map(([title, expression]) => `<li><div><strong>${title}</strong><code>${expression}</code></div></li>`).join('');
}

function wire(path, className = '') {
  return `<path class="wire ${className}" d="${path}"/>`;
}

function drawComponent(part, x, y) {
  const type = typeFor(part);
  const name = componentName(part);
  const voltageDrop = isResistor(part) ? `${format(part.drop)} V${isAC() ? ' RMS' : ''}` : '';
  const detail = part.kind === 'wire' ? '' : part.kind === 'motor' ? (part.stalled ? 'Bloqueado' : 'Libre')
    : type.field ? `${format(part[type.field])} ${type.unit}` : part.on ? 'Cerrado' : 'Abierto';
  const zigzag = [-24, -18, -12, -6, 0, 6, 12, 18, 24]
    .map((offset, index) => `L ${offset} ${index % 2 === 0 ? -7 : 7}`).join(' ');
  const diode = 'M-30 0H-10 M-10 -9L9 0 -10 9Z M9 -10V10 M9 0H30';
  const paths = {
    wire: 'M-30 0H30',
    capacitor: 'M-30 0H-5 M-5 -12V12 M5 -12V12 M5 0H30',
    diode,
    led: diode + ' M0 -11l8 -8 m-4 0h4v4 M8 -11l8 -8 m-4 0h4v4',
    switch: `M-30 0H-15 L15 ${part.on ? 0 : -10} M15 0H30`,
    lamp: 'M-30 0H-12 M12 0H30 M-8 -8L8 8 M8 -8L-8 8 M-12 0a12 12 0 1 0 24 0a12 12 0 1 0 -24 0',
    motor: 'M-30 0H-12 M12 0H30 M-12 0a12 12 0 1 0 24 0a12 12 0 1 0 -24 0',
  };
  return `<g class="component" role="button" tabindex="0" data-component="${part.id}"
    aria-label="Inspeccionar ${part.kind === 'wire' ? name : type.name + ' ' + name + ', ' + detail}${voltageDrop ? ', caída de tensión/voltaje: ' + voltageDrop : ''}${hasPolarity(part.kind) ? ', ' + orientations[part.reversed ? 'left' : 'right'] : ''}" style="color:${colorFor(part.id)}">
    <title>${name} · ${format(part.drop)} V · ${format(part.current)} A · ${format(part.power)} W</title>
    <rect x="${x - 56}" y="${y - 36}" width="112" height="${voltageDrop ? 60 : 54}" rx="6"/>
    <g transform="translate(${x} ${y}) scale(${part.reversed ? -1 : 1} 1)">
      ${part.kind === 'led' && Math.abs(part.current) >= 1e-4 ? '<circle r="10" fill="currentColor" opacity=".35"/>' : ''}
      ${wire(paths[part.kind] ?? `M-30 0 ${zigzag} L30 0`, 'load-wire')}
      ${part.kind === 'motor' ? '<text x="0" y="4" text-anchor="middle" font-size="12">M</text>' : ''}
    </g>
    ${hasPolarity(part.kind) ? `<text x="${x - 19}" y="${y + 13}" font-size="11" text-anchor="middle">${part.reversed ? 'K' : 'A'}</text>
    <text x="${x + 19}" y="${y + 13}" font-size="11" text-anchor="middle">${part.reversed ? 'A' : 'K'}</text>` : ''}
    <text x="${x}" y="${y - (part.kind === 'led' ? 23 : 16)}" text-anchor="middle" font-size="15">${name}${detail ? ' · ' + detail : ''}</text>
    ${voltageDrop ? `<text class="resistor-drop" x="${x}" y="${y + 20}" text-anchor="middle">ΔV = ${voltageDrop}</text>` : ''}
  </g>`;
}

function drawDiagram() {
  cancelAnimationFrame(frame);
  const width = Math.max(700, blocks.length * 150 + 120);
  const center = width / 2;
  const middle = 159;
  const maxBranches = Math.max(...blocks.map(block => block.length));
  const bottom = maxBranches === 4 ? 355 : maxBranches === 3 ? 320 : 304;
  const left = 44;
  const right = width - left;
  const span = (width - 2 * left - 56) / blocks.length;
  const components = [];
  const wiring = [], cables=[];
  function cable(key,label,path,color=mainColor){
    cables.push({key,label,path,color});
    return '<g class="cc-wire" data-cable="'+key+'" style="color:'+color+'">'+wire(path,'load-wire')+'</g>';
  }
  const dots = [];
  const segments = [];
  const mainTrack = (path, volts, cableId) => ({
    cableId,
    path, color: mainColor, current: result.totalCurrent, volts, power: result.totalPower,
    forward: result.forward, reverse: result.reverse,
  });
  const first = left + 28;
  const last = right - 28;
  const feed = `M ${center - 22} ${bottom} H ${left} V ${middle} H ${first}`;
  wiring.push(cable('feed',isAC() ? 'Fuente (A) → primer bloque' : 'Fuente (+) → primer bloque',feed));
  segments.push([mainTrack(feed, result.nodeVoltages[0],'feed')]);
  result.groups.forEach((group, index) => {
    const start = first + index * span;
    const end = index === blocks.length - 1 ? last : start + span;
    const x = (start + end) / 2;
    const parallel = group.length > 1;
    const a = parallel ? start + 15 : start;
    const b = parallel ? end - 15 : end;
    const volts = result.nodeVoltages[index];
    const downstreamVolts = result.nodeVoltages[index + 1];
    if (parallel) {
      const entrance = `M ${start} ${middle} H ${a}`;
      wiring.push(cable('split-'+group[0].id,'Entrada del bloque '+(index+1),entrance));
      segments.push([mainTrack(entrance, volts,'split-'+group[0].id)]);
    }
    const branches = group.map((resistor, row) => {
      const lane = row - (group.length - 1) / 2;
      const y = middle + lane * 82;
      const color = colorFor(resistor.id);
      const firstLeg = `M ${a} ${middle} V ${y} H ${x - 30}`;
      const lastLeg = `M ${x + 30} ${y} H ${b} V ${middle}`;
      wiring.push(`<g style="color:${color}">${cable('in-'+resistor.id,'Entrada de '+componentName(resistor),firstLeg,color)}${cable('out-'+resistor.id,'Salida de '+componentName(resistor),lastLeg,color)}</g>`);
      components.push(drawComponent(resistor, x, y));
      const path = `M ${a} ${middle} V ${y} H ${b} V ${middle}`;
      return {
        resistorId:resistor.id, path, color: parallel ? color : mainColor, current: resistor.current, power: resistor.power,
        volts, downstreamVolts, resistorX: x, junctionY: middle, badgeSpread: lane * 23,
        dropLabelY: isResistor(resistor) ? y : undefined,
        forward: resistor.forward, reverse: resistor.reverse,
      };
    });
    segments.push(branches);
    if (parallel) {
      const exit = `M ${b} ${middle} H ${end}`;
      wiring.push(cable('merge-'+group[0].id,'Salida del bloque '+(index+1),exit));
      segments.push([mainTrack(exit, downstreamVolts,'merge-'+group[0].id)]);
      dots.push(a, b);
    }
  });
  const returning = `M ${last} ${middle} H ${right} V ${bottom} H ${center + 22}`;
  if (closed) {
    wiring.push(cable('return',isAC() ? 'Retorno → fuente (B)' : 'Retorno → fuente (−)',returning));
    segments.push([mainTrack(returning, result.nodeVoltages.at(-1),'return')]);
  } else {
    const gap = (right + center + 22) / 2;
    wiring.push(cable('return',isAC() ? 'Retorno abierto → fuente (B)' : 'Retorno abierto → fuente (−)',`M ${last} ${middle} H ${right} V ${bottom} H ${gap + 12} l -20 -13 M ${gap - 12} ${bottom} H ${center + 22}`));
  }
  if(!cables.some(c=>c.key===cableKey))cableKey='';
  const picker=get('cc-route');
  picker.innerHTML='<option value="">Todos los cables</option>'+cables.map((c,i)=>'<option value="'+c.key+'">C'+(i+1)+' · '+c.label+'</option>').join('');
  picker.value=cableKey;
  function traceCable(){
    cableKey=picker.value;
    const focus=cables.find(c=>c.key===cableKey);
    diagram.querySelectorAll('.cc-wire').forEach(g=>g.style.opacity=focus&&g.dataset.cable!==cableKey?'.19':'1');
    get('cc-trace').innerHTML=focus?'<path d="'+focus.path+'" fill="none" stroke="#fff" stroke-width="7"/><path d="'+focus.path+'" fill="none" stroke="'+focus.color+'" stroke-width="4"/>':'';
  }
  picker.onchange=()=>{traceCable();paintFlow()};
  diagram.setAttribute('viewBox', `0 0 ${width} ${bottom + 44}`);
  diagram.style.setProperty('--diagram-min', blocks.length >= 4 ? '620px' : '440px');
  diagram.innerHTML = `
    <defs><filter id="current-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter></defs>
    ${wiring.join('')}
    <g style="color:${mainColor}">
      <circle cx="${center}" cy="${bottom}" r="22" fill="#112737" stroke="currentColor" stroke-width="2"/>
      ${isAC() ? `<text class="source-sign" x="${center}" y="${bottom + 6}" font-size="22" text-anchor="middle">∿</text>` : `<text class="source-sign" x="${center - 9}" y="${bottom + 6}" font-size="18" text-anchor="middle">+</text>
      <text class="source-sign" x="${center + 9}" y="${bottom + 6}" font-size="18" text-anchor="middle">−</text>`}
      <text class="source-label" x="${center}" y="${bottom - 32}" font-size="17" text-anchor="middle">${format(voltage)} V ${isAC() ? `RMS · ${format(frequency)} Hz` : 'CC'}</text>
    </g>
    <g id="cc-trace" pointer-events="none"></g>
    ${components.join('')}
    ${dots.map(x => `<circle class="junction" cx="${x}" cy="${middle}" r="4"/>`).join('')}
    <g id="flow-paths" visibility="hidden" aria-hidden="true"></g>
    <g id="flow-dots" pointer-events="none" aria-hidden="true"></g>`;
  traceCable();
  const flows = segments.some(segment => segment.some(track => Math.abs(track.current) >= 1e-6));
  if (result.totalCurrent < 0) segments.reverse();
  prepareMotion(closed && flows ? segments : []);
  highlight();
}

function prepareMotion(segments) {
  tracks = [];
  travelTime = 0;
  const pathGroup = get('flow-paths');
  const dotGroup = get('flow-dots');
  let count = 0;
  for (const segment of segments) {
    const start = travelTime;
    const movement = segment.map(track => {
      const id = count++;
      const readingAt = volts => `${format(track.current)} A · ${format(volts)} V · ${format(track.power)} W`;
      const label = readingAt(track.volts);
      const downstreamLabel = track.resistorX === undefined
        ? label
        : readingAt(track.downstreamVolts);
      const badgeWidth = Math.max(label.length, downstreamLabel.length) * 8.5 + 14;
      pathGroup.insertAdjacentHTML('beforeend', `<path id="path-${id}" d="${track.path}"/>`);
      dotGroup.insertAdjacentHTML('beforeend', `<g id="dot-${id}" style="display:none;color:${track.color}">
        <circle r="8" fill="currentColor" filter="url(#current-glow)"/>
        <circle r="4" fill="currentColor" stroke="#f0fffe" stroke-width="1.2"/>
        ${showLabels ? `<g id="label-${id}" class="current-badge">
          <rect x="${-badgeWidth / 2}" y="-11" width="${badgeWidth}" height="22" rx="5"/>
          <text id="reading-${id}" class="current-label" y="5" text-anchor="middle">${label}</text>
        </g>` : ''}
      </g>`);
      const path = get('path-' + id);
      return {
        path, dot: get('dot-' + id), badge: get('label-' + id), reading: get('reading-' + id), badgeWidth,
        label, downstreamLabel, resistorX: track.resistorX, dropLabelY: track.dropLabelY, current: track.current,
        forward: track.forward, reverse: track.reverse,
        cableId:track.cableId,resistorId:track.resistorId,junctionY: track.junctionY, badgeSpread: track.badgeSpread, length: path.getTotalLength(), start,
      };
    });
    const duration = Math.max(...movement.map(item => item.length)) / 130;
    tracks.push(...movement.map(item => ({ ...item, duration })));
    travelTime += duration;
  }
  paintFlow();
  syncAnimation();
}

function paintFlow() {
  if (!travelTime) return;
  const sweep = phase % (isAC() ? 2 * travelTime : travelTime);
  const reversing = isAC() && sweep >= travelTime;
  const time = reversing ? 2 * travelTime - sweep : sweep;
  for (const track of tracks) {
    const portion = (time - track.start) / track.duration;
    const conducts = !isAC() || (reversing ? track.reverse : track.forward);
    const active = portion >= 0 && portion < 1 && conducts && Math.abs(track.current) >= 1e-6;
    track.dot.style.display = active ? '' : 'none';
    if (active) {
      const point = track.path.getPointAtLength((track.current < 0 ? 1 - portion : portion) * track.length);
      const leg=track.resistorId===undefined?track.cableId:(point.x<track.resistorX?'in-':'out-')+track.resistorId;
      track.dot.style.opacity=!cableKey||cableKey===leg?'1':'.18';
      if(track.badge)track.badge.style.visibility=!cableKey||cableKey===leg?'visible':'hidden';
      track.dot.setAttribute('transform', `translate(${point.x},${point.y})`);
      if (track.badge) {
        const pastResistor = track.resistorX !== undefined && point.x >= track.resistorX;
        const label = pastResistor ? track.downstreamLabel : track.label;
        if (track.reading.textContent !== label) track.reading.textContent = label;
        const spacing = track.badgeSpread
          ? track.badgeSpread * Math.max(0, 1 - Math.abs(point.y - track.junctionY) / 52)
          : 0;
        const minX = track.badgeWidth / 2 + 4;
        const x = Math.max(minX, Math.min(diagram.viewBox.baseVal.width - minX, point.x));
        const nearDropLabel = track.dropLabelY !== undefined && Math.abs(point.y - track.dropLabelY) < 1 &&
          Math.abs(x - track.resistorX) < track.badgeWidth / 2 + 45;
        const offset = nearDropLabel ? Math.max(38, 24 + spacing) : 24 + spacing;
        track.badge.setAttribute('transform', `translate(${x - point.x},${offset})`);
      }
    }
  }
}

function tick(time) {
  if (lastTime) phase += Math.min(0.05, (time - lastTime) / 1000);
  lastTime = time;
  paintFlow();
  frame = requestAnimationFrame(tick);
}

function syncAnimation() {
  cancelAnimationFrame(frame);
  lastTime = 0;
  if (!paused && travelTime) frame = requestAnimationFrame(tick);
  get('animate').textContent = paused ? 'Reproducir animación' : 'Pausar animación';
  get('animate').setAttribute('aria-pressed', String(!paused));
  get('animate').disabled = !travelTime;
}

function highlight() {
  document.querySelectorAll('[data-reading], [data-component]').forEach(element => {
    const id = Number(element.dataset.reading ?? element.dataset.component);
    element.classList.toggle('selected', id === selected);
    if (element.dataset.component) element.setAttribute('aria-pressed', String(id === selected));
  });
}

function refresh() {
  const shorted = hasDirectWirePath(blocks);
  if (shorted) closed = false;
  acCapture = isAC() ? captureAC(voltage, frequency, blocks, closed) : null;
  result = acCapture?.summary ?? (hasElectronics() ? solveElectronics(voltage, blocks, closed, storedVoltages) : solve(voltage, blocks, closed));
  get('frequency-row').hidden = !isAC();
  get('source-voltage-label').textContent = isAC() ? 'Tensión/voltaje eficaz (RMS)' : 'Tensión/voltaje de CC';
  const legend = isAC()
    ? 'CA: A y V eficaces (RMS), W medios. La animación ilustra el sentido de la corriente. Consulta el osciloscopio para ver la señal.'
    : 'Tensión/voltaje respecto al terminal negativo (0 V). Los W indican la potencia de cada componente en su tramo y la potencia total en los tramos comunes.';
  get('diagram-legend').textContent = blocks.some(block => block.some(isResistor))
    ? 'ΔV indica la caída de tensión/voltaje entre los dos bornes del resistor. ' + legend
    : legend;
  get('capacitor-controls').hidden = !hasCapacitor() || isAC();
  get('elapsed').textContent = `Tiempo simulado: ${format(elapsed)} s`;
  const loadCount = blocks.flat().length;
  get('diagram-description').textContent = `${loadCount} ${loadCount === 1 ? 'componente' : 'componentes'} · ${closed ? 'Circuito cerrado' : 'Circuito abierto'}`;
  const status = get('status');
  status.textContent = shorted ? 'Cortocircuito' : !closed ? 'Sin corriente' : voltage > 0 ? 'Energizado' : 'Fuente a 0 V';
  status.classList.toggle('on', closed && voltage > 0);
  status.classList.toggle('shorted', shorted);
  get('short-message').hidden = !shorted;
  get('power').disabled = shorted;
  get('power').textContent = closed ? 'Abrir circuito' : 'Cerrar circuito';
  get('reset').disabled = !changes;
  get('labels').setAttribute('aria-pressed', String(showLabels));
  renderReadings();
  renderSteps();
  drawDiagram();
  if (get('scope-panel').open) renderScope();
}

const scopePanel = get('scope-panel');
const scopeWindows = { ac: [1, 2, 5], dc: [20, 100, 500, 2000] };
const selectedWindow = { ac: 2, dc: 100 };

function populateProbes() {
  const options = [
    ['0', isAC() ? 'Fuente A · entrada' : 'Fuente (+) · entrada'],
    ...blocks.map((block, index) => {
      const output = block.map(componentName).join(', ');
      const input = blocks[index + 1]?.map(componentName).join(', ');
      return [String(index + 1), input ? `Salida ${output} / entrada ${input}` : `Salida ${output} · retorno`];
    }),
    ['reference', isAC() ? 'Fuente B · referencia (0 V)' : 'Fuente (−) · referencia (0 V)'],
  ];
  for (const [id, fallback] of [['probe-positive', '0'], ['probe-negative', 'reference']]) {
    const select = get(id);
    const previous = select.value;
    select.innerHTML = options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
    select.value = options.some(([value]) => value === previous) ? previous : fallback;
  }
}

function renderScope() {
  populateProbes();
  const windowSize = selectedWindow[sourceMode];
  const unit = isAC() ? 'ciclos' : 'ms';
  get('scope-window').innerHTML = scopeWindows[sourceMode]
    .map(value => `<option value="${value}">${value} ${value === 1 && isAC() ? 'ciclo' : unit}</option>`).join('');
  get('scope-window').value = String(windowSize);
  const seconds = isAC() ? windowSize / frequency : windowSize / 1000;
  const samples = isAC()
    ? acCapture.samples.slice(-(windowSize * acCapture.samplesPerCycle + 1))
    : captureDC(voltage, blocks, closed, storedVoltages, seconds);
  const values = readProbes(samples, get('probe-positive').value, get('probe-negative').value);
  const compare = get('scope-reference').checked;
  const reference = compare ? readProbes(samples, '0', 'reference') : [];
  const max = Math.max(.001, ...values.map(Math.abs), ...reference.map(Math.abs));
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const scale = Math.ceil(max / magnitude) * magnitude;
  const left = 66, right = 657, top = 17, bottom = 248;
  const y = volts => (bottom + top) / 2 - volts / scale * (bottom - top) / 2;
  const grid = [];
  for (let i = 0; i <= 8; i++) {
    const x = left + (right - left) * i / 8;
    grid.push(`<path d="M${x},${top}V${bottom}" stroke="#26364d"/>`);
    if (i % 2 === 0) grid.push(`<text x="${x}" y="272" text-anchor="${i === 8 ? 'end' : 'middle'}">${format(seconds * 1000 * i / 8)}${i === 8 ? ' ms' : ''}</text>`);
  }
  for (let i = -2; i <= 2; i++) {
    const value = i * scale / 2;
    grid.push(`<path d="M${left},${y(value)}H${right}" stroke="${i === 0 ? '#7d8da5' : '#26364d'}"/><text x="58" y="${y(value) + 5}" text-anchor="end">${format(value)} V</text>`);
  }
  const points = readings => readings.map((value, index) =>
    `${(left + (right - left) * index / (readings.length - 1)).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
  const screen = get('scope-screen');
  screen.innerHTML = grid.join('') +
    (compare ? `<polyline points="${points(reference)}" fill="none" stroke="#fcd56c" stroke-width="2" stroke-dasharray="6 4"/>` : '') +
    `<polyline points="${points(values)}" fill="none" stroke="#5eead4" stroke-width="3"/>`;
  const statistics = waveformStats(values);
  get('scope-readouts').innerHTML =
    `<strong class="scope-measurement">Puntas: ${format(statistics.rms)} V RMS · ${format(statistics.peakToPeak)} Vpp</strong>` +
    (compare ? '<span class="scope-source">Fuente · línea discontinua</span>' : '');
  get('scope-note').textContent = isAC()
    ? `${format(frequency)} Hz · ${windowSize} ${windowSize === 1 ? 'ciclo' : 'ciclos'}${hasCapacitor() || hasMotor() ? ` · captura después de ${settlingCycles} ciclos simulados desde reposo eléctrico` : ''}`
    : `Vista previa de ${format(seconds * 1000)} ms desde el estado actual del circuito.`;
}

get('open-scope').addEventListener('click', () => {
  renderScope();
  scopePanel.showModal();
});
for (const id of ['probe-positive', 'probe-negative', 'scope-reference']) {
  get(id).addEventListener('change', renderScope);
}
get('scope-window').addEventListener('change', event => {
  selectedWindow[sourceMode] = Number(event.target.value);
  renderScope();
});

function setNumeric(event, update) {
  const input = event.target;
  const value = input.valueAsNumber;
  if (!Number.isFinite(value) || !input.validity.valid) {
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  input.removeAttribute('aria-invalid');
  update(value);
  changes = true;
  refresh();
}

function restoreNumeric(input, current) {
  input.value = current;
  input.removeAttribute('aria-invalid');
}

function findResistor(id) {
  return blocks.flat().find(resistor => resistor.id === Number(id));
}

function addComponent() {
  const kind = get('component-type').value;
  const type = componentTypes[kind];
  const part = { id: nextId++ };
  if (kind !== 'resistor') part.kind = kind;
  if (type.field) part[type.field] = type.value;
  if (kind === 'switch') part.on = true;
  if (kind === 'motor') part.millihenries = 30;
  if (hasPolarity(kind)) part.reversed = get('new-orientation').value === 'left';
  return part;
}

get('advance-charge').addEventListener('click', () => {
  for (let step = 0; step < 100; step++) {
    storedVoltages = solveElectronics(voltage, blocks, closed, storedVoltages, .001).nextState;
  }
  elapsed += .1;
  changes = true;
  refresh();
});
get('reset-charge').addEventListener('click', () => {
  storedVoltages.clear();
  elapsed = 0;
  refresh();
});

function topologyChanged() {
  changes = true;
  phase = 0;
  renderEditor();
  refresh();
}

get('preset').addEventListener('change', event => loadPreset(event.target.value));
get('reset').addEventListener('click', () => loadPreset(preset));
get('voltage').addEventListener('input', event => setNumeric(event, value => { voltage = value; }));
get('voltage').addEventListener('blur', event => restoreNumeric(event.target, voltage));
get('frequency').addEventListener('input', event => setNumeric(event, value => { frequency = value; }));
get('frequency').addEventListener('blur', event => restoreNumeric(event.target, frequency));
get('source-mode').addEventListener('change', event => {
  sourceMode = event.target.value;
  phase = 0;
  refresh();
});
get('new-orientation').innerHTML = orientationOptions('right');
get('component-type').addEventListener('change', event => {
  get('new-orientation-row').hidden = !hasPolarity(event.target.value);
});
get('resistors').addEventListener('change', event => {
  const part = findResistor(event.target.dataset.orientation);
  if (!part || !hasPolarity(part.kind)) return;
  part.reversed = event.target.value === 'left';
  changes = true;
  phase = 0;
  refresh();
});
get('resistors').addEventListener('input', event => {
  const resistor = findResistor(event.target.dataset.value);
  if (resistor) setNumeric(event, value => { resistor[event.target.dataset.field ?? typeFor(resistor).field] = value; });
});
get('resistors').addEventListener('focusout', event => {
  const resistor = findResistor(event.target.dataset.value);
  if (resistor) restoreNumeric(event.target, resistor[event.target.dataset.field ?? typeFor(resistor).field]);
});
get('resistors').addEventListener('click', event => {
  const { remove, branch, toggle } = event.target.dataset;
  if (toggle !== undefined) {
    const part = findResistor(toggle);
    if (part.kind === 'switch') part.on = !part.on;
    else if (part.kind === 'motor') part.stalled = !part.stalled;
    topologyChanged();
    get('resistors').querySelector(`[data-toggle="${toggle}"]`)?.focus();
  }
  if (remove !== undefined) {
    blocks = blocks.map(block => block.filter(resistor => resistor.id !== Number(remove))).filter(block => block.length);
    storedVoltages.delete(Number(remove));
    if (selected === Number(remove)) selected = null;
    topologyChanged();
    get('resistors').querySelector('input')?.focus();
  }
  if (branch !== undefined) {
    const resistor = addComponent();
    blocks[Number(branch)].push(resistor);
    topologyChanged();
    get('res-' + resistor.id).focus();
  }
});
get('add-series').addEventListener('click', () => {
  const resistor = addComponent();
  blocks.push([resistor]);
  topologyChanged();
  get('res-' + resistor.id).focus();
});
get('add-parallel').addEventListener('click', () => {
  const first = addComponent();
  blocks.push([first, addComponent()]);
  topologyChanged();
  get('res-' + first.id).focus();
});
get('power').addEventListener('click', () => {
  closed = !closed;
  changes = true;
  phase = 0;
  refresh();
});
get('animate').addEventListener('click', () => {
  paused = !paused;
  syncAnimation();
});
get('labels').addEventListener('click', () => {
  showLabels = !showLabels;
  get('labels').setAttribute('aria-pressed', String(showLabels));
  drawDiagram();
});
function selectComponent(event) {
  const component = event.target.closest('[data-component]');
  if (!component) return;
  if (event.type === 'keydown') {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
  }
  const id = Number(component.dataset.component);
  selected = selected === id ? null : id;
  highlight();
}
diagram.addEventListener('click', selectComponent);
diagram.addEventListener('keydown', selectComponent);
motionPreference.addEventListener('change', event => {
  if (!event.matches) return;
  paused = true;
  syncAnimation();
});
loadPreset('mixed');
