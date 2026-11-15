(() => {
  'use strict';
  const names = ['tuner', 'metronome', 'scan'];
  const tabs = names.map(name => document.getElementById(name + 'Tab'));
  function select(name) {
    if (document.getElementById(name + 'Tab').getAttribute('aria-selected') === 'true') return;
    // Notify first: release the outgoing tool before making another available.
    document.dispatchEvent(new CustomEvent('toolchange', { detail: { tool: name } }));
    names.forEach((tool, index) => {
      const selected = tool === name;
      tabs[index].setAttribute('aria-selected', String(selected)); tabs[index].tabIndex = selected ? 0 : -1;
      document.getElementById(tool + 'Panel').hidden = !selected;
    });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(names[index]));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault(); select(names[next]); tabs[next].focus();
    });
  });
})();
