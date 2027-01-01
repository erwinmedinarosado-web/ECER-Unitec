(() => {
  const toolbar = document.querySelector('.diagram-zoom');
  const viewport = document.querySelector('[data-zoom-viewport]');
  if (!toolbar || !viewport) return;
  const diagram = viewport.querySelector('[data-zoom-content]') || viewport.querySelector('svg');
  if (!diagram) return;
  const panel = viewport.closest('section');
  const zoomOut = toolbar.querySelector('[data-zoom-out]');
  const zoomIn = toolbar.querySelector('[data-zoom-in]');
  const reset = toolbar.querySelector('[data-zoom-reset]');
  const min = 50;
  const max = 250;
  let percent = 100;

  function drawingBounds() {
    const box = diagram.getBoundingClientRect();
    const viewBox = diagram.viewBox?.baseVal;
    const ratio = viewBox?.width > 0 && viewBox?.height > 0 ? viewBox.width / viewBox.height : box.width / box.height;
    if (!Number.isFinite(ratio) || ratio <= 0) return {width:0,height:0,left:box.left,top:box.top};
    const width = Math.min(box.width, box.height * ratio);
    const height = width / ratio;
    return {
      width,
      height,
      left: box.left + (box.width - width) / 2,
      top: box.top + (box.height - height) / 2,
    };
  }

  function apply(nextPercent) {
    percent = Math.min(max, Math.max(min, nextPercent));
    zoomOut.disabled = percent === min;
    zoomIn.disabled = percent === max;
    reset.textContent = percent + ' %';
    reset.setAttribute('aria-label', 'Restablecer zoom. Zoom actual ' + percent + ' %');
    const before = drawingBounds();
    const priorViewport = viewport.getBoundingClientRect();
    const anchorX = before.width ? (priorViewport.left + viewport.clientWidth / 2 - before.left) / before.width : .5;
    const anchorY = before.height ? (priorViewport.top + viewport.clientHeight / 2 - before.top) / before.height : .5;
    viewport.classList.remove('diagram-is-zoomed');

    if (percent !== 100) {
      const base = drawingBounds();
      if (!base.width || !base.height) return;
      viewport.style.setProperty('--zoom-viewport-height', viewport.getBoundingClientRect().height + 'px');
      viewport.style.setProperty('--zoom-width', base.width * percent / 100 + 'px');
      viewport.style.setProperty('--zoom-height', base.height * percent / 100 + 'px');
      viewport.classList.add('diagram-is-zoomed');
    }

    const after = drawingBounds();
    const currentViewport = viewport.getBoundingClientRect();
    viewport.scrollLeft += after.left + anchorX * after.width - currentViewport.left - viewport.clientWidth / 2;
    viewport.scrollTop += after.top + anchorY * after.height - currentViewport.top - viewport.clientHeight / 2;
  }

  zoomOut.addEventListener('click', () => apply(percent - 25));
  zoomIn.addEventListener('click', () => apply(percent + 25));
  reset.addEventListener('click', () => apply(100));

  const refresh = () => { if (percent !== 100) apply(percent); };
  window.addEventListener('resize', refresh);
  const observer = new MutationObserver(refresh);
  if(panel) observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
  observer.observe(diagram, { attributes: true, attributeFilter: ['viewBox'] });
})();

