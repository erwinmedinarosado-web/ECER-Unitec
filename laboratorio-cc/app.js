import { presets, solve } from './engine.mjs';

const get = id => document.getElementById(id);
const palette = ['#5eead4', '#93c5fd', '#fda4af', '#fcd56c', '#c4b5fd', '#7dd3fc', '#bef264'];
const mainColor = '#5eead4';
const diagram = get('diagram');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const subscript = '₀₁₂₃₄₅₆₇₈₉';
const resistorName = id => 'R' + String(id).replace(/\d/g, digit => subscript[Number(digit)]);
const colorFor = id => palette[(id - 1) % palette.length];
const format = number => {
  if (!number) return '0';
  if (number < 0.01 || number >= 1e6) return number.toExponential(2);
  return new Intl.NumberFormat('es-PR', { maximumFractionDigits: 2 }).format(number);
};

let preset = 'mixed';
let voltage, blocks, closed, nextId, selected, result;
let changes = false;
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
  phase = 0;
  get('preset').value = name;
  get('voltage').value = voltage;
  get('voltage').removeAttribute('aria-invalid');
  renderEditor();
  refresh();
}

function resistorRow(resistor) {
  return `<div class="resistor-row" data-reading="${resistor.id}">
    <label for="res-${resistor.id}" style="color:${colorFor(resistor.id)}">${resistorName(resistor.id)}</label>
    <div class="unit-input"><input id="res-${resistor.id}" data-ohms="${resistor.id}" type="number" min="0.01" max="10000000" step="any" value="${resistor.ohms}" inputmode="decimal"><span>Ω</span></div>
    <button class="remove" data-remove="${resistor.id}" aria-label="Quitar resistor R${resistor.id}" ${blocks.flat().length === 1 ? 'disabled' : ''}>×</button>
  </div>`;
}

function renderEditor() {
  let groupNumber = 0;
  get('resistors').innerHTML = blocks.map((block, index) => {
    const rows = block.map(resistorRow).join('');
    if (block.length === 1) return rows;
    return `<div class="group">
      <div class="group-title"><span>Grupo en paralelo ${++groupNumber}</span><button data-branch="${index}" ${block.length >= 4 ? 'disabled' : ''}>+ Rama</button></div>
      ${rows}
    </div>`;
  }).join('');
  get('add-series').disabled = get('add-parallel').disabled = blocks.length >= 5;
  highlight();
}

function renderReadings() {
  const metrics = [
    ['Resistencia equivalente', result.loadResistance, 'Ω'],
    ['Corriente total', result.totalCurrent, 'A'],
    ['Potencia total', result.totalPower, 'W'],
  ];
  get('metrics').innerHTML = metrics.map(([label, value, unit]) =>
    `<div class="metric"><span>${label}</span><strong>${format(value)} ${unit}</strong></div>`
  ).join('');
  get('measurements').innerHTML = result.groups.flat().sort((a, b) => a.id - b.id).map(resistor =>
    `<tr data-reading="${resistor.id}">
      <th scope="row" style="color:${colorFor(resistor.id)}">${resistorName(resistor.id)}</th>
      <td>${format(resistor.drop)} V</td><td>${format(resistor.current)} A</td><td>${format(resistor.power)} W</td>
    </tr>`
  ).join('');
}

function renderSteps() {
  const steps = [];
  const equivalentNames = [];
  blocks.forEach((block, index) => {
    if (block.length === 1) {
      equivalentNames.push(resistorName(block[0].id));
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
        steps.push([`Caída de tensión/voltaje en ${resistorName(resistor.id)}`,
          `V = I × R ≈ ${format(resistor.current)} A × ${format(resistor.ohms)} Ω ≈ ${format(resistor.drop)} V`]);
        return;
      }
      steps.push(['Calcula la tensión/voltaje común y la corriente de cada rama', [
        `Vₚ = I × Rₚ ≈ ${format(group[0].drop)} V`,
        ...group.map(resistor => `I(${resistorName(resistor.id)}) = Vₚ / ${format(resistor.ohms)} Ω ≈ ${format(resistor.current)} A`),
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

function drawResistor(resistor, x, y) {
  const zigzag = [-24, -18, -12, -6, 0, 6, 12, 18, 24]
    .map((offset, index) => `L ${x + offset} ${y + (index % 2 === 0 ? -7 : 7)}`).join(' ');
  return `<g class="component" role="button" tabindex="0" data-component="${resistor.id}"
    aria-label="Inspeccionar resistor R${resistor.id}, ${resistor.ohms} ohmios" style="color:${colorFor(resistor.id)}">
    <title>R${resistor.id} · ${format(resistor.drop)} V · ${format(resistor.current)} A · ${format(resistor.power)} W</title>
    <rect x="${x - 56}" y="${y - 33}" width="112" height="49" rx="6"/>
    ${wire(`M ${x - 30} ${y} ${zigzag} L ${x + 30} ${y}`, 'load-wire')}
    <text x="${x}" y="${y - 15}" text-anchor="middle" font-size="15">${resistorName(resistor.id)} · ${format(resistor.ohms)} Ω</text>
  </g>`;
}

function drawDiagram() {
  cancelAnimationFrame(frame);
  const width = Math.max(700, blocks.length * 150 + 120);
  const center = width / 2;
  const middle = 159;
  const bottom = blocks.some(block => block.length === 4) ? 330 : 304;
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
  });
  const first = left + 28;
  const last = right - 28;
  const feed = `M ${center - 22} ${bottom} H ${left} V ${middle} H ${first}`;
  wiring.push(cable('feed','Fuente (+) → primer bloque',feed));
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
      const y = middle + lane * 68;
      const color = colorFor(resistor.id);
      const firstLeg = `M ${a} ${middle} V ${y} H ${x - 30}`;
      const lastLeg = `M ${x + 30} ${y} H ${b} V ${middle}`;
      wiring.push(`<g style="color:${color}">${cable('in-'+resistor.id,'Entrada de '+resistorName(resistor.id),firstLeg,color)}${cable('out-'+resistor.id,'Salida de '+resistorName(resistor.id),lastLeg,color)}</g>`);
      components.push(drawResistor(resistor, x, y));
      const path = `M ${a} ${middle} V ${y} H ${b} V ${middle}`;
      return {
        resistorId:resistor.id, path, color: parallel ? color : mainColor, current: resistor.current, power: resistor.power,
        volts, downstreamVolts, resistorX: x, junctionY: middle, badgeSpread: lane * 23,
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
    wiring.push(cable('return','Retorno → fuente (−)',returning));
    segments.push([mainTrack(returning, result.nodeVoltages.at(-1),'return')]);
  } else {
    const gap = (right + center + 22) / 2;
    wiring.push(cable('return','Retorno abierto → fuente (−)',`M ${last} ${middle} H ${right} V ${bottom} H ${gap + 12} l -20 -13 M ${gap - 12} ${bottom} H ${center + 22}`));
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
      <text class="source-sign" x="${center - 9}" y="${bottom + 6}" font-size="18" text-anchor="middle">+</text>
      <text class="source-sign" x="${center + 9}" y="${bottom + 6}" font-size="18" text-anchor="middle">−</text>
      <text class="source-label" x="${center}" y="${bottom - 32}" font-size="17" text-anchor="middle">${format(voltage)} V CC</text>
    </g>
    <g id="cc-trace" pointer-events="none"></g>
    ${components.join('')}
    ${dots.map(x => `<circle class="junction" cx="${x}" cy="${middle}" r="4"/>`).join('')}
    <g id="flow-paths" visibility="hidden" aria-hidden="true"></g>
    <g id="flow-dots" pointer-events="none" aria-hidden="true"></g>`;
  traceCable();
  prepareMotion(closed && voltage > 0 ? segments : []);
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
        label, downstreamLabel, resistorX: track.resistorX,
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
  const time = phase % travelTime;
  for (const track of tracks) {
    const portion = (time - track.start) / track.duration;
    const active = portion >= 0 && portion < 1;
    track.dot.style.display = active ? '' : 'none';
    if (active) {
      const point = track.path.getPointAtLength(portion * track.length);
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
        track.badge.setAttribute('transform', `translate(${x - point.x},${24 + spacing})`);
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
  result = solve(voltage, blocks, closed);
  const loadCount = blocks.flat().length;
  get('diagram-description').textContent = `${loadCount} ${loadCount === 1 ? 'resistor' : 'resistores'} · ${closed ? 'Circuito cerrado' : 'Circuito abierto'}`;
  const status = get('status');
  status.textContent = !closed ? 'Sin corriente' : voltage > 0 ? 'Energizado' : 'Fuente a 0 V';
  status.classList.toggle('on', closed && voltage > 0);
  get('power').textContent = closed ? 'Abrir circuito' : 'Cerrar circuito';
  get('reset').disabled = !changes;
  get('labels').setAttribute('aria-pressed', String(showLabels));
  renderReadings();
  renderSteps();
  drawDiagram();
}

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

function addResistor() {
  return { id: nextId++, ohms: 10 };
}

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
get('resistors').addEventListener('input', event => {
  const resistor = findResistor(event.target.dataset.ohms);
  if (resistor) setNumeric(event, value => { resistor.ohms = value; });
});
get('resistors').addEventListener('focusout', event => {
  const resistor = findResistor(event.target.dataset.ohms);
  if (resistor) restoreNumeric(event.target, resistor.ohms);
});
get('resistors').addEventListener('click', event => {
  const { remove, branch } = event.target.dataset;
  if (remove !== undefined) {
    blocks = blocks.map(block => block.filter(resistor => resistor.id !== Number(remove))).filter(block => block.length);
    if (selected === Number(remove)) selected = null;
    topologyChanged();
    get('resistors').querySelector('input')?.focus();
  }
  if (branch !== undefined) {
    const resistor = addResistor();
    blocks[Number(branch)].push(resistor);
    topologyChanged();
    get('res-' + resistor.id).focus();
  }
});
get('add-series').addEventListener('click', () => {
  const resistor = addResistor();
  blocks.push([resistor]);
  topologyChanged();
  get('res-' + resistor.id).focus();
});
get('add-parallel').addEventListener('click', () => {
  const first = addResistor();
  blocks.push([first, addResistor()]);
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
