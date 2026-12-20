// The encrypted peer-to-peer room behind a Jam, shared by the plugin
// (link.html) and the guest page (index.html).
//
// An invite is "<secret>.<hostId>". The secret encrypts the introduction that
// passes through public relays; hostId is the fingerprint of the host's key,
// so nobody else holding the invite can pass for the host.
import { joinRoom, roles, createUserIdentity, exportUserIdentity, importUserIdentity } from './vendor/nostr/index.mjs'

const APP = 'shared-queue-jam/1'
const MAX_PEOPLE = 12
const INVITE = /^([\w-]{22})\.([\w-]{22})$/

export function parseInvite(text) {
  const m = INVITE.exec(String(text || '').trim().replace(/^.*#/, ''))
  return m ? { secret: m[1], hostId: m[2] } : null
}

export function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// on: { ready({id, invite, key}), join(id), leave(id), message(id, data), error(code) }
export async function openRoom({ invite, key, host }, on) {
  const identity = key ? await importUserIdentity(key) : await createUserIdentity()
  let secret, hostId
  if (host) {
    hostId = identity.userId
    secret = invite ? parseInvite(invite).secret : newSecret()
  } else {
    ({ secret, hostId } = parseInvite(invite))
  }
  const room = joinRoom({
    appId: APP, password: secret, maxUsers: MAX_PEOPLE, identity,
    use: [roles({ admins: [hostId] })],
  }, 'jam-' + hostId)

  // Two channels: everyone may write to the host, only the host to everyone.
  const up = room.makeAction('up')
  const down = room.makeAction('down', { roles: ['admin'] })
  if (host) up.onMessage((data, c) => on.message(c.userId, data))
  else down.onMessage((data, c) => { if (c.userId === hostId) on.message(c.userId, data) })
  room.onUserJoin(({ userId }) => on.join(userId))
  room.onUserLeave(({ userId }) => on.leave(userId))
  room.onError(e => on.error(e.code))

  on.ready({ id: identity.userId, invite: secret + '.' + hostId, key: exportUserIdentity(identity) })
  return {
    hostId,
    send(to, data) {
      const channel = host ? down : up
      return Promise.resolve(channel.send(data, { target: host ? to : hostId })).catch(e => on.error('send', String(e)))
    },
    ban(id) { return room.ban(id, { reason: 'removed' }).catch(() => {}) },
    close() { return room.leave() },
  }
}
