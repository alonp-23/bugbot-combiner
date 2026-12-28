const AutoToggles = {
  auto: 'autoMarkNoiseViewed',
  'auto-agent': 'autoMarkAgentFiles',
};

// The comments that altahq/factory listens to, and the repos where it does.
const FACTORY_REPOS = ['altahq/alta'];
const COMMANDS = [
  {
    name: 'review',
    hint: 'Code reviewer, plus the design reviewer when a UI file changed. Reviews the newest commit, also on a draft. altahq members only.',
  },
  {
    name: 'codey',
    hint: 'Sends work back to Codey, on a pull request that it made. altahq members only.',
    text: 'What must change?',
  },
  {
    name: 'approved',
    hint: "The factory's App approves a yellow commit. Anyone can send it, the author too. It never works on a red one.",
  },
  { name: 'verify', hint: 'The verifier tests the newest commit on a cloud machine, also on a draft.' },
  { name: 'risk', hint: 'The risk reviewer gives the colour again.' },
  {
    name: 'learn',
    hint: 'The learner turns feedback into an automatic check. "Learn" on a review comment above fills this in.',
    text: 'What should it catch next time?',
  },
  { name: 'scan', hint: 'Scans for errors now, and starts at most 1 fix. altahq members only.' },
];
const TABS = [
  { key: 'bots', label: 'Bots' },
  { key: 'humans', label: 'Humans' },
];
const MarkLabels = {
  noise: 'i18n / tests / help-center',
  viewed: 'all files viewed',
  unviewed: 'all files unviewed',
  files: 'listed files',
};

const $ = (id) => document.getElementById(id);
let tabId;
let datasets = {};
let active = 'bots';
let pollTimer;
let agentFiles = [];
let pull = '';
let command = null;

function showMessage(text) {
  $('message').textContent = text;
  $('message').hidden = false;
  $('content').hidden = true;
}

async function send(msg) {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch (_) {
    return null;
  }
}

function renderTabs() {
  $('tabs').replaceChildren(
    ...TABS.map(({ key, label }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab${key === active ? ' active' : ''}`;
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = datasets[key]?.count ?? 0;
      btn.append(label, count);
      btn.addEventListener('click', () => {
        active = key;
        renderTabs();
      });
      return btn;
    }),
  );
  const text = datasets[active]?.text || '';
  renderList(datasets[active]?.items || []);
  $('output').hidden = true;
  $('copy').hidden = !text;
  $('diagnostics').hidden = active !== 'bots';
}

const EmptyMessages = {
  bots: 'No open bot comments on this PR.',
  humans: 'No open review comments from people.',
};

function renderList(items) {
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = EmptyMessages[active];
    $('list').replaceChildren(empty);
    return;
  }
  $('list').replaceChildren(
    ...items.map((item, i) => {
      const details = document.createElement('details');
      details.className = 'item';
      details.open = items.length === 1;

      const summary = document.createElement('summary');
      const title = document.createElement('div');
      title.className = 'item-title';
      title.textContent = `${i + 1}. ${item.title || 'Comment'}`;
      summary.append(title);
      if (item.meta) {
        const meta = document.createElement('div');
        meta.className = 'item-meta';
        meta.textContent = item.meta;
        summary.append(meta);
      }

      const body = document.createElement('div');
      body.className = 'item-body';
      body.textContent = item.body;

      const actions = document.createElement('div');
      actions.className = 'row end';
      if (item.permalink) {
        const open = document.createElement('a');
        open.className = 'btn ghost small';
        open.href = item.permalink;
        open.target = '_blank';
        open.textContent = 'Open';
        actions.append(open);
      }
      if (!$('factory').hidden) {
        const learn = document.createElement('button');
        learn.type = 'button';
        learn.className = 'btn ghost small';
        learn.textContent = 'Learn';
        learn.title = 'Turn this comment into an automatic check with /learn';
        learn.addEventListener('click', () => {
          selectCommand(COMMANDS.find(({ name }) => name === 'learn'), item.quote);
          $('factory').scrollIntoView({ block: 'start' });
        });
        actions.append(learn);
      }
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn small';
      copy.textContent = 'Copy';
      copy.addEventListener('click', () => copyText(item.text, copy));
      actions.append(copy);

      details.append(summary, body, actions);
      return details;
    }),
  );
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    flash(btn, 'Copied!');
  } catch (_) {
    flash(btn, 'Copy failed');
  }
}

function renderMark({ hasDiff, mark }) {
  $('files-hint').hidden = hasDiff;
  $('files-actions').hidden = !hasDiff;
  document.querySelectorAll('[data-mode]').forEach((btn) => (btn.disabled = mark.running));
  if (mark.running) {
    $('mark-status').textContent = `Marking ${MarkLabels[mark.mode]}… (${mark.done} changed)`;
  } else if (mark.result != null) {
    const summary = mark.result
      ? `Marked ${MarkLabels[mark.mode]} — ${mark.result} file(s) changed.`
      : `Nothing to change for ${MarkLabels[mark.mode]}.`;
    $('mark-status').textContent = mark.missing
      ? `${summary} ${mark.missing} listed file(s) weren't found on this page.`
      : summary;
  } else {
    $('mark-status').textContent = '';
  }
  clearTimeout(pollTimer);
  if (mark.running) pollTimer = setTimeout(pollMark, 400);
}

async function pollMark() {
  const state = await send({ type: 'getMarkState' });
  if (state?.onPull) renderMark(state);
}

async function loadAgentList() {
  const list = (await send({ type: 'getAgentList' }))?.agentList;
  if (!list?.files.length) return;
  agentFiles = list.files;
  $('mark-agent').textContent = `Mark ${agentFiles.length} file(s) from the review agent viewed`;
  $('agent-hint').hidden = !list.stale;
  $('agent').hidden = false;
}

// What each "files" button marks: the agent's list, or whatever was pasted.
const FilePayloads = {
  'mark-agent': () => ({ files: agentFiles }),
  'mark-paste': () => ({ text: $('paste').value }),
};

function renderCommands() {
  $('commands').replaceChildren(
    ...COMMANDS.map((cmd) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${cmd === command ? ' active' : ''}`;
      btn.textContent = `/${cmd.name}`;
      btn.title = cmd.hint;
      btn.addEventListener('click', () => selectCommand(cmd));
      return btn;
    }),
  );
}

// Picking a command only shows what it does; nothing is posted until Send.
function selectCommand(cmd, text = '') {
  command = cmd;
  renderCommands();
  $('command-hint').textContent = cmd.hint;
  $('command-text').hidden = !cmd.text;
  $('command-text').required = Boolean(cmd.text);
  $('command-text').placeholder = cmd.text || '';
  $('command-text').value = text;
  $('command-send').textContent = `Comment /${cmd.name}`;
  $('command-status').textContent = '';
  $('command-form').hidden = false;
}

async function sendCommand(event) {
  event.preventDefault();
  // A quoted comment must not notify the people it mentions.
  const text = command.text ? $('command-text').value.trim().replace(/@(?=\w)/g, '@\u200b') : '';
  if (command.text && !text) return;
  const { name } = command;
  const controls = [$('command-send'), $('command-text'), ...$('commands').children];
  controls.forEach((el) => (el.disabled = true));
  $('command-status').textContent = `Posting /${name}…`;
  const res = await chrome.runtime
    .sendMessage({ type: 'sendCommand', pull, body: [`/${name}`, text].filter(Boolean).join(' ') })
    .catch((e) => ({ error: e.message }));
  controls.forEach((el) => (el.disabled = false));
  if (res?.posted) $('command-form').hidden = true;
  $('command-status').textContent = res?.posted ? `Posted /${name} on this PR.` : res?.error || 'Something went wrong.';
}

async function flash(btn, text) {
  const original = btn.textContent;
  btn.textContent = text;
  setTimeout(() => (btn.textContent = original), 1500);
}

let songs = [];

async function loadSongs() {
  const text = await (await fetch(chrome.runtime.getURL('songs.txt'))).text();
  songs = text
    .split('\n')
    .map((line) => line.match(/^\d+\.\s+(.+?)\s+—\s+(.+)$/))
    .filter(Boolean)
    .map(([, title, artist]) => ({ title, artist }));
}

function showRandomSong() {
  if (!songs.length) return;
  const { title, artist } = songs[Math.floor(Math.random() * songs.length)];
  $('song-title').textContent = title;
  $('song-title').title = title;
  $('song-artist').textContent = artist;
  // Drop " - 2011 Remaster"-style suffixes and extra artists so Spotify search finds the track.
  const query = `${title.split(' - ')[0]} ${artist.split(',')[0]}`;
  $('song-play').href = `https://open.spotify.com/search/${encodeURIComponent(query)}`;
  $('song').hidden = false;
}

async function init() {
  $('version').textContent = `v${chrome.runtime.getManifest().version}`;

  $('song-shuffle').addEventListener('click', showRandomSong);
  loadSongs().then(showRandomSong);

  const stored = await chrome.storage.sync.get({ autoMarkNoiseViewed: false, autoMarkAgentFiles: true });
  Object.entries(AutoToggles).forEach(([id, key]) => {
    $(id).checked = Boolean(stored[key]);
    $(id).addEventListener('change', (e) => chrome.storage.sync.set({ [key]: e.target.checked }));
  });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;

  const state = await send({ type: 'getState' });
  if (!state) {
    showMessage(
      tab?.url && !tab.url.startsWith('https://github.com/')
        ? 'Open a GitHub pull request to use this extension.'
        : 'Reload this GitHub page so the extension can attach to it.',
    );
    return;
  }
  if (!state.onPull) {
    showMessage('Open a GitHub pull request to use this extension.');
    return;
  }

  datasets = state.datasets;
  active = TABS.find(({ key }) => datasets[key].count)?.key || 'bots';
  pull = state.pull;
  $('content').hidden = false;
  $('factory').hidden = !FACTORY_REPOS.some((repo) => pull.startsWith(`/${repo}/`));
  renderCommands();
  $('command-form').addEventListener('submit', sendCommand);
  renderTabs();
  renderMark(state);
  if (state.hasDiff) loadAgentList();

  $('copy').addEventListener('click', () => copyText(datasets[active].text, $('copy')));

  $('diagnostics').addEventListener('click', async () => {
    const res = await send({ type: 'diagnostics' });
    if (!res?.diagnostics) return;
    $('output').value = res.diagnostics;
    $('output').hidden = false;
  });

  document.querySelectorAll('[data-mode]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const payload = FilePayloads[btn.id]?.() || {};
      if (btn.id === 'mark-paste' && !payload.text.trim()) return;
      const res = await send({ type: 'mark', mode: btn.dataset.mode, ...payload });
      if (res?.onPull) renderMark(res);
    }),
  );
}

init();
