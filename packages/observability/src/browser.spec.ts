// Erreurs attrapées dans le navigateur. Le module n'utilise que quatre choses de la fenêtre :
// fetch, location, performance et addEventListener. On les remplace par de petites copies, ce
// qui évite de charger un faux navigateur complet (jsdom), très lent à démarrer.

// Fonctions testées.
import { installErrorReporting, reportClientError, resetErrorReporting } from './browser.js';

// Faux réseau : on garde les corps envoyés.
const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
// Fausse fenêtre qui reçoit les écouteurs d'événements ; neuve à chaque test.
let page = new EventTarget();
// Événement de la fenêtre avec ses propriétés (error, reason).
const event = (type: string, properties: object) => Object.assign(new Event(type), properties);
// Corps du dernier envoi.
const lastBody = () => JSON.parse(send.mock.calls.at(-1)?.[1].body as string);

// Module et faux réseau remis à zéro avant chaque test.
beforeEach(() => {
  resetErrorReporting();
  send.mockClear();
  vi.stubGlobal('fetch', send);
  // Page ouverte.
  vi.stubGlobal('location', { pathname: '/articles/un-titre', search: '?courriel=awa@ortm.ml' });
  // Écouteurs de la fenêtre.
  page = new EventTarget();
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  // Mesure de la navigation, avec l'en-tête Server-Timing posé par proxy.ts.
  vi.stubGlobal('performance', {
    getEntriesByType: (type: string) =>
      type === 'navigation'
        ? [{ serverTiming: [{ name: 'requestId', description: 'requete-12345678' }] }]
        : [],
  });
});

// Fenêtre d'origine rendue à la fin.
afterAll(() => vi.unstubAllGlobals());

// Signalement.
describe('reportClientError', () => {
  // Rien avant l'installation.
  it('ne fait rien tant que le suivi n’est pas installé', () => {
    reportClientError(new Error('x'), 'page');
    expect(send).not.toHaveBeenCalled();
  });

  // Cas normal.
  it('envoie l’erreur, la page sans paramètres et l’identifiant, sans cookie', () => {
    installErrorReporting('/api/erreurs');
    reportClientError(new TypeError('boum'), 'page');
    const [url, init] = send.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/erreurs');
    expect(init.credentials).toBe('omit');
    expect(init.keepalive).toBe(true);
    expect(lastBody()).toMatchObject({
      name: 'TypeError',
      message: 'boum',
      page: '/articles/un-titre',
      source: 'page',
      requestId: 'requete-12345678',
    });
    expect(init.body).not.toContain('awa');
  });

  // Doublons, bruit, extensions et erreurs déjà signalées par le serveur.
  it('ignore les doublons, le bruit et les erreurs du serveur', () => {
    installErrorReporting('/api/erreurs');
    reportClientError(new Error('une fois'), 'page');
    reportClientError(new Error('une fois'), 'page');
    reportClientError(Object.assign(new Error('serveur'), { digest: '42' }), 'page');
    reportClientError(new Error('ResizeObserver loop limit exceeded'), 'navigateur');
    const extension = new Error('extension');
    extension.stack = 'at chrome-extension://abc/x.js:1:1';
    reportClientError(extension, 'navigateur');
    expect(send).toHaveBeenCalledTimes(1);
  });

  // Limite par page.
  it('s’arrête après cinq signalements', () => {
    installErrorReporting('/api/erreurs');
    for (let n = 0; n < 9; n += 1) reportClientError(new Error(`erreur ${n}`), 'page');
    expect(send).toHaveBeenCalledTimes(5);
  });

  // Écouteurs de la fenêtre.
  it('attrape les erreurs et les promesses refusées', () => {
    installErrorReporting('/api/erreurs');
    page.dispatchEvent(event('error', { error: new RangeError('fenêtre') }));
    expect(lastBody()).toMatchObject({ name: 'RangeError', source: 'navigateur' });
    page.dispatchEvent(event('unhandledrejection', { reason: 'texte simple' }));
    expect(lastBody()).toMatchObject({ name: 'Error', message: 'texte simple' });
  });
});
