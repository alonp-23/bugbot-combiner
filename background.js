// Shows the PR's open review-comment count on the toolbar icon.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'count' || !sender.tab?.id) return;
  const tabId = sender.tab.id;
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#8957e5' });
  chrome.action.setBadgeText({ tabId, text: msg.count > 0 ? String(msg.count) : '' });
});

// After an update, refresh open PR tabs so they get the new content script.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'update') return;
  const tabs = await chrome.tabs.query({ url: 'https://github.com/*/pull/*' });
  tabs.forEach((tab) => chrome.tabs.reload(tab.id));
});

// Posts a comment on a PR from a background tab, so the page you're reading stays where it is.
// The comment is sent once: when anything is unclear, the tab comes forward instead of trying again.
async function postComment(pull, body) {
  const tab = await chrome.tabs.create({ url: `https://github.com${pull}`, active: false });
  const ask = (msg) => chrome.tabs.sendMessage(tab.id, msg).catch(() => null);
  let ready = null;
  for (let i = 0; i < 60 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 500));
    ready = await ask({ type: 'getMarkState' });
  }
  const result = ready?.onPull
    ? await ask({ type: 'postComment', body })
    : { error: "GitHub didn't open the pull request." };
  if (result?.posted) {
    chrome.tabs.remove(tab.id);
    return { posted: true };
  }
  const error = result?.error || "GitHub didn't confirm the comment. Check the page before you send it again.";
  await ask({ type: 'showNotice', text: `/${body.slice(1).split(' ')[0]}: ${error}` });
  chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  return { error };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'sendCommand') return;
  postComment(msg.pull, msg.body).then(sendResponse, (e) => sendResponse({ error: e.message }));
  return true;
});
