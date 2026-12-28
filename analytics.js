// Visitor measurement with Google Analytics 4: how many people open the game, on what kind of
// device, which of the game's layouts they were shown, whether they played, and how far they got.
//
// It runs only on the live address, so local runs and deploy previews are not counted as
// visitors. To check it anywhere else, add ?analytics=test to the address: the layout_shown
// event is then marked as debug traffic and shows in the property's DebugView (Admin > DebugView
// in Google Analytics). Test visits still count in the reports, under the address they came
// from, unless the property's "Developer traffic" data filter is active.
//
// Browsers driven by a script are not visitors, so they are not measured either: test and
// screenshot tools and many crawlers. They say so through navigator.webdriver, and headless
// Chrome also names itself in its user agent. ?analytics=test still works in them, for checking
// the tag itself.
//
// Our own visits to the live address: open the game once with ?me, as on trevorforen.dev. That
// visit and every later one in the same browser are not measured. ?me=off measures them again.
// ?analytics=test still works in that browser.
//
// Google's script is fetched from googletagmanager.com and reports to google-analytics.com;
// both are allowed by the Content-Security-Policy in netlify.toml.

const GA_ID = 'G-79QX6PX4S8'; // the "Sutton" property's measurement ID. Empty turns measurement off.
const LIVE_HOST = 'trevor4n-sutton.netlify.app';

// Which arrangement the stylesheet is showing. The same tests as style.css: landscape screens
// (at least 4:3) get the board, and a short, very wide one is a phone held sideways. The names
// are the ones the reports have used since the start, so the figures stay comparable.
function layoutShown(){
    if(window.matchMedia('(max-height: 500px) and (min-aspect-ratio: 7/4)').matches){ return 'sideways phone' }
    if(window.matchMedia('(min-aspect-ratio: 4/3)').matches){ return 'wide desktop' } // the board, on desktop or a tablet on its side
    if(window.matchMedia('(max-width: 800px)').matches){ return 'upright phone' }
    return 'standard' // upright tablets and squarer windows
}

function startAnalytics(id, testing){
    window.dataLayer = window.dataLayer || [];
    window.gtag = function(){ window.dataLayer.push(arguments) };
    window.gtag('js', new Date());
    window.gtag('config', id, testing ? { debug_mode: true } : {});

    let tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(tag);

    // One event per visit, with the layout and the size of the window the game was drawn in.
    // Google Analytics records phone, tablet or desktop and the screen's resolution by itself.
    let shown = {
        layout: layoutShown(),
        viewport: window.innerWidth + 'x' + window.innerHeight
    };
    // The debug mark has to ride on the event itself: set only on 'config' above, Google's tag
    // did not pass it on (checked against the Sutton property, December 2026)
    if(testing){ shown.debug_mode = true }
    window.gtag('event', 'layout_shown', shown);

    // What the visitor did. script.js reports three moments through trackGame() below:
    //   game_start  Start was pressed
    //   new_best    a round was won and the streak beat this visitor's best so far. Their best is
    //               also kept on the visitor as "high_score", so reports can show how many
    //               visitors reached each score. A visitor with no high_score never won a round.
    //   game_over   a game ended, with the streak it reached
    // The best is remembered in this browser between visits, so a later, shorter game doesn't
    // lower it.
    let best = 0;
    try { best = Number(window.localStorage.getItem('suttonBest')) || 0 } catch(e) { /* storage blocked */ }

    window.trackGame = function(moment, details){
        let sent = Object.assign({ layout: layoutShown() }, details);
        if(testing){ sent.debug_mode = true }
        if(moment === 'round_won'){
            if(details.streak <= best){ return }
            best = details.streak;
            try { window.localStorage.setItem('suttonBest', String(best)) } catch(e) { /* storage blocked */ }
            window.gtag('set', 'user_properties', { high_score: best });
            moment = 'new_best';
        }
        window.gtag('event', moment, sent);
    };
}

// Is this one of our own visits: opened with ?me now, or earlier in this browser?
function isOwnVisit(query){
    let countAgain = query.get('me') === 'off';
    let asked = query.has('me') && !countAgain;
    try {
        if(countAgain){ window.localStorage.removeItem('ownVisits') }
        else if(asked){ window.localStorage.setItem('ownVisits', '1') }
        else { return window.localStorage.getItem('ownVisits') === '1' }
    } catch(e) { /* storage blocked: ?me still works for the visit it is on */ }
    return asked;
}

let query = new URLSearchParams(window.location.search);
let analyticsTest = query.get('analytics') === 'test';
let automated = navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent);
let ownVisit = isOwnVisit(query);
let liveVisitor = window.location.hostname === LIVE_HOST && !automated && !ownVisit;
if(GA_ID && (liveVisitor || analyticsTest)){
    startAnalytics(GA_ID, analyticsTest);
}
