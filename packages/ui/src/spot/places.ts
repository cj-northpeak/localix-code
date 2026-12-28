/**
 * What an app or a site is for, by its id or its host: the same empty field asks for a reply in a
 * chat and for a command in a terminal. An app that is not here is no failure: its place is then
 * read off its controls (`kind-of.ts`).
 */
import type { Spot } from './spot.ts'

export const PLACES = [
  'mail',
  'chat',
  /** Where a person writes to an assistant. */
  'agent',
  'thread',
  'code',
  'review',
  'terminal',
  'files',
  'calendar',
  'tasks',
  'notes',
  'document',
  'sheet',
  'slides',
  'design',
  'reader',
  'pictures',
  'media',
  'map',
  'contacts',
  'settings',
  'shop',
  'browser',
  'secrets',
] as const
export type Place = (typeof PLACES)[number]

/** The apps, by the id their system knows them by. */
const APPS: { readonly [P in Place]?: readonly string[] } = {
  mail: ['com.apple.mail', 'com.microsoft.Outlook', 'com.readdle.SparkDesktop'],
  chat: [
    'com.apple.MobileSMS',
    'ru.keepcoder.Telegram',
    'org.telegram.desktop',
    'com.tinyspeck.slackmacgap',
    'com.hnc.Discord',
    'net.whatsapp.WhatsApp',
    'com.microsoft.teams2',
    'org.whispersystems.signal-desktop',
    'com.viber.osx',
    'us.zoom.xos',
    'com.apple.FaceTime',
  ],
  agent: [
    'ai.localix.code',
    'com.anthropic.claudefordesktop',
    'com.openai.chat',
    'com.openai.codex',
  ],
  code: [
    'com.apple.ScriptEditor2',
    'com.microsoft.VSCode',
    'com.todesktop.230313mzl4w4u92',
    'com.apple.dt.Xcode',
    'dev.zed.Zed',
    'com.sublimetext.4',
    'com.jetbrains.*',
    'com.google.android.studio',
  ],
  terminal: [
    'com.apple.Terminal',
    'com.apple.Console',
    'com.googlecode.iterm2',
    'com.mitchellh.ghostty',
    'net.kovidgoyal.kitty',
    'org.alacritty',
    'com.github.wez.wezterm',
    'dev.warp.Warp-Stable',
    'co.zeit.hyper',
  ],
  files: ['com.apple.finder', 'com.binarynights.ForkLift', 'com.cocoatech.PathFinder'],
  calendar: ['com.apple.iCal', 'com.flexibits.fantastical2.mac', 'com.cron.electron'],
  tasks: [
    'com.apple.reminders',
    'com.culturedcode.ThingsMac',
    'com.todoist.mac.Todoist',
    'com.linear',
    'com.omnigroup.OmniFocus4',
  ],
  notes: [
    'com.apple.Notes',
    'com.apple.Stickies',
    'com.apple.journal',
    'md.obsidian',
    'notion.id',
    'net.shinyfrog.bear',
  ],
  document: ['com.apple.TextEdit', 'com.apple.iWork.Pages', 'com.microsoft.Word'],
  sheet: ['com.apple.iWork.Numbers', 'com.microsoft.Excel'],
  slides: ['com.apple.iWork.Keynote', 'com.microsoft.Powerpoint'],
  design: [
    'com.figma.Desktop',
    'com.apple.freeform',
    'com.bohemiancoding.sketch3',
    'com.adobe.Photoshop',
    'com.adobe.illustrator',
    'org.blenderfoundation.blender',
  ],
  reader: [
    'com.apple.Preview',
    'com.apple.news',
    'com.apple.Dictionary',
    'com.apple.iBooksX',
    'com.adobe.Reader',
    'net.sourceforge.skim-app.skim',
  ],
  pictures: ['com.apple.Photos'],
  media: [
    'com.apple.Music',
    'com.apple.podcasts',
    'com.apple.TV',
    'com.apple.QuickTimePlayerX',
    'com.spotify.client',
    'org.videolan.vlc',
  ],
  map: ['com.apple.Maps'],
  contacts: ['com.apple.AddressBook'],
  settings: ['com.apple.systempreferences'],
  shop: ['com.apple.AppStore'],
  browser: [
    'com.apple.Safari',
    'com.google.Chrome',
    'company.thebrowser.Browser',
    'company.thebrowser.dia',
    'com.microsoft.edgemac',
    'org.mozilla.firefox',
    'com.brave.Browser',
    'com.operasoftware.Opera',
    'com.vivaldi.Vivaldi',
  ],
  secrets: [
    'com.1password.1password',
    'com.agilebits.onepassword7',
    'com.bitwarden.desktop',
    'com.apple.Passwords',
    'com.apple.keychainaccess',
    'org.keepassxc.keepassxc',
  ],
}

/** The sites, by the end of their host and the start of the path where one host has several. */
const SITES: readonly (readonly [site: string, place: Place])[] = [
  ['docs.google.com/document', 'document'],
  ['docs.google.com/spreadsheets', 'sheet'],
  ['docs.google.com/presentation', 'slides'],
  ['docs.google.com/forms', 'browser'],
  ['mail.google.com', 'mail'],
  ['outlook.live.com', 'mail'],
  ['outlook.office.com', 'mail'],
  ['calendar.google.com', 'calendar'],
  ['drive.google.com', 'files'],
  ['google.com/maps', 'map'],
  ['maps.google.com', 'map'],
  ['openstreetmap.org', 'map'],
  ['web.telegram.org', 'chat'],
  ['web.whatsapp.com', 'chat'],
  ['app.slack.com', 'chat'],
  ['discord.com', 'chat'],
  ['teams.microsoft.com', 'chat'],
  ['linkedin.com/messaging', 'chat'],
  ['x.com/messages', 'chat'],
  ['claude.ai', 'agent'],
  ['chatgpt.com', 'agent'],
  ['gemini.google.com', 'agent'],
  ['x.com', 'thread'],
  ['reddit.com', 'thread'],
  ['news.ycombinator.com', 'thread'],
  ['linkedin.com', 'thread'],
  ['facebook.com', 'thread'],
  ['stackoverflow.com', 'thread'],
  ['producthunt.com', 'thread'],
  ['habr.com', 'thread'],
  ['github.com', 'review'],
  ['gitlab.com', 'review'],
  ['linear.app', 'tasks'],
  ['atlassian.net', 'tasks'],
  ['trello.com', 'tasks'],
  ['notion.so', 'notes'],
  ['figma.com', 'design'],
  ['canva.com', 'design'],
  ['youtube.com', 'media'],
  ['vimeo.com', 'media'],
  ['amazon.com', 'shop'],
  ['ebay.com', 'shop'],
]

const PLACE_OF_APP = new Map(
  Object.entries(APPS).flatMap(([place, ids]) => ids.map((id) => [id, place as Place] as const)),
)

function placeOfApp(id: string): Place | null {
  const known = PLACE_OF_APP.get(id)
  if (known !== undefined) return known
  // A maker's whole family is named once, by a star at its end.
  for (const [each, place] of PLACE_OF_APP)
    if (each.endsWith('*') && id.startsWith(each.slice(0, -1))) return place
  return null
}

/** The system's own settings, where any change is the person's to allow. */
export const isSettings = (app: Spot['app']): boolean => placeOfApp(app.id) === 'settings'

function placeOfSite(address: string): Place | null {
  if (!URL.canParse(address)) return null
  const { host, pathname } = new URL(address)
  const at = `${host}${pathname}`
  const found = SITES.find(([site]) => {
    const [name = '', ...path] = site.split('/')
    const named = host === name || host.endsWith(`.${name}`)
    return named && (path.length === 0 || at.slice(at.indexOf(name)).startsWith(site))
  })
  return found?.[1] ?? null
}

/** What a field calls itself, where neither its app nor its site is known. */
const FIELDS: readonly (readonly [named: RegExp, place: Place])[] = [
  [/comment|review|feedback|коммент|отзыв|kommentar|commentaire|comentario/iu, 'thread'],
  [/repl(y|ies)|message|chat|ответ|сообщени|antwort|nachricht|répon|respuesta|mensaje/iu, 'chat'],
]

function placeOfField([nearest]: Spot['path']): Place | null {
  if (nearest === undefined || !nearest.can.includes('write')) return null
  return FIELDS.find(([named]) => named.test(nearest.name))?.[1] ?? null
}

/** What the place is for: the site's word before a browser's, which holds them all. */
export function placeOf({
  app,
  window,
  path,
}: Pick<Spot, 'app' | 'window' | 'path'>): Place | null {
  const own = placeOfApp(app.id)
  // A browser's own word is the last: it says only that there is a page.
  if (own !== null && own !== 'browser') return own
  const site = window.address === null ? null : placeOfSite(window.address)
  return site ?? placeOfField(path) ?? own
}
