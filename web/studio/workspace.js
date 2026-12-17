import { normalizeTopic } from './story.js';
const screens = ['inicio', 'estudio', 'projetos', 'conta'];

export function mountWorkspace({ create, projectTab }) {
  const workspace = document.getElementById('workspace');
  const panels = [...workspace.querySelectorAll('[data-screen]')];
  let route;

  function show(focus = true) {
    const hash = location.hash.slice(1);
    const next = screens.includes(hash) ? hash : 'inicio';
    for (const panel of panels) panel.hidden = panel.dataset.screen !== next;
    for (const link of document.querySelectorAll('[data-route-link]')) {
      if (link.dataset.routeLink === next) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (focus && route !== next) {
      window.scrollTo(0, 0);
      (panels.find(panel => panel.dataset.screen === next)?.querySelector('h1') ?? workspace).focus({ preventScroll: true });
    }
    if (next === 'projetos' && route !== next) projectTab();
    route = next;
  }

  function navigate(next) {
    if (location.hash !== '#' + next) location.hash = next;
    show();
  }

  const idea = document.getElementById('idea');
  const bench = document.querySelector('.workbench');
  const tabs = [...document.querySelectorAll('[data-studio-view]')];
  function studioView(view) {
    bench.dataset.mobileView = view;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.studioView === view));
  }
  document.getElementById('idea-form').addEventListener('submit', event => {
    event.preventDefault();
    let topic;
    try { topic=normalizeTopic(idea.value); }
    catch (error) {
      idea.setCustomValidity(error.message);
      idea.reportValidity();
      return;
    }
    const options = Object.fromEntries(["method","duration","style","strategy"].map(name => [name, document.getElementById("home-"+name).value]));
    if (!create(topic, options)) return;
    studioView('script');
    navigate('estudio');
  });
  idea.addEventListener('input', () => idea.setCustomValidity(''));
  for (const tab of tabs) tab.onclick = () => studioView(tab.dataset.studioView);
  for (const button of document.querySelectorAll('[data-example]')) {
    button.onclick = () => {
      const example = document.getElementById(button.dataset.example);
      if (example.disabled) return;
      example.click();
      studioView('preview');
      navigate('estudio');
    };
  }
  for (const heading of workspace.querySelectorAll('h1')) heading.tabIndex = -1;
  window.addEventListener('hashchange', () => show());
  show(false);
  return { navigate, studioView };
}
