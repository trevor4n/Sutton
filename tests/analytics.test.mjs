// Runs analytics.js against a stand-in browser and looks at what it would send. Nothing leaves
// the machine. Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const analytics = read('analytics.js')
const track = read('script.js').match(/function track\([\s\S]*?\n}/)[0] // the game's side of it

const LIVE = 'trevor4n-sutton.netlify.app'

function store(){
    const kept = {}
    return {
        getItem: (k) => (k in kept ? kept[k] : null),
        setItem: (k, v) => { kept[k] = String(v) },
        removeItem: (k) => { delete kept[k] }
    }
}

// Opens the game, plays a won round and a lost one, and returns what was loaded and sent
function visit(search, { localStorage = store(), hostname = LIVE, webdriver = false } = {}){
    const loaded = []
    const win = { location: { hostname, search }, localStorage, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) }
    const doc = { createElement: () => ({}), head: { appendChild: (tag) => loaded.push(tag.src) } }
    new Function('window', 'document', 'navigator', analytics)(win, doc, { webdriver, userAgent: 'a browser' })
    const play = new Function('window', track + '; return track')(win)
    play('game_start', { pads: 4 })
    play('round_won', { streak: 1, pads: 4 })
    play('game_over', { streak: 1, pads: 4 })
    const sent = (win.dataLayer || []).map((entry) => Array.from(entry))
    const events = sent.filter(([kind]) => kind === 'event')
    assert.equal(loaded.length > 0, sent.length > 0)
    return { measured: loaded.length === 1, loaded, sent, events }
}

test('a normal visit is measured, with or without a tagged link', () => {
    for(const search of ['', '?utm_source=resume&utm_medium=pdf', '?men', '?a=me']){
        const { measured, loaded, events } = visit(search)
        assert.ok(measured, search)
        assert.match(loaded[0], /googletagmanager\.com\/gtag\/js\?id=G-/)
        assert.deepEqual(events.map(([, name]) => name), ['layout_shown', 'game_start', 'new_best', 'game_over'])
        assert.ok(events.every(([, , details]) => !('debug_mode' in details)))
    }
})

test('?me measures nothing, on that visit or later ones in the same browser', () => {
    for(const search of ['?me', '?me=1', '?utm_source=resume&me', '?me&utm_source=resume']){
        const localStorage = store()
        for(const opened of [search, '', '?utm_source=resume']){
            const { measured, sent } = visit(opened, { localStorage })
            assert.equal(measured, false, search + ' then ' + opened)
            assert.deepEqual(sent, [])
        }
    }
})

test('?me=off measures the browser again', () => {
    const localStorage = store()
    visit('?me', { localStorage })
    assert.ok(visit('?me=off', { localStorage }).measured)
    assert.ok(visit('', { localStorage }).measured)
})

test('with storage blocked, ?me works for its own visit and other visits are measured', () => {
    const refuse = () => { throw new Error('blocked') }
    const localStorage = { getItem: refuse, setItem: refuse, removeItem: refuse }
    assert.equal(visit('?me', { localStorage }).measured, false)
    assert.ok(visit('', { localStorage }).measured)
    assert.ok(visit('?me=off', { localStorage }).measured)
})

test('?analytics=test still measures anywhere, marked as debug traffic', () => {
    const localStorage = store()
    visit('?me', { localStorage })
    for(const where of [{ localStorage }, { hostname: 'localhost' }, { webdriver: true }]){
        const { measured, events } = visit('?analytics=test', where)
        assert.ok(measured)
        assert.ok(events.every(([, , details]) => details.debug_mode === true))
    }
})

test('other addresses and scripted browsers are not measured', () => {
    for(const search of ['', '?me', '?me=off']){
        assert.equal(visit(search, { hostname: 'localhost' }).measured, false)
        assert.equal(visit(search, { webdriver: true }).measured, false)
    }
})
