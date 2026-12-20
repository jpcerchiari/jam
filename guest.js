// A Jam guest in a browser. Follows the same messages as backend/jam.py.
import { openRoom, parseInvite } from './room.js'

const WORDS = {
  en: { title: 'Join the Jam', about: 'Pick songs together with your friends. You need no account.', name: 'Your name', join: 'Ask to join',
    privacy: 'Your browser connects directly to the host, encrypted. People in the Jam can see your IP address.',
    bad: 'This invite is incomplete. Ask for the link again.', opening: 'Connecting…', asking: 'Waiting for the host to let you in…',
    slow: 'Still no connection. The host’s Jam must be open, and some networks block direct connections.',
    lost: 'The host lost connection. Waiting for them to return…', ended: 'The Jam has ended.', removed: 'The host did not let you in, or removed you.',
    full: 'This Jam is full.', failed: 'The connection could not start in this browser.', listen: 'Listen here', silent: 'Stop listening here',
    tap: 'Press play on the video to start the sound.', nomatch: 'This song was not found on YouTube.', refused: 'YouTube does not allow this song here.', open: 'Open it in YouTube Music',
    hint: 'Search for a song', search: 'Search', none: 'Nothing found', added: 'Added to the queue', people: 'In the Jam', host: 'Host', you: 'You', web: 'In the browser',
    leave: 'Leave the Jam', nothing: 'Nothing playing', add: 'Add to the queue', remove: 'Remove from the queue', previous: 'Previous', next: 'Next', play: 'Play', pause: 'Pause', seek: 'Position',
    queue: n => n === 1 ? '1 song up next' : n + ' songs up next', denied: 'The host has not allowed that', ad: 'An ad is playing for the host. Try again when it ends.', no: 'That did not work' },
  pt: { title: 'Entrar no Jam', about: 'Escolha músicas junto com seus amigos. Não precisa de conta.', name: 'Seu nome', join: 'Pedir para entrar',
    privacy: 'Seu navegador se conecta direto ao anfitrião, com criptografia. Quem está no Jam pode ver seu endereço IP.',
    bad: 'Este convite está incompleto. Peça o link de novo.', opening: 'Conectando…', asking: 'Esperando o anfitrião deixar você entrar…',
    slow: 'Ainda sem conexão. O anfitrião precisa estar com o Jam aberto, e algumas redes bloqueiam conexões diretas.',
    lost: 'O anfitrião perdeu a conexão. Esperando ele voltar…', ended: 'O Jam acabou.', removed: 'O anfitrião não deixou você entrar, ou removeu você.',
    full: 'Este Jam está cheio.', failed: 'Não foi possível iniciar a conexão neste navegador.', listen: 'Ouvir aqui', silent: 'Parar de ouvir aqui',
    tap: 'Aperte o play no vídeo para o som começar.', nomatch: 'Esta música não foi encontrada no YouTube.', refused: 'O YouTube não permite tocar esta música aqui.', open: 'Abrir no YouTube Music',
    hint: 'Buscar uma música', search: 'Buscar', none: 'Nada encontrado', added: 'Adicionada à fila', people: 'No Jam', host: 'Anfitrião', you: 'Você', web: 'Pelo navegador',
    leave: 'Sair do Jam', nothing: 'Nada tocando', add: 'Adicionar à fila', remove: 'Tirar da fila', previous: 'Anterior', next: 'Próxima', play: 'Tocar', pause: 'Pausar', seek: 'Posição',
    queue: n => n === 1 ? '1 música a seguir' : n + ' músicas a seguir', denied: 'O anfitrião não liberou isso', ad: 'Está tocando um anúncio para o anfitrião. Tente de novo quando acabar.', no: 'Não deu certo' },
}
const lang = navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
const t = WORDS[lang]
const $ = id => document.getElementById(id)
document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t]
$('query').placeholder = t.hint
$('query').setAttribute('aria-label', t.hint)
for (const id of ['previous', 'next', 'seek']) $(id).setAttribute('aria-label', t[id])

let room = null, me = '', view = null, offset = 0, rtt = Infinity, inside = false, slow = 0
const store = { get: k => { try { return sessionStorage.getItem(k) || '' } catch { return '' } }, set: (k, v) => { try { sessionStorage.setItem(k, v) } catch {} } }
// The invite is a secret, and YouTube's player reports the page's address: take it out of there first.
const address = location.hash.length > 1 ? location.hash : store.get('invite')
store.set('invite', address)
history.replaceState(null, '', location.pathname)
addEventListener('hashchange', () => location.reload())
const invite = parseInvite(address)
$('name').value = store.get('name')
$('enter').hidden = !invite
$('status').textContent = invite ? '' : t.bad

// Everything from the host is checked before use; text only ever goes to textContent.
const word = v => (typeof v === 'string' ? v : '').slice(0, 300)
const num = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0)
const ART = /^https:\/\/(i\.scdn\.co|[a-z0-9-]+\.spotifycdn\.com|[a-z0-9-]+\.googleusercontent\.com|i\.ytimg\.com)\/[\w/.=-]+$/
const URI = /^(spotify:(track|episode):[A-Za-z0-9]{22}|yt:video:[\w-]{11})$/
function track(x) {
  if (!x || typeof x !== 'object' || !URI.test(x.uri)) return null
  return { uri: x.uri, alt: URI.test(x.alt) ? x.alt : '', key: num(x.key, 2 ** 40), name: word(x.name), by: word(x.by).slice(0, 40),
    artists: (Array.isArray(x.artists) ? x.artists : []).slice(0, 8).map(word), duration_ms: num(x.duration_ms, 864e5), art: ART.test(x.art) ? x.art : '' }
}
const list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max)
const send = data => { if (room) room.send('', data) }

$('enter').addEventListener('submit', async e => {
  e.preventDefault()
  const name = $('name').value.trim()
  if (!name || room) return
  store.set('name', name)
  $('enter').querySelector('button').disabled = true
  $('status').textContent = t.opening
  slow = setTimeout(() => { $('status').textContent = t.slow }, 45000)
  try {
    room = await openRoom({ invite: address, key: store.get('key-' + invite.hostId), host: false }, {
      ready: i => { me = i.id; store.set('key-' + invite.hostId, i.key) },
      join: id => {
        if (id !== invite.hostId) return
        clearTimeout(slow)
        if (!inside) $('status').textContent = t.asking
        // openRoom may still be returning: say hello once there is a room.
        const hello = () => (room ? send({ t: 'hello', name, kind: 'web' }) : setTimeout(hello, 50))
        hello()
      },
      leave: id => { if (id === invite.hostId && inside) { $('lost').hidden = false; view && (view.playing = false); sync() } },
      message: (_, m) => { if (m && typeof m === 'object') heard(m) },
      error: code => { if (code === 'banned') over(t.removed); else if (code === 'room-full') over(t.full); else if (code === 'peer-connect-failed' && !inside) $('status').textContent = t.slow },
    })
  } catch { over(t.failed) }
})

function over(text) {
  clearTimeout(slow)
  inside = false; view = null
  stopSound()
  if (room) room.close()
  room = null
  $('room').hidden = true; $('door').hidden = false
  $('enter').querySelector('button').disabled = false
  $('status').textContent = text
}

function heard(m) {
  if (m.t === 'welcome') {
    inside = true
    $('door').hidden = true; $('room').hidden = false; $('lost').hidden = true
    ping()
  } else if (m.t === 'pong') {
    const now = Date.now(), trip = now - num(m.c, 2 ** 53)
    if (trip >= 0 && trip <= rtt * 1.5) { rtt = Math.max(1, trip); offset = num(m.h, 2 ** 53) + trip / 2 - now }
  } else if (m.t === 'state' && inside) {
    view = { track: track(m.track), playing: m.playing === true, pos: num(m.pos, 864e5), at: num(m.at, 2 ** 53), control: m.control === true,
      queue: list(m.queue, 60).map(track).filter(Boolean), total: num(m.total, 1e5), people: list(m.people, 12).filter(p => p && typeof p === 'object') }
    $('lost').hidden = true
    draw(); sync()
  } else if (m.t === 'found') {
    const found = list(m.tracks, 20).map(track).filter(Boolean)
    $('results').replaceChildren(...found.map(x => row(x, '+', t.add, () => { send({ t: 'add', track: x }); toast(t.added) })))
    if (!found.length) toast(t.none)
  } else if (m.t === 'resolved') {
    known.set(m.uri, /^yt:video:[\w-]{11}$/.test(m.yt) ? m.yt.slice(9) : '')
    sync()
  } else if (m.t === 'no') toast(m.code === 'jam_denied' ? t.denied : m.code === 'ad' ? t.ad : t.no)
  else if (m.t === 'end') over(t.ended)
  else if (m.t === 'removed') over(t.removed)
}
const ping = () => inside && send({ t: 'ping', c: Date.now() })
setInterval(ping, 20000)

function position() {
  if (!view || !view.track) return 0
  const run = view.playing ? Math.max(0, Date.now() + offset - view.at) : 0
  return Math.min(view.pos + run, view.track.duration_ms || Infinity)
}

// -- drawing --------------------------------------------------------------
const clock = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }
let toasting = 0
function toast(text) { $('toast').textContent = text; $('toast').className = 'on'; clearTimeout(toasting); toasting = setTimeout(() => { $('toast').className = '' }, 3000) }
function row(x, sign, label, act) {
  const li = document.createElement('li'), box = document.createElement('div'), b = document.createElement('b'), small = document.createElement('small')
  if (x.art !== undefined) { const img = document.createElement('img'); img.alt = ''; if (x.art) img.src = x.art; li.append(img) }
  b.textContent = x.name || '—'
  small.textContent = [x.artists ? x.artists.join(', ') : x.detail, x.by].filter(Boolean).join('  ·  ')
  box.append(b, small); li.append(box)
  if (act) { const go = document.createElement('button'); go.textContent = sign; go.setAttribute('aria-label', label); go.onclick = act; li.append(go) }
  return li
}
function draw() {
  const x = view.track
  $('title').textContent = x ? x.name : t.nothing
  $('artist').textContent = x ? x.artists.join(', ') : ''
  const big = x ? x.art.replace(/=w\d+-h\d+/, '=w544-h544').replace('00004851', '0000b273') : ''
  if ($('cover').getAttribute('src') !== big && big) $('cover').src = big
  $('cover').hidden = !big
  $('shape').setAttribute('d', view.playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4v16l13-8z')
  $('toggle').setAttribute('aria-label', view.playing ? t.pause : t.play)
  for (const id of ['previous', 'toggle', 'next', 'seek']) $(id).disabled = !view.control || !x
  $('seek').max = x ? x.duration_ms : 1
  $('length').textContent = x ? clock(x.duration_ms) : ''
  $('count').textContent = t.queue(view.total)
  const name = $('name').value.trim()
  $('queue').replaceChildren(...view.queue.map(q => row(q, '×', t.remove, view.control || q.by === name ? () => send({ t: 'queue_remove', key: q.key }) : null)))
  $('people').replaceChildren(...view.people.map(p => row({ name: word(p.name).slice(0, 40), detail: p.host === true ? t.host : p.id === me ? t.you : p.kind === 'web' ? t.web : '' })))
}
let dragging = false
setInterval(() => {
  if (!view) return
  if (!dragging) $('seek').value = position()
  $('elapsed').textContent = clock(dragging ? +$('seek').value : position())
  sync()
}, 1000)
$('seek').addEventListener('input', () => { dragging = true })
$('seek').addEventListener('change', () => { dragging = false; send({ t: 'seek', ms: +$('seek').value }) })
$('toggle').onclick = () => send({ t: 'toggle', playing: view.playing })
$('next').onclick = () => send({ t: 'next' })
$('previous').onclick = () => send({ t: 'previous' })
$('find').addEventListener('submit', e => { e.preventDefault(); const q = $('query').value.trim(); if (q) send({ t: 'search', q }); else $('results').replaceChildren() })
$('leave').onclick = () => { send({ t: 'bye' }); setTimeout(() => over(''), 200) }

// -- sound: YouTube's own player, in sight, ads and all ---------------------
const known = new Map()   // uri -> video id, or '' when there is none
let player = null, ready = false, wanted = false, loaded = '', refused = '', sought = 0

$('listen').onclick = () => {
  if (wanted) return stopSound()
  wanted = true
  $('listen').textContent = t.silent
  $('player').hidden = false
  if (window.YT && window.YT.Player) return sync()
  window.onYouTubeIframeAPIReady = sync
  const s = document.createElement('script')
  s.src = 'https://www.youtube.com/iframe_api'
  document.head.append(s)
}
function make(video, seconds) {  // the API refuses to start without a video
  player = new window.YT.Player('video', { videoId: video, playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(seconds), origin: location.origin }, events: {
    onReady: () => { ready = true; sync() },
    onStateChange: () => setTimeout(sync, 200),
    onError: () => { refused = loaded; sync() },
  } })
}
function stopSound() {
  wanted = false
  if (ready) player.stopVideo()
  loaded = ''
  $('player').hidden = true
  $('heard').hidden = true
  $('listen').textContent = t.listen
}
function say(text, video) {
  $('heard').hidden = !text
  $('heard').textContent = text
  if (video) {
    const a = document.createElement('a')
    a.href = 'https://music.youtube.com/watch?v=' + video; a.target = '_blank'; a.rel = 'noopener'; a.textContent = t.open
    $('heard').append(' ', a)
  }
}
function sync() {
  if (!wanted || !view || !window.YT || !window.YT.Player || (player && !ready)) return
  const x = view.track
  if (!x) { if (loaded && player) player.pauseVideo(); return }
  let video = [x.uri, x.alt].find(u => u.startsWith('yt:'))
  video = video ? video.slice(9) : known.get(x.uri)
  if (video === undefined) { known.set(x.uri, null); send({ t: 'resolve', track: x }); setTimeout(() => { if (known.get(x.uri) === null) known.delete(x.uri) }, 15000) }
  if (!video) { if (loaded) { player.pauseVideo(); loaded = '' } return say(video === '' ? t.nomatch : '') }
  if (refused === video) return say(t.refused, video)
  say('')
  const pos = position(), state = player ? player.getPlayerState() : -1, now = Date.now()
  if (loaded !== video) {
    if (!view.playing) return player && player.pauseVideo()
    loaded = video; sought = now
    if (!player) return make(video, pos / 1000)
    return player.loadVideoById(video, pos / 1000)
  }
  if (!view.playing) { if (state === 1 || state === 3) player.pauseVideo(); return }
  if (state === 2 || state === 5) return player.playVideo()
  if (state === -1 && now - sought > 4000) {  // some browsers want the click on the video itself
    say(t.tap, video)
    return player.playVideo()
  }
  if (state === 1 && now - sought > 8000 && Math.abs(player.getCurrentTime() * 1000 - pos) > 1200 && pos < player.getDuration() * 1000 - 1500) {
    sought = now
    player.seekTo(pos / 1000 + 0.3, true)
  }
}
