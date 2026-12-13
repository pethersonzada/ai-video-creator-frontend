const screens = ['inicio', 'estudio', 'projetos', 'conta'];

export function mountWorkspace({ create, projectTab, studioTab=()=>{} }) {
  const workspace = document.getElementById('workspace');
  const panels = [...workspace.querySelectorAll('[data-screen]')];
  let route, signedIn=false, ready=false;
  const allowed=next=>signedIn&&screens.includes(next)?next:'conta';

  function show(focus = true) {
    const hash = location.hash.slice(1);
    const next = allowed(screens.includes(hash)?hash:'inicio');
    if(ready&&!signedIn&&!['conta','criar-conta','google-convite'].includes(hash))history.replaceState(null,'','#conta');
    for (const panel of panels) panel.hidden = panel.dataset.screen !== next;
    for (const link of document.querySelectorAll('[data-route-link]')) {
      if (link.dataset.routeLink === next) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (focus && route !== next) {
      window.scrollTo(0, 0);
      (panels.find(panel => panel.dataset.screen === next)?.querySelector('h1') ?? workspace).focus({ preventScroll: true });
    }
    const previous=route;
    route = next;
    if (next === 'projetos' && previous !== next) projectTab();
    if (next === 'estudio' && previous !== next && signedIn) studioTab();
  }

  function navigate(next) {
    next=allowed(next);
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
    if(!signedIn)return;
    if (idea.value.trim().length < 3) {
      idea.setCustomValidity('Descreva sua ideia com pelo menos três caracteres.');
      idea.reportValidity();
      return;
    }
    const options = Object.fromEntries(["method","duration","style","strategy"].map(name => [name, document.getElementById("home-"+name).value]));
    if (!create(idea.value.trim(), options)) return;
    studioView('script');
    navigate('estudio');
  });
  idea.addEventListener('input', () => idea.setCustomValidity(''));
  for (const tab of tabs) tab.onclick = () => studioView(tab.dataset.studioView);
  for (const button of document.querySelectorAll('[data-example]')) {
    button.onclick = () => {
      if(!signedIn)return;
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
  function setSession(value){signedIn=value===true;ready=true;document.body.dataset.account=signedIn?'signed-in':'signed-out';workspace.inert=false;document.querySelector('.rail').inert=!signedIn;if(signedIn)navigate('inicio');else show();}
  return { navigate, studioView,setSession };
}
