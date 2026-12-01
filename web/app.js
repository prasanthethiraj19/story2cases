const $ = (sel) => document.querySelector(sel);

const TYPES = ['positive', 'negative', 'boundary', 'security', 'api', 'ui', 'data', 'accessibility'];
const PRIORITIES = ['P0', 'P1', 'P2'];

const state = {
  stories: [],
  current: null,
  config: { jira: false, llm: false },
  docs: [],
  openCase: null,
};

let toastTimer;
let lastFocus = null;

/* ------------------------------------------------------------------ utils */
async function api(path, options = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...options });
  if (res.status === 204) return null;

  const text = await res.text();
  let body = text;
  if ((res.headers.get('content-type') ?? '').includes('json')) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!res.ok) {
    const message = (body && typeof body === 'object' && body.error) || text || `Request failed (${res.status})`;
    const error = new Error(String(message));
    error.status = res.status;
    error.path = path;
    throw error;
  }
  return body;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => (el.hidden = true), 220);
  }, 3200);
}

/* ------------------------------------------------------------------ overlays */
function openModal(html, onMount) {
  $('#modal-body').innerHTML = html;
  $('#modal').hidden = false;
  onMount?.();
}
function closeModal() {
  $('#modal').hidden = true;
  $('#modal-body').innerHTML = '';
}

function openDrawer(head, body, foot, onMount) {
  $('#drawer-head').innerHTML = head;
  $('#drawer-body').innerHTML = body;
  $('#drawer-foot').innerHTML = foot;
  lastFocus = document.activeElement;
  const drawer = $('#drawer');
  drawer.classList.add('open');
  drawer.inert = false;
  $('#drawer-scrim').classList.add('open');
  onMount?.();
  setTimeout(() => {
    const first = $('#drawer-body input, #drawer-body textarea, #drawer-body select');
    first?.focus();
  }, 0);
}
function closeDrawer() {
  const drawer = $('#drawer');
  drawer.classList.remove('open');
  drawer.inert = true;
  $('#drawer-scrim').classList.remove('open');
  lastFocus?.focus?.();
}

/* ------------------------------------------------------------------ config */
function applyConfig() {
  const c = state.config ?? {};
  $('#config-badges').innerHTML = [
    `<span class="status"><span class="dot ${c.jira ? 'ok' : 'off'}"></span>Jira ${c.jira ? 'connected' : 'off'}</span>`,
    `<span class="status"><span class="dot ${c.llm ? 'ok' : 'off'}"></span>AI ${c.llm ? 'ready' : 'off'}</span>`,
  ].join('');
  const box = $('#f-llm');
  if (!box) return;
  box.disabled = !c.llm;
  if (!c.llm) box.checked = false;
  const note = $('#llm-note');
  if (note) note.textContent = c.llm ? '' : 'Add a key in Settings';
}

async function refreshConfig() {
  try {
    state.config = await api('/api/config');
  } catch {}
  applyConfig();
}

async function openSettings() {
  let s = {};
  try {
    s = await api('/api/settings');
  } catch {}
  openModal(
    `<div class="stack">
      <div>
        <h3>Settings</h3>
        <p class="hint">Stored in data/settings.json on this machine. Leave a secret blank to keep the current value.</p>
      </div>
      <div>
        <h4>AI provider (OpenAI-compatible)</h4>
        <label class="field"><span>Base URL</span><input id="s-llm-base" type="text" value="${esc(s.llmBaseUrl ?? '')}" /></label>
        <label class="field"><span>Model</span><input id="s-llm-model" type="text" value="${esc(s.llmModel ?? '')}" /></label>
        <label class="field"><span>API key ${s.hasLlmApiKey ? '(already set)' : ''}</span>
          <input id="s-llm-key" type="password" placeholder="${s.hasLlmApiKey ? 'Leave blank to keep current' : 'sk-...'}" /></label>
      </div>
      <div>
        <h4>Jira</h4>
        <label class="field"><span>Base URL</span><input id="s-jira-base" type="text" value="${esc(s.jiraBaseUrl ?? '')}" placeholder="https://yourco.atlassian.net" /></label>
        <label class="field"><span>Email</span><input id="s-jira-email" type="text" value="${esc(s.jiraEmail ?? '')}" /></label>
        <label class="field"><span>API token ${s.hasJiraToken ? '(already set)' : ''}</span>
          <input id="s-jira-token" type="password" placeholder="${s.hasJiraToken ? 'Leave blank to keep current' : ''}" /></label>
      </div>
      <div class="row end">
        <button class="btn ghost" onclick="closeModal()">Cancel</button>
        <button class="btn primary" id="save-settings">Save settings</button>
      </div>
    </div>`,
    () => {
      $('#save-settings').onclick = saveSettings;
    },
  );
}

async function saveSettings() {
  try {
    const res = await api('/api/settings', {
      method: 'POST',
      body: JSON.stringify({
        llmBaseUrl: $('#s-llm-base').value,
        llmModel: $('#s-llm-model').value,
        llmApiKey: $('#s-llm-key').value,
        jiraBaseUrl: $('#s-jira-base').value,
        jiraEmail: $('#s-jira-email').value,
        jiraToken: $('#s-jira-token').value,
      }),
    });
    closeModal();
    await refreshConfig();
    toast(`Saved. AI ${res.llm ? 'ready' : 'off'}, Jira ${res.jira ? 'connected' : 'off'}.`);
  } catch (error) {
    toast(error.message, true);
  }
}

/* ------------------------------------------------------------------ about */
function howItWorksBody() {
  return `
      <p class="about-p">Every case is produced by a <b>deterministic, rule-based engine</b> that runs entirely on this machine. There is no model, no API key, and no network call. The same story always produces the same cases, so results are reproducible and reviewable. The engine works in four stages.</p>

      <ol class="how-steps">
        <li>
          <div class="how-head"><span class="how-n">1</span><b>Collect the text</b></div>
          <p>Whatever you supply is turned into plain text first, then all sources are joined into one document:</p>
          <ul class="plain">
            <li><b>Pasted text</b> and <b>Markdown / text / JSON files</b> are read directly.</li>
            <li><b>PDFs</b> are read with a PDF text extractor. Pages are rebuilt line by line from each text fragment's position, so headings, bullets, and criteria keep their structure.</li>
            <li><b>Scanned PDFs</b> (images, no text layer) are rendered to images and read with OCR (Tesseract).</li>
            <li><b>Screenshots and images</b> are read with the same OCR.</li>
            <li><b>A Jira link</b> is fetched over the normal Jira REST API and its rich-text description is converted to plain text.</li>
            <li><b>Several documents</b> are combined and treated as one requirement.</li>
          </ul>
        </li>

        <li>
          <div class="how-head"><span class="how-n">2</span><b>Parse into a structure</b></div>
          <p>The combined text is parsed with pattern rules — no AI — into a story record:</p>
          <ul class="plain">
            <li>the <b>story id</b> (any <code>ABC-123</code> key), <b>title</b>, <b>persona</b>, the "I want" goal, the "so that" value, <b>priority</b>, and <b>tags</b>;</li>
            <li>the <b>acceptance criteria</b>, found as bulleted lists under an "Acceptance criteria" heading, as <code>AC-1 …</code> table rows from a PDF or Word export, or as plain bullet lists when no heading exists;</li>
            <li>each criterion is split on the Gherkin keywords into its <b>Given</b>, <b>When</b>, and <b>Then</b> parts.</li>
          </ul>
          <p class="hint">Every criterion becomes a numbered requirement, <code>AC-1</code>, <code>AC-2</code>, and so on. Those ids are what every test case is later traced back to.</p>
        </li>

        <li>
          <div class="how-head"><span class="how-n">3</span><b>Generate cases from rules</b></div>
          <p>For each acceptance criterion the engine applies a fixed set of rules:</p>
          <table class="mini how-table">
            <thead><tr><th>Rule</th><th>Runs when</th><th>What it produces</th></tr></thead>
            <tbody>
              <tr><td>Positive</td><td>Always</td><td>A happy-path case with about five steps: prepare the precondition, perform the action, verify the outcome, confirm no errors, then reload and re-check.</td></tr>
              <tr><td>Negative</td><td>Always</td><td>A case covering empty required fields, malformed input, out-of-range values, the rejection checks, and a recovery step.</td></tr>
              <tr><td>Data</td><td>When the action mentions entering, submitting, uploading, saving, or similar</td><td>A case covering valid entry, persistence after reload, duplicate rejection, special characters and injection safety, and optional-field handling.</td></tr>
              <tr><td>Boundary</td><td>When the criterion names a numeric range, such as "8-64 characters"</td><td>One case stepping through min-1, min, mid, max, max+1, and empty — the classic boundary sweep.</td></tr>
            </tbody>
          </table>
          <p style="margin-top: var(--s4)">On top of the per-criterion cases, the engine adds <b>story-level suites</b> that apply to the feature as a whole: an end-to-end happy path, error handling for network and server failures, cross-browser and accessibility checks, data integrity, authentication and authorisation, the API contract, localisation and timezone handling, and a regression sweep. When the story mentions <b>payment</b>, <b>search or filtering</b>, or <b>file upload</b>, an extra suite is added for that flow.</p>
        </li>

        <li>
          <div class="how-head"><span class="how-n">4</span><b>Assemble and trace</b></div>
          <p>The generated cases are de-duplicated by title, numbered <code>TC-001</code>, <code>TC-002</code>, and so on, and each keeps the criterion id it came from. From that same set the app builds the <b>traceability matrix</b> (criterion to cases, with coverage), the <b>test plan</b>, and the <b>test strategy</b>. That is why every case can be traced back to a requirement and why coverage can be stated as a number rather than a guess.</p>
        </li>
      </ol>

      <div class="how-note">
        <b>Where AI fits, and where it does not.</b> AI is optional and off by default. When you tick <i>Augment with AI</i>, the story and the titles already generated are sent to an OpenAI-compatible model, which is asked to add only the cases the rules missed; the result is merged and de-duplicated. Nothing above depends on it — with AI off, or with no key configured, the engine above still produces the full package. AI only ever adds extra cases; it never replaces the rules.
      </div>`;
}

function openAbout() {
  openModal(`<div class="stack">
    <div>
      <h3>About story2cases</h3>
      <p class="hint">Requirements to traceable test cases, plans, and strategies.</p>
    </div>
    <div>
      <h4>What it does</h4>
      <p class="about-p">story2cases turns a user story or requirement document into a structured QA package: detailed test cases with multi-step actions, per-step and final expected results, priorities, and types; a traceability matrix that maps every case back to its acceptance criterion; a test plan; and a test strategy. It also emits Playwright and Selenium scaffolds and exports everything to Markdown, PDF, Word, CSV, JSON, and Gherkin. The built-in engine runs offline; AI augmentation is optional.</p>
    </div>

    <div class="about-how">
      <h4>How test cases are generated — no AI required</h4>
      ${howItWorksBody()}
    </div>

    <div>
      <h4>How it is different</h4>
      <table class="mini compare">
        <thead><tr><th>Aspect</th><th>Manual writing</th><th>Typical AI generator</th><th>story2cases</th></tr></thead>
        <tbody>
          <tr><td>Output</td><td>Cases only</td><td>Cases and exports</td><td>Cases plus traceability matrix, test plan, and test strategy</td></tr>
          <tr><td>Traceability</td><td>Manual, often skipped</td><td>Rarely mapped to criteria</td><td>Every case mapped to its criterion, with coverage</td></tr>
          <tr><td>Offline</td><td>n/a</td><td>Cloud / account required</td><td>Local engine needs no key; AI is optional</td></tr>
          <tr><td>Sources</td><td>Pasted text</td><td>Jira, URL, screenshot</td><td>Text, Jira, PDF, screenshots (OCR), several docs combined</td></tr>
          <tr><td>Editing</td><td>Yes</td><td>Usually regenerate only</td><td>Add, edit, and delete any case, then regenerate</td></tr>
          <tr><td>Automation</td><td>Written by hand</td><td>Export only</td><td>Playwright and Selenium scaffolds, one test per case</td></tr>
        </tbody>
      </table>
    </div>
    <div class="row end"><button class="btn ghost" onclick="closeModal()">Close</button></div>
  </div>`);
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  try {
    state.config = await api('/api/config');
  } catch {}
  applyConfig();

  $('#drawer').inert = true;
  $('#drawer-scrim').onclick = closeDrawer;
  $('#new-story-btn').onclick = showNewPanel;
  $('#nav-home').onclick = showHome;
  $('#nav-generate').onclick = showNewPanel;
  $('#settings-btn').onclick = openSettings;
  $('#about-btn').onclick = openAbout;
  $('#search').oninput = renderStoryList;
  $('#btn-preview').onclick = previewParse;
  $('#btn-generate').onclick = createStory;
  $('#btn-fetch-link').onclick = fetchFromLink;
  $('#try-sample-btn').onclick = showTryMe;
  $('#f-file').onchange = onFileChosen;
  $('#modal').onclick = (e) => {
    if (e.target.id === 'modal') closeModal();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#modal').hidden) closeModal();
      else if ($('#drawer').classList.contains('open')) closeDrawer();
    }
  });

  await loadStories();
  showStart();
}

/* ------------------------------------------------------------------ stories */
async function loadStories() {
  state.stories = await api('/api/stories');
  renderStoryList();
}

function renderStoryList() {
  const term = $('#search').value.trim().toLowerCase();
  const items = state.stories.filter(
    (s) => !term || s.title.toLowerCase().includes(term) || s.id.toLowerCase().includes(term),
  );
  $('#rail-count').textContent = String(state.stories.length);
  $('#story-list-empty').hidden = !(state.stories.length > 0 && items.length === 0);

  $('#story-list').innerHTML = items
    .map(
      (s) => `
      <li class="story-item ${state.current?.id === s.id ? 'active' : ''}" data-id="${esc(s.id)}">
        <span class="sid">${esc(s.id)}</span>
        <span class="cases mono">${s.caseCount}</span>
        <span class="stitle">${esc(s.title)}</span>
        <span class="meta">${s.link ? 'Linked to a tracker' : 'Local story'}</span>
      </li>`,
    )
    .join('');

  for (const el of document.querySelectorAll('.story-item')) {
    el.onclick = () => loadStory(el.dataset.id);
  }
}

function hideAll() {
  $('#new-panel').hidden = true;
  $('#detail').hidden = true;
  $('#home-view').hidden = true;
  $('#try-view').hidden = true;
  $('#contextbar').hidden = true;
  $('#contextbar').innerHTML = '';
}

/* ------------------------------------------------------------------ nav */
function setNav(active) {
  for (const key of ['home', 'generate']) {
    const btn = $(`#nav-${key}`);
    if (btn) btn.classList.toggle('active', key === active);
  }
  $('#new-panel').classList.toggle('in-rail-mode', active === 'generate');
}

/* ------------------------------------------------------------------ home */
function showHome() {
  state.current = null;
  state.openCase = null;
  hideAll();
  setNav('home');
  renderStoryList();
  const view = $('#home-view');
  view.hidden = false;

  view.innerHTML = `
    <div class="stack home">
      <section class="hero">
        <div class="hero-copy">
          <span class="eyebrow">Requirements to traceable test cases</span>
          <h2>From a user story to a test plan,<br />a strategy, and a traceability matrix</h2>
          <p class="lede">Paste a story, attach a document, or pull a Jira ticket. story2cases writes test cases with step-by-step actions and expected results, then adds the QA documents around them — a traceability matrix, a test plan, and a test strategy.</p>
          <div class="row">
            <button class="btn primary lg" id="home-try">Try me with a sample</button>
            <button class="btn lg" id="home-generate">Generate from my document</button>
          </div>
          <p class="hint" style="margin-top:var(--s3)">No account, no API key. The built-in engine runs on this machine.</p>
        </div>
        <div class="hero-card">
          <div class="hero-card-head"><span class="dot ok"></span> Sample run · S2C-101</div>
          <div class="hero-metrics">
            <div><div class="v">30+</div><div class="k">test cases</div></div>
            <div><div class="v">7</div><div class="k">acceptance criteria</div></div>
            <div><div class="v">100%</div><div class="k">criteria covered</div></div>
          </div>
          <div class="hero-chips">
            <span class="chip type">positive</span><span class="chip type">negative</span>
            <span class="chip type">boundary</span><span class="chip type">data</span>
            <span class="chip type">security</span><span class="chip type">api</span>
            <span class="chip type">ui</span><span class="chip type">accessibility</span>
          </div>
          <div class="hero-foot">
            <a class="btn sm" href="/api/sample/story.pdf">Sample story (PDF)</a>
            <span class="hint">same input the Try me uses</span>
          </div>
        </div>
      </section>

      <section class="features">
        <div class="panel">
          <div class="panel-head"><h3>What the app does</h3><span class="hint">six outputs per story</span></div>
          <div class="panel-body feature-grid">
            <div class="feature">
              <div class="ficon">TC</div>
              <b>Test cases</b>
              <span>Multi-step actions with per-step and final expected results, priority, type, test data, and tags. Positive, negative, boundary, data, security, API, UI, and accessibility.</span>
            </div>
            <div class="feature">
              <div class="ficon">TM</div>
              <b>Traceability matrix</b>
              <span>Every case mapped to its acceptance criterion, with per-criterion coverage and any story-level cases flagged.</span>
            </div>
            <div class="feature">
              <div class="ficon">TP</div>
              <b>Test plan</b>
              <span>Objective, scope, approach, deliverables, schedule, estimate, and entry / exit criteria.</span>
            </div>
            <div class="feature">
              <div class="ficon">TS</div>
              <b>Test strategy</b>
              <span>Test levels, test types, environments, tools, and risks with mitigations.</span>
            </div>
            <div class="feature">
              <div class="ficon">AU</div>
              <b>Automation scaffolds</b>
              <span>Playwright (TypeScript) and Selenium (Java / TestNG) starter files, one test per case, tagged by priority and AC.</span>
            </div>
            <div class="feature">
              <div class="ficon">EX</div>
              <b>Eight export formats</b>
              <span>Markdown, PDF, Word, CSV, JSON, and Gherkin for cases and docs, plus Playwright (TS) and Selenium (Java) scaffolds. Pick the documents and format you need.</span>
            </div>
          </div>
        </div>
      </section>

      <section class="start">
        <div class="panel">
          <div class="panel-head"><h3>How it works</h3></div>
          <div class="panel-body">
            <ol class="steps-list">
              <li><span class="n">1</span><div><div class="t">Add the source</div><div class="d">Attach one or more documents, paste text, or fetch a Jira story by link. Markdown, text, JSON, PDF, and screenshots are all read.</div></div></li>
              <li><span class="n">2</span><div><div class="t">Generate</div><div class="d">Each acceptance criterion becomes positive, negative, boundary, and data cases where they apply, plus story-level suites for errors, security, API, accessibility, and regressions. The test docs are built at the same time.</div></div></li>
              <li><span class="n">3</span><div><div class="t">Review and export</div><div class="d">Edit any case by hand, open the test docs and traceability matrix, then download the documents in the format you need.</div></div></li>
            </ol>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Try before you upload</h3><span class="hint">no setup</span></div>
          <div class="panel-body">
            <p class="hint">Run the whole pipeline against a built-in sample story — cases, traceability, plan, strategy, and scaffolds — before you bring your own document.</p>
            <div class="metrics" style="margin-top:var(--s4)">
              <div class="metric is-accent"><div class="v">1</div><div class="k">click to run</div></div>
              <div class="metric"><div class="v">0</div><div class="k">files to attach</div></div>
              <div class="metric"><div class="v">0</div><div class="k">API keys</div></div>
            </div>
            <div class="row" style="margin-top:var(--s4)">
              <button class="btn primary" id="home-try-2">Run the sample</button>
              <a class="btn" href="/api/sample/story.pdf">Download sample story (PDF)</a>
            </div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h3>How test cases are generated — no AI required</h3>
          <span class="hint">deterministic · offline · reproducible</span>
        </div>
        <div class="panel-body about-how home-how">
          ${howItWorksBody()}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h3>What makes it different</h3></div>
        <div class="panel-body">
          <table class="mini compare">
            <thead><tr><th>Aspect</th><th>Manual writing</th><th>Typical AI generator</th><th>story2cases</th></tr></thead>
            <tbody>
              <tr><td>Output</td><td>Cases only</td><td>Cases and exports</td><td>Cases plus traceability matrix, test plan, and test strategy</td></tr>
              <tr><td>Traceability</td><td>Manual, often skipped</td><td>Rarely mapped to criteria</td><td>Every case mapped to its criterion, with coverage</td></tr>
              <tr><td>Offline</td><td>n/a</td><td>Cloud / account required</td><td>Local engine needs no key; AI is optional</td></tr>
              <tr><td>Sources</td><td>Pasted text</td><td>Jira, URL, screenshot</td><td>Text, Jira, PDF, screenshots (OCR), several docs combined</td></tr>
              <tr><td>Editing</td><td>Yes</td><td>Usually regenerate only</td><td>Add, edit, and delete any case, then regenerate</td></tr>
              <tr><td>Automation</td><td>Written by hand</td><td>Export only</td><td>Playwright and Selenium scaffolds, one test per case</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>`;

  const go = () => showTryMe();
  $('#home-try').onclick = go;
  $('#home-try-2').onclick = go;
  $('#home-generate').onclick = () => showNewPanel();
}

/* ------------------------------------------------------------------ try me */
async function showTryMe() {
  hideAll();
  setNav('home');
  const view = $('#try-view');
  view.hidden = false;
  view.innerHTML = `
    <div class="stack">
      <div class="panel">
        <div class="panel-head">
          <h3>Sample run</h3>
          <span class="hint">S2C-101 · built-in story</span>
        </div>
        <div class="panel-body">
          <p class="hint">Generating the sample with the built-in engine…</p>
        </div>
      </div>
    </div>`;

  try {
    const sample = await api('/api/sample');
    renderSample(sample);
  } catch (error) {
    view.innerHTML = `
      <div class="stack">
        <div class="panel danger-panel">
          <div class="panel-head"><h3>Sample could not be built</h3><span class="hint">${esc(error.message)}</span></div>
          <div class="panel-body">
            <p>${esc(sampleFailureReason(error))}</p>
            <div class="row" style="margin-top:var(--s4)">
              <button class="btn primary" id="sample-retry">Try again</button>
              <button class="btn" id="sample-manual">Generate from a document instead</button>
            </div>
          </div>
        </div>
      </div>`;
    $('#sample-retry').onclick = showTryMe;
    $('#sample-manual').onclick = () => showNewPanel();
  }
}

function sampleFailureReason(error) {
  if (error?.status === 404) {
    return 'This page is newer than the server that is running. Restart the app server (npm run serve) and reload this page. The sample endpoint does not exist on the running server.';
  }
  return 'The sample request failed. Check that the app server is running and up to date, then try again.';
}

function sampleRows(testCases, limit) {
  return testCases
    .slice(0, limit)
    .map(
      (tc) => `
    <tr class="sample-row" data-sample-tc="${esc(tc.id)}">
      <td class="tc-id">${esc(tc.id)}</td>
      <td><span class="chip p${tc.priority.slice(1)}">${esc(tc.priority)}</span></td>
      <td><span class="chip type">${esc(tc.type)}</span></td>
      <td>${tc.acId ? `<span class="chip ac">${esc(tc.acId)}</span>` : '<span class="chip type">story</span>'}</td>
      <td class="tc-title">${esc(tc.title)}</td>
      <td class="mono" style="color:var(--text-muted)">${tc.steps.length}</td>
    </tr>`,
    )
    .join('');
}

function wireSampleRows(testCases) {
  for (const row of document.querySelectorAll('[data-sample-tc]')) {
    row.onclick = () => {
      const tc = testCases.find((t) => t.id === row.dataset.sampleTc);
      const box = $('#sample-detail');
      box.hidden = false;
      box.innerHTML = `<div class="panel"><div class="panel-head"><h3>${esc(tc.id)} — ${esc(tc.title)}</h3><button class="btn icon ghost" id="sample-detail-close" aria-label="Close">×</button></div><div class="panel-body">${caseDetail(tc)}</div></div>`;
      $('#sample-detail-close').onclick = () => {
        box.hidden = true;
        box.innerHTML = '';
      };
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  }
}

function renderSample(sample) {
  const view = $('#try-view');
  const { story, testCases, documents } = sample;
  const coverage = documents?.traceability?.coveragePercent ?? 100;
  const byType = {};
  for (const tc of testCases) byType[tc.type] = (byType[tc.type] ?? 0) + 1;
  const typeChips = Object.entries(byType)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `<span class="chip type">${esc(t)} <span class="mono">×${n}</span></span>`)
    .join('');

  const exportButtons = (docKey) =>
    [
      ['markdown', 'Markdown'],
      ['pdf', 'PDF'],
      ['docx', 'Word'],
      ['csv', 'CSV'],
    ]
      .filter(([fmt]) => EXPORT_MAP[docKey][fmt])
      .map(
        ([fmt, label]) =>
          `<a class="btn sm" href="/api/sample/export?doc=${docKey}&format=${fmt}">${label}</a>`,
      )
      .join('');

  view.innerHTML = `
    <div class="stack">
      <div class="panel sample-banner">
        <div class="panel-body">
          <div class="row" style="justify-content:space-between">
            <div>
              <span class="eyebrow">Sample output</span>
              <h2 style="margin-top:var(--s2)">${esc(story.title)}</h2>
              <p class="hint">${esc(story.id)} · ${story.acceptanceCriteria.length} acceptance criteria · ${testCases.length} test cases · generated by the built-in engine</p>
            </div>
            <div class="row">
              <a class="btn" href="/api/sample/story.pdf">Sample story PDF</a>
              <button class="btn primary" id="try-mine">Use my document</button>
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="metrics flat">
          <div class="metric is-accent"><div class="v">${testCases.length}</div><div class="k">test cases</div></div>
          <div class="metric"><div class="v">${story.acceptanceCriteria.length}</div><div class="k">acceptance criteria</div></div>
          <div class="metric"><div class="v">${coverage}%</div><div class="k">criteria covered</div></div>
          <div class="metric"><div class="v">${testCases.filter((t) => t.priority === 'P0').length}</div><div class="k">P0 cases</div></div>
        </div>
        <div class="bytype"><span class="hint">By type</span>${typeChips}</div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Acceptance criteria</h3><span class="hint">${story.acceptanceCriteria.length} detected</span></div>
        <div class="panel-body"><ul class="detail-kv ac-list">${story.acceptanceCriteria
          .map((ac) => `<li><span class="chip ac" style="margin-right:8px">${esc(ac.id)}</span>${esc(ac.text)}</li>`)
          .join('')}</ul></div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Traceability matrix</h3><span class="hint">${documents?.traceability?.coveredCriteria}/${documents?.traceability?.totalCriteria} criteria · ${coverage}% covered</span></div>
        <div class="table-wrap flat">${traceabilityTable(documents.traceability)}</div>
        ${unmappedNote(documents.traceability)}
        <div class="panel-foot row end">${exportButtons('traceability')}</div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Test cases</h3><span class="hint mono">${testCases.length}</span></div>
        <div class="table-wrap flat">
          <table class="cases">
            <thead><tr><th>ID</th><th>Priority</th><th>Type</th><th>Traces to</th><th>Title</th><th>Steps</th></tr></thead>
            <tbody id="sample-rows">
              ${sampleRows(testCases, 12)}
            </tbody>
          </table>
        </div>
        ${testCases.length > 12
          ? `<p class="hint" style="padding: var(--s3) var(--s4)">Showing 12 of ${testCases.length} cases. <button class="link-btn" id="sample-all">Show all</button></p>`
          : ''}
        <div class="panel-foot row end">${exportButtons('cases')}
          <a class="btn sm" href="/api/sample/export?doc=cases&format=gherkin">Gherkin</a>
          <a class="btn sm" href="/api/sample/export?doc=cases&format=json">JSON</a>
        </div>
      </div>

      <div class="sample-detail" id="sample-detail" hidden></div>

      <div class="grid-2">
        <div class="panel">
          <div class="panel-head"><h3>Test plan</h3><span class="hint">sample</span></div>
          <div class="panel-body">${docSection('Objective', `<p>${esc(documents.plan.objective)}</p>`)}${docSection('Approach', bulletList(documents.plan.approach.slice(0, 3)))}</div>
          <div class="panel-foot row end">${exportButtons('plan')}</div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Test strategy</h3><span class="hint">sample</span></div>
          <div class="panel-body">${docSection('Objective', `<p>${esc(documents.strategy.objective)}</p>`)}${docSection('Levels', `<ul class="plain">${documents.strategy.levels
            .slice(0, 4)
            .map((l) => `<li>${esc(l.level)} <span class="mono">· ${l.caseCount}</span></li>`)
            .join('')}</ul>`)}</div>
          <div class="panel-foot row end">${exportButtons('strategy')}</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Automation scaffolds</h3><span class="hint">starter files</span></div>
        <div class="panel-body">
          <p class="hint">One test per case, tagged with priority, type, and acceptance criterion. Replace the TODO placeholders with real locators and data.</p>
          <div class="row" style="margin-top:var(--s3)">
            <a class="btn" href="/api/sample/export?doc=cases&format=playwright">Playwright (.spec.ts)</a>
            <a class="btn" href="/api/sample/export?doc=cases&format=selenium">Selenium (.java)</a>
          </div>
        </div>
      </div>

      <div class="panel cta-panel">
        <div class="panel-body">
          <div class="row" style="justify-content:space-between">
            <div>
              <h3>Ready for your own story?</h3>
              <p class="hint" style="margin-top:var(--s2)">Attach a document, paste text, or fetch a Jira ticket. Everything above is generated again for your input.</p>
            </div>
            <button class="btn primary" id="try-mine-2">Add my document</button>
          </div>
        </div>
      </div>
    </div>`;

  $('#try-mine').onclick = () => showNewPanel();
  $('#try-mine-2').onclick = () => showNewPanel();

  wireSampleRows(testCases);

  const showAll = $('#sample-all');
  if (showAll) {
    showAll.onclick = () => {
      $('#sample-rows').innerHTML = sampleRows(testCases, testCases.length);
      showAll.parentElement.remove();
      wireSampleRows(testCases);
    };
  }
}

/* ------------------------------------------------------------------ start */

function showStart() {
  showHome();
}

function showNewPanel() {
  hideAll();
  setNav('generate');
  $('#new-panel').hidden = false;
  $('#f-title').value = '';
  $('#f-id').value = '';
  $('#f-link').value = '';
  $('#f-text').value = '';
  $('#f-llm').checked = false;
  $('#preview').hidden = true;
  state.docs = [];
  renderDocs();
  $('#link-note').textContent =
    'Markdown, text, JSON, PDF, or a screenshot. Attach several and the cases are generated from all of them together.';
  $('#f-title').focus();
}

/* ------------------------------------------------------------------ documents */
async function onFileChosen(e) {
  const files = Array.from(e.target.files ?? []);
  if (!files.length) return;

  for (const file of files) {
    const entry = {
      name: file.name,
      size: file.size,
      type: file.type,
      text: '',
      method: 'pending',
      status: 'reading',
    };
    state.docs.push(entry);
    renderDocs();

    try {
      const lower = file.name.toLowerCase();
      const isText =
        /\.(md|markdown|txt|json|csv|ya?ml)$/.test(lower) ||
        file.type.startsWith('text/') ||
        file.type === 'application/json';

      if (isText) {
        entry.text = await file.text();
        entry.method = 'text';
        entry.status = 'ready';
      } else {
        entry.method = /\.pdf$/i.test(lower) ? 'pdf' : 'ocr';
        const dataUrl = await readAsDataURL(file);
        const result = await api('/api/extract', {
          method: 'POST',
          body: JSON.stringify({ name: file.name, mime: file.type, data: dataUrl }),
        });
        entry.text = result.text;
        entry.method = result.method;
        entry.status = 'ready';
        entry.note = result.note;
      }
    } catch (error) {
      entry.status = 'error';
      entry.error = error.message;
      toast(`${file.name}: ${error.message}`, true);
    }

    renderDocs();
  }

  e.target.value = '';
  if (!$('#f-title').value && state.docs.length) {
    const firstDoc = state.docs.find((d) => d.text);
    if (firstDoc) {
      const firstLine = firstDoc.text.split(/\r?\n/).find((l) => l.trim());
      $('#f-title').value = (firstLine ?? '').replace(/^#+\s*/, '').slice(0, 80);
    }
  }
  updateDocNote();
}

function updateDocNote() {
  const note = $('#link-note');
  if (!note) return;
  const ready = state.docs.filter((d) => d.status === 'ready').length;
  const failed = state.docs.filter((d) => d.status === 'error').length;

  if (!state.docs.length) {
    note.textContent =
      'Markdown, text, JSON, PDF, or a screenshot. Attach several and the cases are generated from all of them together.';
    return;
  }

  const parts = [
    `${state.docs.length} file${state.docs.length === 1 ? '' : 's'} attached`,
    `${ready} ready`,
  ];
  if (failed) parts.push(`${failed} failed`);
  note.textContent = `${parts.join(' · ')}. The story link is optional.`;
}

function docStatusChip(doc) {
  if (doc.status === 'reading') return '<span class="chip type">reading…</span>';
  if (doc.status === 'error') return '<span class="chip p0">failed</span>';
  return '<span class="chip ok">ready</span>';
}

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(doc) {
  const name = doc.name.toLowerCase();
  if (name.endsWith('.pdf')) return 'PDF';
  if (/\.(png|jpe?g|webp|gif|bmp|tiff?)$/.test(name)) return 'IMG';
  if (name.endsWith('.json')) return 'JSON';
  if (/\.(md|markdown)$/.test(name)) return 'MD';
  if (/\.(csv)$/.test(name)) return 'CSV';
  return 'TXT';
}

function renderDocs() {
  const list = $('#docs-list');
  if (!list) return;

  list.innerHTML = state.docs
    .map(
      (d, i) => `
      <li class="doc-item ${d.status === 'error' ? 'is-error' : ''}">
        <span class="doc-kind">${esc(fileIcon(d))}</span>
        <div class="doc-main">
          <div class="doc-name">${esc(d.name)}</div>
          <div class="doc-meta">
            ${d.size != null ? humanSize(d.size) : ''}
            ${d.status === 'ready' && d.text ? ` · ${d.text.length.toLocaleString()} chars` : ''}
            ${d.method && d.status === 'ready' ? ` · ${esc(d.method)}` : ''}
          </div>
          ${d.status === 'error' ? `<div class="doc-error">${esc(d.error ?? 'Could not read this file')}</div>` : ''}
        </div>
        ${docStatusChip(d)}
        <button class="btn icon danger" type="button" data-doc-remove="${i}" aria-label="Remove ${esc(d.name)}">×</button>
      </li>`,
    )
    .join('');

  for (const b of list.querySelectorAll('[data-doc-remove]')) {
    b.onclick = () => {
      state.docs.splice(Number(b.dataset.docRemove), 1);
      renderDocs();
      updateDocNote();
    };
  }

  updateDocNote();
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

async function previewParse() {
  const pasted = $('#f-text').value.trim();
  if (!pasted && !state.docs.length) {
    return toast('Paste the story text or attach a document first', true);
  }
  try {
    const parsed = await api('/api/parse-preview', {
      method: 'POST',
      body: JSON.stringify({
        text: pasted,
        documents: state.docs,
        id: $('#f-id').value || undefined,
      }),
    });
    $('#preview').hidden = false;
    $('#preview').textContent = [
      `id:    ${parsed.id}`,
      `title: ${parsed.title}`,
      `criteria: ${parsed.acceptanceCriteria.length}`,
      ...(state.docs.length ? [`sources: ${state.docs.length} document(s) included`] : []),
      ...parsed.acceptanceCriteria.map((ac) => `  ${ac.id}  ${ac.text}`),
    ].join('\n');
    if (!parsed.acceptanceCriteria.length) {
      toast('No acceptance criteria found — check the source structure', true);
    }
  } catch (error) {
    toast(error.message, true);
  }
}

async function fetchFromLink() {
  const link = $('#f-link').value.trim();
  if (!link) return toast('Paste a Jira link first', true);
  try {
    const fetched = await api('/api/jira-preview', { method: 'POST', body: JSON.stringify({ link }) });
    $('#f-text').value = fetched.text;
    $('#f-id').value = fetched.id;
    $('#f-title').value = fetched.title.replace(/^.*?—\s*/, '');
    toast('Story fetched from Jira.');
  } catch (error) {
    toast(`${error.message} Paste the story text instead.`, true);
  }
}

async function createStory() {
  const text = $('#f-text').value.trim();
  if (!text && !state.docs.length && !$('#f-link').value.trim()) {
    return toast('Attach a document, paste the text, or add a link', true);
  }
  const btn = $('#btn-generate');
  btn.disabled = true;
  btn.textContent = 'Generating…';
  try {
    const story = await api('/api/stories', {
      method: 'POST',
      body: JSON.stringify({
        text,
        documents: state.docs,
        link: $('#f-link').value.trim() || undefined,
        id: $('#f-id').value.trim() || undefined,
        title: $('#f-title').value.trim() || undefined,
        useLlm: $('#f-llm').checked,
      }),
    });
    // Render straight from the POST response. When storage is not durable the
    // follow-up GET can miss the story, so never rely on it for first render.
    state.current = story;
    state.openCase = null;
    const summary = {
      id: story.id,
      title: story.title,
      link: story.link,
      tags: story.tags ?? [],
      caseCount: story.testCases.length,
      updatedAt: story.updatedAt,
    };
    state.stories = [summary, ...state.stories.filter((s) => s.id !== story.id)];
    renderStoryList();
    renderDetail();
    // Refresh in the background; a non-durable backend may not have it yet.
    loadStories().catch(() => {});

    if (story.warning) toast(story.warning, true);
    else toast(`${story.testCases.length} cases generated.`);
  } catch (error) {
    toast(error.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Generate';
  }
}

/* ------------------------------------------------------------------ detail */
async function loadStory(id) {
  state.current = await api(`/api/stories/${id}`);
  state.openCase = null;
  renderStoryList();
  renderDetail();
}

function renderDetail() {
  const s = state.current;
  hideAll();

  const cb = $('#contextbar');
  cb.hidden = false;
  cb.innerHTML = `
    <div class="ctx">
      <div class="ctx-top"><span class="chip ac">${esc(s.id)}</span></div>
      <h2>${esc(s.title)}</h2>
      <div class="sub">
        <span>Updated ${new Date(s.updatedAt).toLocaleString()}</span>
        ${s.link ? `<span>·</span><a href="${esc(s.link)}" target="_blank" rel="noopener">Open in tracker</a>` : ''}
      </div>
    </div>
    <div class="row">
      <button class="btn" id="btn-regen">Regenerate</button>
      ${state.config.llm ? '<button class="btn primary" id="btn-regen-llm">Regenerate with AI</button>' : ''}
      <button class="btn" id="btn-docs">Test docs</button>
      <button class="btn" id="btn-code">Automation scaffolds</button>
      <button class="btn" id="btn-export">Export</button>
      <button class="btn danger-ghost" id="btn-del-story">Delete story</button>
    </div>`;

  const byType = {};
  for (const tc of s.testCases) byType[tc.type] = (byType[tc.type] ?? 0) + 1;
  const p0 = s.testCases.filter((tc) => tc.priority === 'P0').length;
  const coverage = s.documents?.traceability?.coveragePercent;
  const typeChips = Object.entries(byType)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `<span class="chip type">${esc(t)} <span class="mono">×${n}</span></span>`)
    .join('');

  const acList = s.acceptanceCriteria.length
    ? s.acceptanceCriteria
        .map((ac) => `<li><span class="chip ac" style="margin-right:8px">${esc(ac.id)}</span>${esc(ac.text)}</li>`)
        .join('')
    : '<li>No acceptance criteria were detected in the source.</li>';

  const sources = (s.sources ?? []).length
    ? `<div class="panel"><div class="panel-head"><h3>Source documents</h3><span class="hint">${(s.sources ?? []).length}</span></div><div class="panel-body"><ul class="detail-kv">${(s.sources ?? [])
        .map((src) => `<li>${esc(src.name)} <span class="chip type">${esc(src.method ?? 'text')}</span> <span class="hint mono">${src.chars.toLocaleString()} chars</span></li>`)
        .join('')}</ul></div></div>`
    : '';

  $('#detail').hidden = false;
  $('#detail').innerHTML = `
    <div class="stack">
      <div class="panel">
        <div class="metrics flat">
          <div class="metric is-accent"><div class="v">${s.testCases.length}</div><div class="k">total cases</div></div>
          <div class="metric"><div class="v">${s.acceptanceCriteria.length}</div><div class="k">acceptance criteria</div></div>
          <div class="metric"><div class="v">${coverage ?? 0}%</div><div class="k">criteria covered</div></div>
          <div class="metric"><div class="v">${p0}</div><div class="k">P0 cases</div></div>
          <div class="metric"><div class="v">${(s.sources ?? []).length}</div><div class="k">source documents</div></div>
        </div>
        <div class="bytype">
          <span class="hint">By type</span>
          ${typeChips || '<span class="hint">No cases yet</span>'}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Acceptance criteria</h3>
          <span class="hint">${s.acceptanceCriteria.length} detected</span>
        </div>
        <div class="panel-body"><ul class="detail-kv ac-list">${acList}</ul></div>
      </div>

      ${traceabilityPanel(s)}

      ${renderCasesTable(s)}

      ${sources}
    </div>`;

  $('#btn-regen').onclick = () => regenerate(false);
  const regenLlm = $('#btn-regen-llm');
  if (regenLlm) regenLlm.onclick = () => regenerate(true);
  $('#btn-export').onclick = () => openExportMenu(s.id);
  $('#btn-docs').onclick = openDocsViewer;
  $('#btn-code').onclick = openCodeViewer;
  $('#btn-del-story').onclick = () => deleteStory(s.id);
  $('#btn-add-case').onclick = () => openCaseEditor(null);
  wireRows();
}

function renderCasesTable(s) {
  const head = `
    <div class="panel-head">
      <div class="row" style="gap:var(--s2)"><h3>Test cases</h3><span class="hint mono">${s.testCases.length}</span></div>
      <button class="btn sm" id="btn-add-case">Add case</button>
    </div>`;

  if (!s.testCases.length) {
    return `<div class="table-wrap">${head}
      <div class="empty-state" style="border:0;border-radius:0">
        <strong>No cases yet</strong>
        <span>Generate cases from the source, or add one by hand.</span>
        <button class="btn primary" id="empty-generate">Generate cases</button>
      </div>
    </div>`;
  }

  const rows = s.testCases
    .map((tc) => {
      const open = state.openCase === tc.id;
      return `
      <tr class="case-row ${open ? 'open' : ''}" data-tc="${esc(tc.id)}">
        <td class="tc-id">${esc(tc.id)}</td>
        <td><span class="chip p${tc.priority.slice(1)}">${esc(tc.priority)}</span></td>
        <td><span class="chip type">${esc(tc.type)}</span></td>
        <td>${tc.acId ? `<span class="chip ac">${esc(tc.acId)}</span>` : '<span class="chip type">story</span>'}</td>
        <td class="tc-title">${esc(tc.title)}</td>
        <td class="mono" style="color:var(--text-muted)">${tc.steps.length}</td>
        <td><span class="chev">›</span></td>
      </tr>
      <tr class="case-detail" id="detail-row-${esc(tc.id)}">
        <td colspan="7">
          <div class="reveal ${open ? 'open' : ''}" data-reveal="${esc(tc.id)}">
            <div class="reveal-inner">${caseDetail(tc)}</div>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  return `
    <div class="table-wrap">
      ${head}
      <table class="cases">
        <thead>
          <tr><th>ID</th><th>Priority</th><th>Type</th><th>Traces to</th><th>Title</th><th>Steps</th><th></th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function caseDetail(tc) {
  const pre = tc.preconditions.length
    ? `<ul>${tc.preconditions.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
    : '<p class="hint">None</p>';
  const steps = tc.steps
    .map(
      (st) => `<li><div><div class="step-act">${esc(st.action)}</div>${st.expected ? `<div class="step-exp">${esc(st.expected)}</div>` : ''}</div></li>`,
    )
    .join('');
  const data = tc.testData
    ? `<div><h4>Test data</h4><div class="kv">${Object.entries(tc.testData)
        .map(([k, v]) => `<span class="chip">${esc(k)}=${esc(v)}</span>`)
        .join('')}</div></div>`
    : '';
  const tags = (tc.tags ?? []).length
    ? `<div><h4>Tags</h4><div class="kv">${tc.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div></div>`
    : '';

  return `
    <div class="detail">
      <div class="detail-grid">
        <div><h4>Preconditions</h4>${pre}</div>
        <div><h4>Expected result</h4><p>${esc(tc.expectedResult)}</p></div>
      </div>
      <div><h4>Steps</h4><ol class="steps">${steps}</ol></div>
      ${data || tags ? `<div class="detail-grid">${data}${tags}</div>` : ''}
      <div class="row end">
        <button class="btn sm danger" data-tc-del="${esc(tc.id)}">Delete case</button>
        <button class="btn sm" data-tc-edit="${esc(tc.id)}">Edit case</button>
      </div>
    </div>`;
}

function wireRows() {
  for (const tr of document.querySelectorAll('tr.case-row')) {
    tr.onclick = () => toggleCase(tr.dataset.tc);
  }
  for (const b of document.querySelectorAll('[data-tc-edit]')) {
    b.onclick = (e) => {
      e.stopPropagation();
      openCaseEditor(b.dataset.tcEdit);
    };
  }
  for (const b of document.querySelectorAll('[data-tc-del]')) {
    b.onclick = (e) => {
      e.stopPropagation();
      deleteCase(b.dataset.tcDel);
    };
  }
  const gen = $('#empty-generate');
  if (gen) gen.onclick = () => regenerate(false);
}

function toggleCase(id) {
  state.openCase = state.openCase === id ? null : id;
  for (const row of document.querySelectorAll('tr.case-row')) {
    row.classList.toggle('open', row.dataset.tc === id && state.openCase === id);
  }
  for (const rev of document.querySelectorAll('[data-reveal]')) {
    rev.classList.toggle('open', rev.dataset.reveal === id && state.openCase === id);
  }
}

/* ------------------------------------------------------------------ test docs */
function traceabilityPanel(s) {
  const t = s.documents?.traceability;
  if (!t) return '';
  return `
    <div class="panel">
      <div class="panel-head">
        <h3>Traceability matrix</h3>
        <span class="hint">${t.coveredCriteria}/${t.totalCriteria} criteria · ${t.coveragePercent}% covered</span>
      </div>
      <div class="table-wrap flat">${traceabilityTable(t)}</div>
      ${unmappedNote(t)}
    </div>`;
}

function traceabilityTable(t) {
  if (!t.rows.length) {
    return `<p class="hint" style="padding: var(--s4)">No acceptance criteria were detected in the source.</p>`;
  }
  const rows = t.rows
    .map(
      (r) => `
      <tr>
        <td class="tc-id">${esc(r.acId)}</td>
        <td>${esc(r.criterion)}</td>
        <td>${r.testCaseIds.length ? r.testCaseIds.map((id) => `<span class="chip ac">${esc(id)}</span>`).join(' ') : '<span class="hint">none</span>'}</td>
        <td>${r.types.map((x) => `<span class="chip type">${esc(x)}</span>`).join(' ') || '<span class="hint">-</span>'}</td>
        <td class="mono">${r.caseCount}</td>
        <td>${r.covered ? '<span class="chip ok">covered</span>' : '<span class="chip gap">gap</span>'}</td>
      </tr>`,
    )
    .join('');
  return `
    <table class="cases matrix">
      <thead><tr><th>AC</th><th>Criterion</th><th>Test cases</th><th>Types</th><th>Cases</th><th>Coverage</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function unmappedNote(t) {
  if (!t.unmappedTestCaseIds.length) return '';
  return `<p class="hint" style="padding: 0 var(--s4) var(--s4)">Story-level cases not tied to a criterion: ${t.unmappedTestCaseIds
    .map((id) => `<span class="chip ac">${esc(id)}</span>`)
    .join(' ')}</p>`;
}

function docSection(title, html) {
  return `<section class="doc-section"><h4>${esc(title)}</h4>${html}</section>`;
}

function bulletList(items) {
  return `<ul class="plain">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}

function renderStrategyView(s) {
  const st = s.documents?.strategy;
  if (!st) return '<p class="hint">No strategy available.</p>';
  const levels = `<table class="mini"><thead><tr><th>Level</th><th>Focus</th><th>Cases</th></tr></thead><tbody>${st.levels
    .map((l) => `<tr><td>${esc(l.level)}</td><td>${esc(l.focus)}</td><td class="mono">${l.caseCount}</td></tr>`)
    .join('')}</tbody></table>`;
  const types = `<table class="mini"><thead><tr><th>Type</th><th>Description</th><th>Cases</th></tr></thead><tbody>${st.types
    .map((t) => `<tr><td><span class="chip type">${esc(t.type)}</span></td><td>${esc(t.description)}</td><td class="mono">${t.caseCount}</td></tr>`)
    .join('')}</tbody></table>`;
  const risks = `<table class="mini"><thead><tr><th>Risk</th><th>Impact</th><th>Mitigation</th></tr></thead><tbody>${st.risks
    .map((r) => `<tr><td>${esc(r.risk)}</td><td>${esc(r.impact)}</td><td>${esc(r.mitigation)}</td></tr>`)
    .join('')}</tbody></table>`;
  return `<div class="doc-view">
    ${docSection('Objective', `<p>${esc(st.objective)}</p>`)}
    ${docSection('Scope', bulletList(st.scope))}
    ${docSection('Out of scope', bulletList(st.outOfScope))}
    ${docSection('Test levels', levels)}
    ${docSection('Test types', types)}
    ${docSection('Environments', bulletList(st.environments))}
    ${docSection('Tools', bulletList(st.tools))}
    ${docSection('Entry criteria', bulletList(st.entryCriteria))}
    ${docSection('Exit criteria', bulletList(st.exitCriteria))}
    ${docSection('Risks and mitigations', risks)}
  </div>`;
}

function renderPlanView(s) {
  const p = s.documents?.plan;
  if (!p) return '<p class="hint">No plan available.</p>';
  const schedule = `<table class="mini"><thead><tr><th>Phase</th><th>Focus</th><th>Cases</th></tr></thead><tbody>${p.schedule
    .map((x) => `<tr><td>${esc(x.phase)}</td><td>${esc(x.focus)}</td><td class="mono">${x.caseCount}</td></tr>`)
    .join('')}</tbody></table>`;
  const risks = `<table class="mini"><thead><tr><th>Risk</th><th>Impact</th><th>Mitigation</th></tr></thead><tbody>${p.risks
    .map((r) => `<tr><td>${esc(r.risk)}</td><td>${esc(r.impact)}</td><td>${esc(r.mitigation)}</td></tr>`)
    .join('')}</tbody></table>`;
  const estimate = `<div class="metrics flat"><div class="metric is-accent"><div class="v">${p.estimate.cases}</div><div class="k">cases</div></div><div class="metric"><div class="v">${p.estimate.criteria}</div><div class="k">criteria</div></div><div class="metric"><div class="v">${p.estimate.p0}</div><div class="k">P0 cases</div></div><div class="metric"><div class="v">${p.estimate.coveragePercent}%</div><div class="k">coverage</div></div></div>`;
  return `<div class="doc-view">
    ${docSection('Objective', `<p>${esc(p.objective)}</p>`)}
    ${docSection('Estimate', estimate)}
    ${docSection('Scope', bulletList(p.scope))}
    ${docSection('Approach', bulletList(p.approach))}
    ${docSection('Deliverables', bulletList(p.deliverables))}
    ${docSection('Schedule', schedule)}
    ${docSection('Entry criteria', bulletList(p.entryCriteria))}
    ${docSection('Exit criteria', bulletList(p.exitCriteria))}
    ${docSection('Risks and mitigations', risks)}
  </div>`;
}

function renderTraceabilityView(s) {
  const t = s.documents?.traceability;
  if (!t) return '<p class="hint">No matrix available.</p>';
  return `<div class="doc-view">
    ${docSection('Coverage', `<p>${t.coveredCriteria} of ${t.totalCriteria} acceptance criteria are covered (${t.coveragePercent}%). ${t.totalCases} test cases in total.</p>`)}
    ${docSection('Matrix', `<div class="table-wrap flat">${traceabilityTable(t)}</div>${unmappedNote(t)}`)}
  </div>`;
}

function openDocsViewer() {
  const s = state.current;
  const id = s.id;
  const views = {
    strategy: () => renderStrategyView(s),
    plan: () => renderPlanView(s),
    traceability: () => renderTraceabilityView(s),
  };
  const tabs = [
    ['strategy', 'Test strategy'],
    ['plan', 'Test plan'],
    ['traceability', 'Traceability matrix'],
  ];
  openDrawer(
    `<div><h3>Test documentation</h3><p class="hint">${esc(id)} · generated alongside the test cases</p></div>
     <button class="btn icon ghost" onclick="closeDrawer()" aria-label="Close">×</button>`,
    `<div class="stack">
      <div class="tabs" id="docs-tabs">
        ${tabs.map(([k, label], i) => `<button class="tab ${i === 0 ? 'active' : ''}" data-doc="${k}">${esc(label)}</button>`).join('')}
      </div>
      <div id="docs-body"></div>
    </div>`,
    `<span class="hint">Download this document</span>
     <div class="row" id="docs-export"></div>`,
    () => {
      const links = (kind) => {
        const file = `/api/stories/${encodeURIComponent(id)}/export?format=`;
        const map = EXPORT_MAP[kind];
        const buttons = [
          ['markdown', 'Markdown'],
          ['pdf', 'PDF'],
          ['docx', 'Word'],
          ['csv', 'CSV'],
        ]
          .filter(([fmt]) => map[fmt])
          .map(([fmt, label]) => `<a class="btn sm" href="${file}${map[fmt]}">${label}</a>`)
          .join('');
        $('#docs-export').innerHTML = buttons;
      };

      const show = (key) => {
        for (const t of document.querySelectorAll('#docs-tabs .tab')) {
          t.classList.toggle('active', t.dataset.doc === key);
        }
        $('#docs-body').innerHTML = views[key]();
        links(key);
      };
      for (const t of document.querySelectorAll('#docs-tabs .tab')) {
        t.onclick = () => show(t.dataset.doc);
      }
      show('strategy');
    },
  );
}

/* ------------------------------------------------------------------ export */
const EXPORT_DOCS = [
  { key: 'cases', label: 'Test cases', desc: 'Every case with steps, expected results, and traceability' },
  { key: 'strategy', label: 'Test strategy', desc: 'Levels, types, environments, tools, and risks' },
  { key: 'plan', label: 'Test plan', desc: 'Scope, approach, deliverables, schedule, entry / exit criteria' },
  { key: 'traceability', label: 'Traceability matrix', desc: 'Acceptance criteria mapped to test cases' },
];

const EXPORT_FORMATS = [
  { key: 'markdown', label: 'Markdown', docs: null },
  { key: 'pdf', label: 'PDF', docs: null },
  { key: 'docx', label: 'Word', docs: null },
  { key: 'csv', label: 'CSV', docs: null },
  { key: 'json', label: 'JSON', docs: ['cases'] },
  { key: 'gherkin', label: 'Gherkin', docs: ['cases'] },
];

const EXPORT_MAP = {
  cases: {
    markdown: 'markdown',
    pdf: 'pdf',
    docx: 'docx',
    csv: 'csv',
    json: 'json',
    gherkin: 'gherkin',
    playwright: 'playwright',
    selenium: 'selenium',
  },
  strategy: { markdown: 'strategy', pdf: 'strategy-pdf', docx: 'strategy-docx', csv: 'strategy-csv' },
  plan: { markdown: 'plan', pdf: 'plan-pdf', docx: 'plan-docx', csv: 'plan-csv' },
  traceability: {
    markdown: 'traceability',
    pdf: 'traceability-pdf',
    docx: 'traceability-docx',
    csv: 'traceability-csv',
  },
};

function exportUrl(storyId, docKey, formatKey) {
  const format = EXPORT_MAP[docKey]?.[formatKey];
  if (!format) return null;
  return `/api/stories/${encodeURIComponent(storyId)}/export?format=${format}`;
}

function triggerDownload(url) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function openExportMenu(storyId) {
  const count = state.current?.testCases?.length ?? 0;
  const docs = EXPORT_DOCS.map((d) =>
    d.key === 'cases' ? { ...d, desc: `${count} cases · steps, expected results, traceability` } : d,
  );

  openModal(
    `<div class="stack">
      <div><h3>Export</h3><p class="hint">Choose the documents you need, then a format. Each download is one file per document.</p></div>
      <div>
        <h4 style="margin-bottom: var(--s3)">Documents</h4>
        <ul class="pick-list" id="x-docs">
          ${docs
            .map(
              (d) => `
            <li>
              <label class="pick" data-doc="${d.key}">
                <input type="checkbox" value="${d.key}" checked />
                <div><b>${esc(d.label)}</b><span>${esc(d.desc)}</span></div>
              </label>
            </li>`,
            )
            .join('')}
        </ul>
      </div>
      <div>
        <h4 style="margin-bottom: var(--s3)">Format</h4>
        <div class="pill-row" id="x-formats">
          ${EXPORT_FORMATS.map(
            (f, i) => `
            <label class="pill">
              <input type="radio" name="x-format" value="${f.key}" ${i === 0 ? 'checked' : ''} />
              <span>${esc(f.label)}</span>
            </label>`,
          ).join('')}
        </div>
        <p class="hint" id="x-note" style="margin-top: var(--s3)"></p>
      </div>
      <div>
        <h4 style="margin-bottom: var(--s3)">Automation scaffolds</h4>
        <p class="hint" style="margin-bottom: var(--s3)">Starter files with TODO placeholders — add your real locators and data before running.</p>
        <div class="row">
          <a class="btn sm" href="${exportUrl(storyId, 'cases', 'playwright')}">Playwright (.spec.ts)</a>
          <a class="btn sm" href="${exportUrl(storyId, 'cases', 'selenium')}">Selenium (.java)</a>
        </div>
      </div>
      <div class="row end">
        <button class="btn ghost" onclick="closeModal()">Cancel</button>
        <button class="btn primary" id="x-download">Download</button>
      </div>
    </div>`,
    () => {
      const note = $('#x-note');
      const currentFormat = () => document.querySelector('input[name=x-format]:checked').value;

      const sync = () => {
        const fmt = EXPORT_FORMATS.find((f) => f.key === currentFormat());
        const allowed = fmt.docs;
        for (const label of document.querySelectorAll('#x-docs .pick')) {
          const ok = !allowed || allowed.includes(label.dataset.doc);
          label.classList.toggle('off', !ok);
          label.querySelector('input').disabled = !ok;
        }
        note.textContent = allowed
          ? `${fmt.label} is available for ${allowed.map((k) => docs.find((d) => d.key === k)?.label).join(' and ')} only.`
          : '';
      };

      for (const radio of document.querySelectorAll('input[name=x-format]')) radio.onchange = sync;
      sync();

      $('#x-download').onclick = () => {
        const format = currentFormat();
        const selected = [...document.querySelectorAll('#x-docs input:checked')].map((i) => i.value);
        const urls = selected.map((key) => exportUrl(storyId, key, format)).filter(Boolean);
        if (!urls.length) return toast('Select at least one document for this format', true);
        urls.forEach((url, i) => setTimeout(() => triggerDownload(url), i * 500));
        toast(`Downloading ${urls.length} file${urls.length === 1 ? '' : 's'}…`);
      };
    },
  );
}

function openCodeViewer() {
  const id = state.current.id;
  const cache = {};
  openDrawer(
    `<div><h3>Automation scaffolds</h3><p class="hint">${esc(id)} · starter files, not runnable — replace each TODO with real locators and data</p></div>
     <button class="btn icon ghost" onclick="closeDrawer()" aria-label="Close">×</button>`,
    `<div class="stack">
      <div class="tabs" id="code-tabs">
        <button class="tab active" data-fmt="playwright">Playwright (TS)</button>
        <button class="tab" data-fmt="selenium">Selenium (Java)</button>
      </div>
      <pre class="code" id="code-body">Loading…</pre>
    </div>`,
    `<span class="hint">One test per case, tagged with priority, type, and AC.</span>
     <div class="row">
       <a class="btn" id="code-download" href="#" download>Download file</a>
       <button class="btn primary" id="code-copy">Copy</button>
     </div>`,
    () => {
      const show = async (fmt) => {
        for (const t of document.querySelectorAll('#code-tabs .tab')) {
          t.classList.toggle('active', t.dataset.fmt === fmt);
        }
        $('#code-download').setAttribute(
          'href',
          `/api/stories/${encodeURIComponent(id)}/export?format=${fmt}`,
        );
        if (cache[fmt]) {
          $('#code-body').textContent = cache[fmt];
          return;
        }
        $('#code-body').textContent = 'Loading…';
        try {
          const res = await fetch(`/api/stories/${encodeURIComponent(id)}/export?format=${fmt}`);
          cache[fmt] = await res.text();
          if (document.querySelector('#code-tabs .tab.active')?.dataset.fmt === fmt) {
            $('#code-body').textContent = cache[fmt];
          }
        } catch {
          $('#code-body').textContent = 'Could not load the code.';
        }
      };
      for (const t of document.querySelectorAll('#code-tabs .tab')) {
        t.onclick = () => show(t.dataset.fmt);
      }
      $('#code-copy').onclick = async () => {
        try {
          await navigator.clipboard.writeText($('#code-body').textContent);
          toast('Code copied.');
        } catch {
          toast('Copy is not available in this browser.', true);
        }
      };
      show('playwright');
    },
  );
}

async function regenerate(useLlm) {
  const count = state.current.testCases.length;
  if (count && !confirm(`Regenerate replaces all ${count} cases. Continue?`)) return;
  try {
    state.current = await api(`/api/stories/${state.current.id}/generate`, {
      method: 'POST',
      body: JSON.stringify({ useLlm }),
    });
    await loadStories();
    state.openCase = null;
    renderDetail();
    if (state.current.warning) toast(state.current.warning, true);
    else toast(`${state.current.testCases.length} cases regenerated.`);
  } catch (error) {
    toast(error.message, true);
  }
}

async function deleteStory(id) {
  if (!confirm('Delete this story and all of its cases?')) return;
  try {
    await api(`/api/stories/${id}`, { method: 'DELETE' });
    await loadStories();
    showStart();
    toast('Story deleted.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function deleteCase(tcId) {
  if (!confirm(`Delete ${tcId}?`)) return;
  try {
    await api(`/api/stories/${state.current.id}/testcases/${tcId}`, { method: 'DELETE' });
    await loadStory(state.current.id);
    toast(`${tcId} deleted.`);
  } catch (error) {
    toast(error.message, true);
  }
}

/* ------------------------------------------------------------------ inspector */
function openCaseEditor(tcId) {
  const s = state.current;
  const tc = tcId
    ? s.testCases.find((t) => t.id === tcId)
    : { type: 'positive', priority: 'P1', title: '', acId: '', preconditions: [], steps: [{ action: '', expected: '' }], expectedResult: '', tags: [] };

  const steps = tc.steps
    .map(
      (st) => `
      <div class="step-row">
        <input class="step-action" type="text" placeholder="Action" value="${esc(st.action)}" />
        <input class="step-expected" type="text" placeholder="Expected" value="${esc(st.expected ?? '')}" />
        <button class="btn icon danger" type="button" data-remove-step aria-label="Remove step">×</button>
      </div>`,
    )
    .join('');

  const body = `
    <label class="field"><span>Title</span><input id="e-title" type="text" value="${esc(tc.title)}" /></label>
    <div class="grid-2">
      <label class="field"><span>Type</span><select id="e-type">${TYPES.map((t) => `<option ${t === tc.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field"><span>Priority</span><select id="e-priority">${PRIORITIES.map((p) => `<option ${p === tc.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span>Traces to</span>
      <select id="e-ac">
        <option value="">Not linked</option>
        ${s.acceptanceCriteria.map((ac) => `<option value="${esc(ac.id)}" ${ac.id === tc.acId ? 'selected' : ''}>${esc(ac.id)} · ${esc(ac.text.slice(0, 64))}</option>`).join('')}
      </select>
    </label>
    <label class="field"><span>Preconditions, one per line</span><textarea id="e-pre" rows="3">${esc((tc.preconditions ?? []).join('\n'))}</textarea></label>
    <div class="field"><span></span>
      <div class="hint" style="margin-bottom:var(--s2)">Steps</div>
      <div class="steps-editor" id="steps-editor">${steps}</div>
      <button class="btn sm" type="button" id="add-step" style="margin-top:var(--s2)">Add step</button>
    </div>
    <label class="field"><span>Expected result</span><textarea id="e-exp" rows="2">${esc(tc.expectedResult)}</textarea></label>
    <label class="field"><span>Tags, comma separated</span><input id="e-tags" type="text" value="${esc((tc.tags ?? []).join(', '))}" /></label>`;

  const foot = `
    ${tcId ? `<button class="btn danger" id="drawer-delete">Delete case</button>` : '<span></span>'}
    <div class="row">
      <button class="btn ghost" onclick="closeDrawer()">Cancel</button>
      <button class="btn primary" id="save-case">Save case</button>
    </div>`;

  openDrawer(
    `<div><h3>${tcId ? `Edit ${esc(tcId)}` : 'Add case'}</h3><p class="hint">${esc(state.current.id)}</p></div>
     <button class="btn icon ghost" onclick="closeDrawer()" aria-label="Close">×</button>`,
    body,
    foot,
    () => {
      const editor = $('#steps-editor');
      const wireRemove = () => {
        for (const b of editor.querySelectorAll('[data-remove-step]')) {
          b.onclick = () => b.closest('.step-row').remove();
        }
      };
      wireRemove();
      $('#add-step').onclick = () => {
        const div = document.createElement('div');
        div.className = 'step-row';
        div.innerHTML = `<input class="step-action" type="text" placeholder="Action" /><input class="step-expected" type="text" placeholder="Expected" /><button class="btn icon danger" type="button" data-remove-step aria-label="Remove step">×</button>`;
        editor.appendChild(div);
        wireRemove();
      };
      $('#save-case').onclick = () => saveCase(tcId);
      const del = $('#drawer-delete');
      if (del) del.onclick = () => {
        closeDrawer();
        deleteCase(tcId);
      };
    },
  );
}

async function saveCase(tcId) {
  const steps = Array.from(document.querySelectorAll('.step-row'))
    .map((row) => ({
      action: row.querySelector('.step-action').value.trim(),
      expected: row.querySelector('.step-expected').value.trim() || undefined,
    }))
    .filter((s) => s.action);

  const payload = {
    title: $('#e-title').value.trim() || 'Untitled case',
    type: $('#e-type').value,
    priority: $('#e-priority').value,
    acId: $('#e-ac').value || undefined,
    preconditions: $('#e-pre').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
    steps,
    expectedResult: $('#e-exp').value.trim(),
    tags: $('#e-tags').value.split(',').map((s) => s.trim()).filter(Boolean),
  };

  try {
    if (tcId) {
      await api(`/api/stories/${state.current.id}/testcases/${tcId}`, { method: 'PATCH', body: JSON.stringify(payload) });
    } else {
      await api(`/api/stories/${state.current.id}/testcases`, { method: 'POST', body: JSON.stringify(payload) });
    }
    closeDrawer();
    await loadStory(state.current.id);
    toast(tcId ? `${tcId} updated.` : 'Case added.');
  } catch (error) {
    toast(error.message, true);
  }
}

window.closeModal = closeModal;
window.closeDrawer = closeDrawer;
boot();
