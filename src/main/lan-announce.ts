import { BrowserWindow } from 'electron'
import dgram from 'node:dgram'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { getSettings } from './settings'

const LAN_PORT = 39888

interface LanPacket {
  tuluo: true
  type: 'announce'
  id: string
  title: string
  body: string
  fromName: string
  deviceId: string
  ts: number
}

let socket: dgram.Socket | null = null
let running = false
const seen = new Set<string>()

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function broadcastAnnouncement(packet: LanPacket): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('lan:announcement', {
        title: packet.title,
        body: packet.body,
        fromName: packet.fromName,
        ts: packet.ts
      })
    }
  }
}

function ensureSocket(): Promise<dgram.Socket> {
  return new Promise((resolve, reject) => {
    if (socket) {
      resolve(socket)
      return
    }
    const next = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    let settled = false
    next.on('error', () => {
      if (!settled) {
        settled = true
        reject(new Error('UDP socket error'))
      }
    })
    next.on('message', (message) => {
      if (message.length > 8192) return
      void handleMessage(message.toString('utf-8'))
    })
    next.bind(LAN_PORT, () => {
      settled = true
      try {
        next.setBroadcast(true)
      } catch {
        // best effort
      }
      socket = next
      resolve(next)
    })
  })
}

async function handleMessage(raw: string): Promise<void> {
  try {
    const data = JSON.parse(raw) as Partial<LanPacket>
    if (!data || data.tuluo !== true || data.type !== 'announce') return
    const settings = await getSettings()
    if (!settings.lanAnnounce) return
    if (data.deviceId && data.deviceId === settings.deviceId) return
    const id = clean(data.id, 80) || `${data.ts ?? 0}`
    if (seen.has(id)) return
    seen.add(id)
    if (seen.size > 500) {
      const first = seen.values().next().value
      if (first) seen.delete(first)
    }
    const packet: LanPacket = {
      tuluo: true,
      type: 'announce',
      id,
      title: clean(data.title, 120),
      body: clean(data.body, 1000),
      fromName: clean(data.fromName, 60) || '局域网同事',
      deviceId: clean(data.deviceId, 80),
      ts: typeof data.ts === 'number' ? data.ts : Date.now()
    }
    if (!packet.title && !packet.body) return
    broadcastAnnouncement(packet)
  } catch {
    // ignore malformed or unrelated UDP packets
  }
}

function broadcastAddresses(): string[] {
  const addresses = new Set<string>(['255.255.255.255'])
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const item of list ?? []) {
        if (item.family !== 'IPv4' || item.internal) continue
        const ip = item.address.split('.').map(Number)
        const mask = item.netmask.split('.').map(Number)
        if (ip.length !== 4 || mask.length !== 4) continue
        const broadcast = ip.map((part, index) => (part & mask[index]) | (~mask[index] & 255))
        if (broadcast.every((part) => Number.isFinite(part))) addresses.add(broadcast.join('.'))
      }
    }
  } catch {
    // fall back to limited broadcast
  }
  return [...addresses]
}

export async function setLanAnnounceEnabled(enabled: boolean): Promise<void> {
  running = enabled
  if (enabled) {
    try {
      await ensureSocket()
    } catch {
      // no network or port unavailable; sending still works with a temporary socket
    }
    return
  }
  if (socket) {
    try {
      socket.close()
    } catch {
      // ignore
    }
    socket = null
  }
}

export async function initLanAnnounce(): Promise<void> {
  const settings = await getSettings()
  if (settings.lanAnnounce) await setLanAnnounceEnabled(true)
}

export async function sendLanAnnouncement(input: { title?: string; body?: string }): Promise<boolean> {
  const title = clean(input?.title, 120)
  const body = clean(input?.body, 1000)
  if (!title && !body) throw new Error('请输入公告标题或内容')
  const settings = await getSettings()
  const hostName = os.hostname() || '图络用户'
  const packet: LanPacket = {
    tuluo: true,
    type: 'announce',
    id: randomUUID(),
    title,
    body,
    fromName: hostName,
    deviceId: settings.deviceId,
    ts: Date.now()
  }
  const payload = Buffer.from(JSON.stringify(packet), 'utf-8')
  let sender: dgram.Socket
  let ephemeral = false
  if (running) {
    try {
      sender = await ensureSocket()
    } catch {
      sender = dgram.createSocket('udp4')
      ephemeral = true
    }
  } else {
    sender = dgram.createSocket('udp4')
    ephemeral = true
  }
  try {
    sender.setBroadcast(true)
  } catch {
    // ignore
  }
  const targets = broadcastAddresses()
  await Promise.all(
    targets.map(
      (address) =>
        new Promise<void>((resolve) => {
          sender.send(payload, 0, payload.length, LAN_PORT, address, () => resolve())
        })
    )
  )
  if (ephemeral) {
    try {
      sender.close()
    } catch {
      // ignore
    }
  }
  return true
}

export async function closeLanAnnounce(): Promise<void> {
  await setLanAnnounceEnabled(false)
}
