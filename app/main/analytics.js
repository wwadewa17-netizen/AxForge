'use strict';
// app/main/analytics.js - anonymous "the app was opened" ping.
// Sends only a random install id (made once on this PC) and the app version. Nothing personal.
// Turn off by setting  "analytics": false  in settings.json, or leave "statsServer" empty in app/package.json.
const { app, net } = require('electron');
const crypto = require('crypto');
const settings = require('./settings');

function ping() {
  try {
    const base = String(require('../package.json').statsServer || '').replace(/\/+$/, '');
    if (!base) return;
    const s = settings.get();
    if (s.analytics === false) return;
    let id = s.installId;
    if (!id || !/^[a-f0-9-]{16,40}$/i.test(id)) { id = crypto.randomUUID(); settings.set({ installId: id }); }
    net.fetch(base + '/api/hit?t=app&id=' + id + '&v=' + encodeURIComponent(app.getVersion()), { method: 'POST' }).catch(() => {});
  } catch (e) { /* never break the app */ }
}

module.exports = { ping };
