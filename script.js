let sb = document.getElementById('suttonButton')
let wrapper = document.querySelector('.wrapper')
let pb = document.getElementById('plus')
let mb = document.getElementById('minus')
let attribute = document.getElementById('attribution')
let modalClose = document.querySelector('.modal-close')
let modalBG = document.querySelector('.modal-bg')
let modal = document.querySelector('.modal')
let frameAttribute = document.getElementById('frameAttribution')
let instructions = document.querySelector('.instructions')

let padCount = 0
let score = 0
let hs = 0
let state = 'gathering'
let starting = false // true during the lead-in after Start is clicked

// The pace of the game, in milliseconds
const LEAD_IN = 800 // from pressing Start to the first pad lighting up (was 2000)
const PAD_LIT = 600 // how long a pad stays lit (was 750)
const PAD_GAP = 300 // the dark pause after a pad, before the next one lights (was 500)
const PAD_BLINK = 100 // how long a pad that is still lit goes dark when it is pressed again
let pads = []
let gameSeq = []
let playerSeq =  []
let cols = 2
let rows = 2
let grid = [4, 6, 8, 9, 12, 16]
let gameplayDifficulty = 0
let autoGrid = true // the game picks the grid size until the player presses + or -
let fruitBundle = []


// Opening the pop-up adds a browser history entry, so a phone's back button closes it
// instead of leaving the game. Every way of closing it goes back through that entry.
function openInstructions(){
    if(!modalBG.classList.contains('modal-bg_inactive')){ return }
    frameWithSparePhoto()
    modalBG.classList.remove('modal-bg_inactive')
    history.pushState({ instructions: true }, '')
}
function closeInstructions(){
    if(modalBG.classList.contains('modal-bg_inactive')){ return }
    if(history.state && history.state.instructions){ history.back() } // the popstate handler hides it
    else { modalBG.classList.add('modal-bg_inactive') }
}
window.addEventListener('popstate', () => {
    modalBG.classList.toggle('modal-bg_inactive', !(history.state && history.state.instructions))
})
if(history.state && history.state.instructions){ history.replaceState(null, '') } // reloaded with it open

instructions.addEventListener('click', openInstructions)
modalClose.addEventListener('click', closeInstructions)
// A tap on the dimmed area outside the pop-up, or Escape, also closes it
modalBG.addEventListener('click', (event) => { if(event.target === modalBG){ closeInstructions() } })
document.addEventListener('keydown', (event) => { if(event.key === 'Escape'){ closeInstructions() } })

// Frame the pop-up with a collection photo that isn't on a pad right now. Pads use the
// first grid-size photos in order, so any later one is off screen. Credited like the pads.
function frameWithSparePhoto(){
    let onPads = grid[gameplayDifficulty]
    if(fruitBundle.length <= onPads){ return } // photos not loaded yet: the CSS gradient frame shows
    let spare = fruitBundle.slice(onPads)
    // Prefer photos whose edges are fruit: a frame only shows a photo's border
    let colorful = spare.filter((photo) => photo.frameScore >= 0.6)
    let pick = colorful.length ? colorful : spare
    let photo = pick[Math.floor(Math.random() * pick.length)]
    modal.style.backgroundImage = 'url("' + sizedPhoto(photo, 800) + '")'
    frameAttribute.innerText = photo.user.name
    frameAttribute.href = photo.links.html
}

// Many collection photos are fruit on a plain white or black background, which makes a blank frame.
// Once the photos load, score each by the share of colorful pixels in its outer border, using a
// tiny 32px copy (Unsplash's image server allows reading the pixels).
function scoreFramePhotos(){
    fruitBundle.forEach((photo) => {
        let img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
            let canvas = document.createElement('canvas')
            canvas.width = canvas.height = 32
            let ctx = canvas.getContext('2d')
            ctx.drawImage(img, 0, 0, 32, 32)
            let d = ctx.getImageData(0, 0, 32, 32).data, colorful = 0, total = 0
            for(let y = 0; y < 32; y++){
                for(let x = 0; x < 32; x++){
                    if(x >= 5 && x < 27 && y >= 5 && y < 27){ continue } // border band only
                    let k = (y * 32 + x) * 4
                    let chroma = Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2])
                    if(chroma >= 40){ colorful++ } // white, grey and black backgrounds have little chroma
                    total++
                }
            }
            photo.frameScore = colorful / total // kept on the photo, so reshuffling doesn't mix scores up
        }
        img.src = sizedPhoto(photo, 64)
    })
}

// Unsplash image URLs resize on request: ask for a width that stays sharp at the size shown
function sizedPhoto(photo, width){
    let url = new URL(photo.urls.thumb)
    url.searchParams.set('w', width)
    url.searchParams.set('auto', 'format')
    return url.href
}

pb.addEventListener('click', () => {
    autoGrid = false
    if(gameplayDifficulty < grid.length - 1){
        gameplayDifficulty++
        console.log(genGrid())
    }
})

mb.addEventListener('click', () => {
    autoGrid = false
    if(gameplayDifficulty > 0){
        gameplayDifficulty--
        console.log(genGrid())
    }
})

// Tell analytics.js about a moment in the game. Does nothing when measurement is off
// (no measurement ID, not the live address, or our own visit), because analytics.js then defines no trackGame.
function track(moment, details){
    if(window.trackGame){ window.trackGame(moment, details) }
}

function grabSomeFruit(){
    console.log('🥝 grabbing some fruit! 🍍')
    fetch('/.netlify/functions/token-hider?collectionId=' + 9660118)
    .then((data) => {
        if(!data.ok){ throw new Error('token-hider responded with ' + data.status) }
        return data.json() // Reading the Response stream to completion
    })
    // .then(({ alt_description }) => console.log('serverless-api response' + alt_description) || setHighScore(alt_description) )
    .then((data) => {
        if(!Array.isArray(data) || data.length < Math.max(...grid)){ throw new Error('not enough photos for the largest grid') }
        return data
    })
    .catch(err => {
        // Saved copy of the collection's photo list. The images still load straight from Unsplash.
        console.log('something went wrong, using the saved photo list', err)
        return fetch('fallback-photos.json').then((data) => data.json())
    })
    .then((data) => fruitBundle = data)
    .catch(err => { console.log('something went wrong', err) })
    .finally(() => {
        console.log('retrieved ' + fruitBundle.length + ' records from the dataset!')
        // console.log(fruitBundle)
        state = 'landing'
        fruitBundle = shuffled(fruitBundle)
        gameplayDifficulty = fullestGrid()
        console.log(genGrid())
        scoreFramePhotos()        
        pb.style.visibility = 'visible'
        mb.style.visibility = 'visible'
        revealWhenReady()
    })
}
grabSomeFruit()

// The monogram, in the bottom right corner after "Made by Trevor Foren". Phones show a small
// still picture of it (in index.html). Desktop swaps that for the live 3D one, which phones never
// download. It comes from the trevs-monogram release that the publishing downloads into
// /trevs-monogram/ (see scripts/fetch-monogram.mjs). If those files are missing, as when opening
// index.html straight from the repo, the picture is removed and the game carries on without it.
let madeBy = document.querySelector('.made-by')
let mark = document.querySelector('.made-by-mark')
function dropMark(){ mark.remove() }
if(mark.complete && mark.naturalWidth === 0){ dropMark() } else { mark.addEventListener('error', dropMark) }
if(window.matchMedia('(min-width: 801px)').matches){
    import('./trevs-monogram/trevs-monogram.js').then(() => {
        let monogram = document.createElement('trevs-monogram')
        monogram.setAttribute('wait-for', 'body.ready') // build the 3D model only once the game is on screen
        madeBy.append(monogram)
        madeBy.classList.add('has-monogram') // CSS hides the still picture
    }).catch(() => { console.log('monogram not available') })
}

// Pads show the first photos in fruitBundle; the collection lists similar fruit back to back,
// so the list is shuffled (Fisher-Yates) on load and again for each new game
function shuffled(list){
    let mix = list.slice()
    for(let i = mix.length - 1; i > 0; i--){
        let j = Math.floor(Math.random() * (i + 1))
        let swap = mix[i]
        mix[i] = mix[j]
        mix[j] = swap
    }
    return mix
}

// The next game's photos, picked when a game ends and fetched while "Play again" waits, so the
// pads can change the moment it is pressed without showing empty circles
let nextFruit = null
function readyNextFruit(){
    nextFruit = shuffled(fruitBundle)
    nextFruit.slice(0, grid[grid.length - 1]).forEach((photo) => {
        new Image().src = sizedPhoto(photo, 400) // the same address the pads use (see genGrid)
    })
}

// Landscape screens show the pads as one board in the middle, with the controls at its sides.
// The same test as the Board layout in style.css.
const boardLayout = window.matchMedia('(min-aspect-ratio: 4/3)')

// How many columns a grid of this many pads uses
function colsFor(gs){
    // On the board, 8 pads sit in two rows of four instead of four rows of two
    if(gs == 8 && boardLayout.matches){ return 4 }
    if((gs % 4 == 0) && (gs >= 12)){ return 4 }
    if((gs % 3) == 0){ return 3 }
    return 2
}

// The grid the game opens with. + and - still reach every size.
function fullestGrid(){
    // The board sizes its own pads (see style.css): 12 is the most that keep their full size, in
    // three rows of four. 16 need a fourth row, which shrinks every pad.
    if(boardLayout.matches){ return grid.indexOf(12) }
    // Upright: the grid with the most pads that still leaves clear space around every pad, so
    // the play area looks full but not crowded. Space is measured between neighbouring pads,
    // across and down, and must be at least 0.4 of a pad. That is 16 on a phone or tablet.
    let pad = Math.min(window.innerWidth, window.innerHeight) * 0.16 // .grid-item is 16vmin wide
    let box = getComputedStyle(wrapper)
    let gap = parseFloat(box.rowGap) || 0
    let width = wrapper.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)
    let height = wrapper.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom)
    let best = 0
    grid.forEach((gs, i) => {
        let c = colsFor(gs)
        let r = gs / c
        let across = (width + gap) / c - pad
        let down = (height + gap) / r - pad
        if(Math.min(across, down) >= pad * 0.4){ best = i }
    })
    return best
}

// Turning a phone changes which grid fills the screen. Between games the grid switches to match.
// During a game the same pads stay, so the pattern in play isn't lost: they are only set out
// again in the columns that suit the new shape. The grid is picked again when that game ends
// (see gameOver).
function onScreenTurned(){
    let betweenGames = !starting && (state === 'landing' || state === 'play-again')
    if(autoGrid && betweenGames){
        gameplayDifficulty = fullestGrid() // reading the play area's size here already reflects the turn
        genGrid()
    } else if(pads.length){
        setOutGrid(pads.length)
    }
}
window.matchMedia('(orientation: portrait)').addEventListener('change', onScreenTurned)
boardLayout.addEventListener('change', onScreenTurned)

// Columns and rows for this many pads, handed to the CSS grid (.wrapper)
function setOutGrid(gs){
    cols = colsFor(gs)
    rows = gs / cols
    wrapper.style.setProperty("--grid-cols", cols)
    wrapper.style.setProperty("--grid-rows", rows)
}

function genGrid(){
    // console.log('generating grid ⏳⏳⌛')
    wrapper.innerHTML = ''
    pads = []
    padCount = 0
    let gs = grid[gameplayDifficulty]

    setOutGrid(gs)

    for(let r = 0; r < rows; r++){
        for(let c = 0; c < cols; c++){
            let cell = document.createElement('div')
            wrapper.appendChild(cell).className = "grid-item"

            let id = 'c' + c + 'r' + r
            cell.id = id
            pads.push(cell)

            // 400px wide so the whole photo stays sharp when scaled to fill the pad (see .grid-item)
            cell.style = 'background-image: url("' + sizedPhoto(fruitBundle[padCount++], 400) + '");'

            let lnk = fruitBundle[padCount - 1].links.html
            let nme = fruitBundle[padCount - 1].user.name

            // Pads only take game input; the photo credit below links to Unsplash
            cell.addEventListener('click', (event) => {
                if(state == 'input-phase' ){
                    padIn(event.currentTarget)
                }
            })

            cell.addEventListener('mouseover', () => {
                attribute.innerText = nme
                attribute.href = lnk
                // the credit stays hidden until it has a photographer to name
                document.querySelector('.credit').classList.add('is-shown')
            })
        }
    }

    return 'grid generated'
}

window.onload = function(){ // Deferred main
    sb.addEventListener('click', () => suttonButton())
}

async function suttonButton(){
    if(starting || state === 'gathering' || state === 'game-sequence' || state === 'input-phase' || state == 'game-over'){
        return
    }
    starting = true // the Start button is a <div>, which ignores `disabled`, so repeat clicks are blocked here
    track('game_start', { pads: grid[gameplayDifficulty] })
    sb.classList.add('is-waiting') // and CSS stops its hover halo and press effect until the game ends
    pb.style.visibility = 'hidden'
    mb.style.visibility = 'hidden'
    score = 0
    setStreak(score)
    gameSeq = []
    sb.innerHTML = '<span>Sutton<br>Says<span class="hang">!</span></span>'

    if(state == 'landing'){
        setHighScore(0)
        document.getElementById('streak').style.visibility = "visible"
        let gg = await genGrid()
        console.log(gg)
    } else if(nextFruit){
        // "Play again": new fruit for the new game
        fruitBundle = nextFruit
        nextFruit = null
        genGrid()
    }
    setTimeout(()=>{
        starting = false
        gameSequence()
    }, LEAD_IN)
}

async function gameSequence(){
    state = 'game-sequence'
    wrapper.classList.remove('your-turn') // pads show no hover halo while Sutton plays the pattern
    let rand = Math.floor(Math.random() * grid[gameplayDifficulty])
    gameSeq.push(pads[rand])
    sb.innerHTML = '<span>Sutton<br>Says<span class="hang">!</span></span>'
    // console.log('gameSeq::',gameSeq)
    for(let g of gameSeq){
        let active = await suttonShow(g) //FIX
        // console.log(active) //expected output: "pad shown"
    }
    playerSeq = []
    sb.innerText = 'Your\nTurn'
    state = 'input-phase'
    wrapper.classList.add('your-turn') // pads can be pressed now: CSS gives them a hover halo
}

function suttonShow(p){
    return new Promise(resolve => {
        // A pad pressed again while still lit blinks off and lights again, so both presses show.
        // Only its newest press may light it or put it out.
        let press = p.press = (p.press || 0) + 1
        let light = () => { if(p.press === press){ p.classList.add("bright") } } //pad flashes white
        if(p.classList.contains("bright")){
            p.classList.remove("bright")
            setTimeout(light, PAD_BLINK)
        } else { light() }
        setTimeout(() => { //the pad resets
            if(p.press === press){ p.classList.remove("bright") } //STRETCH - increase the luminosity of the pressed pad instead
            setTimeout(() => {resolve('pad shown')}, PAD_GAP) //after the dark pause, promise is returned
        }, PAD_LIT)
    })
}

async function padIn(p){
    if(state == 'input-phase'){
        if(playerSeq.length < gameSeq.length){
            playerSeq.push(p) //in HTML 4, ids must begin with a letter
            let l = playerSeq.length
            // let act = await suttonShow(p)
            await suttonShow(p)
            .then((act) => {
            // suttonShow(p, function(act){
                if(state !== 'input-phase'){ return } // a quicker wrong press already ended the game
                let pExpected = gameSeq[l-1]
                if(playerSeq[l-1].id === pExpected.id){
                    //console.log('Player pad match')
                    if(l == gameSeq.length){
                        //console.log('Player sequence match')
                        score = l
                        setStreak(score)
                        track('round_won', { streak: score, pads: grid[gameplayDifficulty] })
                        gameSequence()
                    }
                }else{
                    //console.log('Player pad mismatch')
                    gameOver(p, pExpected)
                }
            })
        }else{
            console.log('input quantity exceeded expectations')
        }
    }
}

function gameOver(p, pExpected){
    state = 'game-over'
    track('game_over', { streak: score, pads: grid[gameplayDifficulty] })
    wrapper.classList.remove('your-turn')
    sb.innerText = 'Play\nAgain'
    p.innerText = `game over!` 
    p.classList.add('is-over') // CSS darkens its photo, so the words can be read on a pale one
    if(score > hs){
        document.getElementById('highScore').style.visibility = "visible"
        setHighScore(score)
        //ICEBOX: put a high score bubble on streak
    }
    setTimeout(() => {
        p.innerText = ''
        p.classList.remove('is-over')
        pb.style.visibility = 'visible'
        mb.style.visibility = 'visible'

        // The pads keep their photos until "Play again" is pressed (see suttonButton)
        readyNextFruit()
        if(autoGrid && fullestGrid() !== gameplayDifficulty){ // the phone was turned mid-game
            gameplayDifficulty = fullestGrid()
            genGrid()
        }
        state = 'play-again'
        sb.classList.remove('is-waiting') // "Play again" can be pressed
    }, 2500)
}

// A score reads as a label over a number; the two are separate elements so CSS can size each
function showScore(id, label, n){
    document.getElementById(id).innerHTML = '<span class="info-label">' + label + '</span><span class="info-number">' + n + '</span>'
}

function setStreak(s){
    showScore('streak', 'Streak', s)
}

// Show the top bar and pads only once the fonts and every pad photo have loaded, so the first
// thing a player sees is the finished game. Capped at 4 seconds so a slow photo can't block play.
function revealWhenReady(){
    let photos = pads.map((pad) => new Promise((resolve) => {
        let img = new Image()
        img.onload = img.onerror = resolve
        img.src = pad.style.backgroundImage.slice(5, -2) // url("...") -> ...
    }))
    let giveUp = new Promise((resolve) => setTimeout(resolve, 4000))
    Promise.race([Promise.all([document.fonts.ready, ...photos]), giveUp])
        .then(() => document.body.classList.add('ready'))
}

function setHighScore(s){
    hs = s
    showScore('highScore', 'High Score', s)
}
// Both scores start at 0. They stay hidden until the first game, except on the board layout,
// which shows them from the start.
setStreak(0)
setHighScore(0)
