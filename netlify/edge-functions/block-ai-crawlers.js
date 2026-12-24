// Refuses AI crawlers, the way Cloudflare's "Block AI bots" setting does for trevorforen.dev.
// Sutton is served from Netlify's own address, outside Cloudflare, so the block lives here:
// this runs on Netlify's edge before any file or function is served.
//
// A crawler is recognised by the name it sends in its User-Agent header. That stops the ones
// that say who they are, which the large AI companies' crawlers do. A scraper that pretends
// to be a browser is not stopped by this. robots.txt carries the same list as a request.
// Search engines (Googlebot, Bingbot and the like) are not on the list.
const AI_CRAWLERS = [
    'GPTBot', 'OAI-SearchBot', 'ChatGPT-User',             // OpenAI
    'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'Claude-Web', 'anthropic-ai', // Anthropic
    'CCBot',                                               // Common Crawl
    'Bytespider',                                          // ByteDance
    'PerplexityBot', 'Perplexity-User',                    // Perplexity
    'Amazonbot',                                           // Amazon
    'meta-externalagent', 'meta-externalfetcher', 'FacebookBot', // Meta
    'Google-CloudVertexBot',                               // Google's AI agents (not Googlebot)
    'cohere-ai', 'cohere-training-data-crawler',           // Cohere
    'MistralAI-User', 'DuckAssistBot', 'YouBot',           // AI assistants
    'Diffbot', 'ImagesiftBot', 'Omgilibot', 'omgili', 'Timpibot', 'AI2Bot', 'PetalBot', // data collectors
]
const pattern = new RegExp(AI_CRAWLERS.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i')

export default (request) => {
    if (pattern.test(request.headers.get('user-agent') || '')) {
        return new Response('AI crawlers are not permitted on this site.\n', {
            status: 403,
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
        })
    }
    // anyone else: carry on to the file or function they asked for
}

export const config = { path: '/*' }
