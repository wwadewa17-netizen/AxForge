'use strict';
// Self-test: node test.js  (starts the server on a random port and simulates players)
const WebSocket = require('./vendor/ws');
const { server } = require('./server');
const assert = require('assert');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function client(port, name) {
  return new Promise((res) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port); const c = { ws, log: [] };
    ws.on('message', (d) => { const m = JSON.parse(d); c.log.push(m); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } });
    c.send = (o) => ws.send(JSON.stringify(o));
    c.last = (t) => [...c.log].reverse().find((m) => m.t === t);
  });
}
(async () => {
  await new Promise((r) => server.listen(0, r)); const port = server.address().port;
  const ali = await client(port, 'Ali'), bob = await client(port, 'Bob'), sara = await client(port, 'Sara'), dan = await client(port, 'Dan');

  /* --- public room in Fortnite, private room in Rocket League --- */
  ali.send({ t: 'create', game: 'fortnite', name: 'Squad Chill', max: 3 }); await wait(80);
  const pub = ali.last('joined').room;
  assert.strictEqual(pub.private, false); assert.strictEqual(pub.max, 3);
  bob.send({ t: 'create', game: 'rocketleague', name: 'Secret Club', max: 4, private: true, code: 'ab-12 cd' }); await wait(80);
  const priv = bob.last('joined').room;
  assert.strictEqual(priv.code, 'AB12CD', 'code is normalised and shown to the owner');

  /* --- lists are per game --- */
  dan.send({ t: 'watch', game: 'fortnite' }); await wait(80);
  assert.strictEqual(dan.last('rooms').rooms.length, 1);
  dan.send({ t: 'watch', game: 'rocketleague' }); await wait(80);
  const rl = dan.last('rooms').rooms;
  assert.strictEqual(rl.length, 1); assert.strictEqual(rl[0].private, true); assert(!rl[0].code, 'code never leaks into the list');

  /* --- private rooms need the right code --- */
  dan.send({ t: 'join', room: priv.id }); await wait(60);
  assert.strictEqual(dan.last('error').code, 'need_code');
  dan.send({ t: 'join', room: priv.id, code: 'WRONG1' }); await wait(60);
  assert.strictEqual(dan.last('error').code, 'bad_code');
  dan.send({ t: 'join', room: priv.id, code: 'ab12cd' }); await wait(80);
  assert.strictEqual(dan.last('joined').room.id, priv.id, 'right code gets in');
  assert(bob.last('peer-joined'), 'owner notified');
  sara.send({ t: 'join', game: 'rocketleague', code: 'AB12CD' }); await wait(80);
  assert.strictEqual(sara.last('joined').room.id, priv.id, 'join by code works');
  sara.send({ t: 'leave' }); await wait(60);

  /* --- code rules --- */
  sara.send({ t: 'create', game: 'rocketleague', name: 'x', private: true, code: 'AB12CD' }); await wait(60);
  assert.strictEqual(sara.last('error').code, 'code_taken');
  sara.send({ t: 'create', game: 'rocketleague', name: 'x', private: true, code: 'ab' }); await wait(60);
  assert.strictEqual(sara.last('error').code, 'bad_code_format');

  /* --- public rooms: free entry, capacity --- */
  bob.send({ t: 'leave' }); await wait(60); dan.send({ t: 'leave' }); await wait(60);
  bob.send({ t: 'join', room: pub.id }); await wait(80);
  assert.strictEqual(bob.last('joined').room.id, pub.id, 'public room needs no code');
  dan.send({ t: 'join', room: pub.id }); await wait(80);
  sara.send({ t: 'join', room: pub.id }); await wait(80);
  assert.strictEqual(sara.last('error').code, 'room_full', 'size limit enforced');

  /* --- mute state is shared --- */
  bob.send({ t: 'state', state: { muted: true } }); await wait(60);
  assert.strictEqual(ali.last('peer-state').state.muted, true);

  /* --- signaling only inside the same room --- */
  bob.send({ t: 'signal', to: ali.id, data: { sdp: 'x' } }); await wait(60);
  assert(ali.last('signal'), 'signal relayed to a room member');
  bob.send({ t: 'signal', to: sara.id, data: { sdp: 'x' } }); await wait(60);
  assert(!sara.last('signal'), 'no signaling to outsiders');

  /* --- kick: owner only --- */
  bob.send({ t: 'kick', id: dan.id }); await wait(60);
  assert(!dan.last('kicked'), 'non-owner cannot kick');
  ali.send({ t: 'kick', id: dan.id }); await wait(80);
  assert(dan.last('kicked'), 'owner can kick');
  dan.send({ t: 'join', room: pub.id }); await wait(60);
  assert.strictEqual(dan.last('error').code, 'banned');

  /* --- owner leaves -> ownership moves; empty room disappears --- */
  ali.send({ t: 'leave' }); await wait(80);
  assert.strictEqual(bob.last('peer-left').owner, bob.id);
  bob.send({ t: 'leave' }); await wait(1500);
  const st = dan.last('stats').stats;
  assert.strictEqual((st.g.fortnite || { r: 0 }).r, 0, 'empty room removed');

  /* --- ping / version --- */
  ali.send({ t: 'ping', ts: 42 }); await wait(60);
  assert.strictEqual(ali.last('pong').ts, 42, 'ping answered');
  assert(ali.log[0].v && ali.log[0].ice.length, 'welcome carries version + ICE list');

  console.log('✔ all voice server tests passed');
  process.exit(0);
})().catch((e) => { console.error('✘', e); process.exit(1); });
