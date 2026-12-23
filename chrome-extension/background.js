/**
 * BTCFi Chrome Extension — Background Service Worker
 * Updates BTC price badge, whale alerts, and context menu.
 */

const DEFAULT_API = 'https://btcfi.aiindigo.com';

async function getApiUrl() {
  const { apiUrl } = await chrome.storage.sync.get({ apiUrl: DEFAULT_API });
  return apiUrl || DEFAULT_API;
}

// ============ BADGE (PRICE) ============

async function updateBadge() {
  try {
    const api = await getApiUrl();
    const res = await fetch(`${api}/api/v1/fees`);
    const data = await res.json();
    const price = data?.price?.btcUsd;
    if (!price) throw new Error('no price'); // the badge shows ... and not 0
    const text = price >= 100000
      ? `${Math.round(price / 1000)}K`
      : price >= 10000
        ? `${(price / 1000).toFixed(1)}K`
        : String(Math.round(price));
    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color: '#f7931a' });
  } catch {
    chrome.action.setBadgeText({ text: '...' });
  }
}

// ============ WHALE ALERTS ============

const seenWhales = new Set(); // the API gives no time for a transaction, so remember which ones were shown

async function checkWhales() {
  try {
    const settings = await chrome.storage.sync.get({ whaleAlerts: true, whaleThreshold: 50 });
    if (!settings.whaleAlerts) return;

    const api = await getApiUrl();
    const res = await fetch(`${api}/api/v1/intelligence/whales`);
    const data = await res.json();
    const whales = data?.data?.transactions || [];

    for (const whale of whales.slice(0, 3)) {
      const btc = parseFloat(whale.totalValueBtc || '0');
      if (btc < settings.whaleThreshold) continue;
      if (seenWhales.has(whale.txid)) continue;
      seenWhales.add(whale.txid);

      chrome.notifications.create(`whale-${whale.txid?.slice(0, 8)}`, {
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: `🐋 ${whale.totalValueBtc} BTC`,
        message: `$${parseFloat(whale.totalValueUsd || '0').toLocaleString()} · ${whale.patternText || ''} · Fee: ${whale.feeRate}`,
      });
    }
  } catch { /* silent */ }
}

// ============ CONTEXT MENU ============

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'btcfi-lookup',
    title: 'Look up on BTCFi',
    contexts: ['selection'],
  });
  updateBadge();
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'btcfi-lookup' && info.selectionText) {
    const text = info.selectionText.trim();
    // BTC address check
    if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(text)) {
      getApiUrl().then(api => chrome.tabs.create({ url: `${api}/safe?addr=${encodeURIComponent(text)}` })).catch(() => {});
    } else if (/^[a-fA-F0-9]{64}$/.test(text)) {
      getApiUrl().then(api => chrome.tabs.create({ url: `${api}/dashboard/address?txid=${encodeURIComponent(text)}` })).catch(() => {});
    } else {
      getApiUrl().then(api => chrome.tabs.create({ url: `${api}/dashboard/address` })).catch(() => {});
    }
  }
});

// ============ ADDRESS CHECK (asked by content.js) ============
// A page may not read our API from its own address, only the extension may. So the check failed on every page (2026-12-24)
chrome.runtime.onMessage.addListener((msg, _sender, answer) => {
  if (msg?.type !== 'check' || !/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(msg.addr)) return false;
  getApiUrl().then(api => fetch(`${api}/api/v1/safe?addr=${encodeURIComponent(msg.addr)}`)).then(async r => answer({ status: r.status, data: r.ok ? (await r.json()).data : null })).catch(() => answer({ status: 0, data: null }));
  return true;
});

// ============ ALARMS ============

chrome.alarms.create('update-badge', { periodInMinutes: 1 });
chrome.alarms.create('check-whales', { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'update-badge') updateBadge();
  if (alarm.name === 'check-whales') checkWhales();
});

// Initial update
updateBadge();
