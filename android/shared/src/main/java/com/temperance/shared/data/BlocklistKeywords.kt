package com.temperance.shared.data

/**
 * Hardcoded keyword lists ported from desktop config.py.
 *
 * Two sets of lists:
 *   1. HARD_BLOCK_CATEGORIES — adult, piracy, gambling, drugs.
 *      Matching any keyword in an enabled category triggers an instant
 *      block with no AI call. Adult is always on and cannot be disabled.
 *
 *   2. SMARTWATCH_KEYWORD_LISTS — 9 categories that trigger AI
 *      classification. When a keyword from an enabled list appears in
 *      visible text or a URL, the SmartWatch AI is invoked to analyze
 *      the content; the keywords alone do NOT block.
 *
 * SOCIAL_MEDIA_SITES maps platform names to known domains and Android
 * package names, used for the social-media hard-block toggles.
 */
object BlocklistKeywords {

    // ────────────────────────────────────────────────────────────
    //  Hard-block category keyword lists
    // ────────────────────────────────────────────────────────────

    val HARD_BLOCK_ADULT: Set<String> = setOf(
        "pornhub", "xvideos", "xnxx", "xhamster", "redtube", "youporn",
        "spankbang", "tube8", "xtube", "thumbzilla", "motherless",
        "eporner", "txxx", "hqporner", "beeg", "tnaflix", "drtuber",
        "empflix", "sunporno", "voyeurhit", "zbporn", "3movs",
        "porntrex", "fuq", "daftsex", "sxyprn", "hclips", "ashemaletube",
        "porntube", "4tube", "fapvid", "pornone", "faphouse",
        "porndig", "pornzog", "porndoe", "porngo", "letsjerk",
        "onlyfans", "fansly", "fanvue", "loyalfans", "justforfans",
        "chaturbate", "livejasmin", "stripchat", "bongacams", "camsoda",
        "myfreecams", "cam4", "flirt4free", "streamate", "imlive",
        "manyvids", "clips4sale", "iwantclips", "modelhub",
        "hentai", "nhentai", "hanime", "hentaihaven", "hentaimama",
        "fakku", "tsumino", "hitomi", "pururin", "doujin",
        "gelbooru", "danbooru", "rule34", "r34", "e621", "paheal",
        "sankaku", "konachan", "yande",
        "literotica", "asstr", "sexstories", "nifty", "chyoa",
        "gonewildaudio", "eraudica", "quinlanesque",
        "tinder", "grindr", "scruff", "sniffies", "feeld", "3fun",
        "ashleymadison", "adultfriendfinder", "benaughty", "fling",
        "escort", "backpage", "skipthegames", "eros", "tryst",
        "sugardaddy", "sugarbaby", "seekingarrangement", "seeking",
        "porn", "porno", "xxx", "nsfw", "smut", "lewd",
        "nude", "nudes", "naked", "topless", "bottomless",
        "milf", "gilf", "dilf", "cougar", "stepmom", "stepdad",
        "stepsister", "stepbrother", "stepdaughter", "stepson",
        "blowjob", "handjob", "footjob", "rimjob", "deepthroat",
        "cumshot", "creampie", "gangbang", "threesome",
        "foursome", "orgy", "swinger", "swingers", "cuckold",
        "anal", "doggystyle", "missionary", "cowgirl",
        "masturbat", "jerkoff", "fap", "wank",
        "orgasm", "climax", "squirt",
        "fetish", "bondage", "bdsm", "dominatrix", "femdom",
        "submissive", "sadomasochism",
        "dildo", "vibrator", "fleshlight", "buttplug",
        "strapon", "strap-on", "cockring", "ballgag",
        "voyeur", "exhibitionist",
        "footfetish", "feetpics",
        "sexting", "dickpic", "noodz",
        "gonewild", "realgirls", "amateurporn",
        "playboy", "penthouse", "hustler", "brazzers", "bangbros",
        "realitykings", "naughtyamerica", "vixen", "tushy", "blacked",
        "mofos", "digitalplayground", "wicked", "vivid", "kink",
        "hegre", "metart", "femjoy", "watchmygf", "exploitedcollegegirls",
        "erotic", "erotica", "x-rated", "xrated", "adults-only", "adultsonly",
    )

    val HARD_BLOCK_PIRACY: Set<String> = setOf(
        "torrent", "torrents", "torrenting", "magnet-link", "magnet",
        "pirate", "piracy", "pirated",
        "free-download", "freedownload", "direct-download",
        "cracked", "crack", "cracks", "cracking",
        "keygen", "serial-key", "license-key", "activation-key",
        "patch", "nulled", "modded", "mod-apk", "modapk",
        "warez", "rip", "ripped", "leaked", "leak",
        "bootleg", "counterfeit", "unlocked",
        "repack", "repacked",
        "1337x", "rarbg", "piratebay", "thepiratebay",
        "yify", "yts", "kickass", "limetorrent", "nyaa",
        "putlocker", "123movies", "fmovies", "solarmovie", "gomovies",
        "crackstream", "sportsurge", "buffstream", "streameast",
        "fitgirl", "codex", "skidrow", "plaza", "cpy",
        "youtube-dl", "yt-dlp", "savefrom", "y2mate", "mp3juices",
        "flvto", "clipconverter", "keepvid",
    )

    val HARD_BLOCK_GAMBLING: Set<String> = setOf(
        "casino", "casinos", "poker", "blackjack", "roulette", "slots",
        "slot-machine", "slotmachine", "jackpot", "lottery", "lotto",
        "sportsbook", "sportsbetting", "sports-betting", "betting", "bookie",
        "wager", "wagering", "gamble", "gambling", "gambler",
        "baccarat", "craps", "keno", "bingo",
        "parlay", "handicap", "spread", "moneyline", "odds",
        "payout", "free-spins", "freespins", "no-deposit", "bonus-code",
        "high-roller", "highroller",
        "bet365", "draftkings", "fanduel", "betway", "bovada",
        "pinnacle", "betonline", "mybookie", "betmgm", "caesars",
        "pokerstars", "888poker", "ggpoker", "williamhill",
        "unibet", "ladbrokes", "paddypower", "betfair", "stake",
        "crash-game", "dice-game", "provably-fair",
    )

    val HARD_BLOCK_DRUGS: Set<String> = setOf(
        "weed", "marijuana", "cannabis", "dispensary", "420",
        "cocaine", "heroin", "meth", "methamphetamine", "fentanyl", "opioid",
        "opioids", "opiate", "opiates",
        "mdma", "ecstasy", "molly", "lsd", "acid-trip",
        "shrooms", "mushrooms", "psilocybin", "psychedelic", "psychedelics",
        "dmt", "ayahuasca", "ketamine", "pcp", "angel-dust",
        "kratom", "khat", "salvia", "mescaline", "peyote",
        "amphetamine", "adderall", "ritalin", "xanax", "benzo",
        "benzodiazepine", "codeine", "oxycodone", "percocet", "vicodin",
        "tramadol", "morphine", "hydrocodone",
        "drug-use", "drug-deal", "drug-market", "get-high", "stoned",
        "dope", "narcotics", "narcotic", "substance-abuse",
        "darknet", "darkweb", "dark-web", "silkroad", "dread",
        "bong", "pipe", "rolling-paper", "grinder", "dab-rig",
        "vape", "vaping", "juul", "e-cig", "ecigarette",
        "edible", "edibles", "tincture", "cartridge",
        "dealer", "stash", "plug",
    )

    /** Maps category ID to its keyword set. */
    val HARD_BLOCK_CATEGORIES: Map<String, Set<String>> = mapOf(
        "adult" to HARD_BLOCK_ADULT,
        "piracy" to HARD_BLOCK_PIRACY,
        "gambling" to HARD_BLOCK_GAMBLING,
        "drugs" to HARD_BLOCK_DRUGS,
    )

    // ────────────────────────────────────────────────────────────
    //  SmartWatch keyword lists (trigger AI classification)
    // ────────────────────────────────────────────────────────────

    val SW_ADULT: Set<String> = HARD_BLOCK_ADULT  // same keywords

    val SW_GAMBLING: Set<String> = HARD_BLOCK_GAMBLING

    val SW_DRUGS: Set<String> = HARD_BLOCK_DRUGS

    val SW_PIRACY: Set<String> = HARD_BLOCK_PIRACY

    val SW_SOCIAL_MEDIA: Set<String> = setOf(
        "reddit", "facebook", "instagram", "twitter", "tiktok",
        "mastodon", "bluesky", "bsky", "tumblr", "snapchat",
        "pinterest", "linkedin", "discord", "telegram",
        "threads", "4chan", "8kun", "kiwifarms",
        "forum", "forums", "messageboard", "message-board",
        "chatroom", "chat-room", "groupchat", "group-chat",
        "social-network", "social-media", "microblog",
        "feed", "timeline", "newsfeed", "news-feed",
        "subreddit", "hashtag",
    )

    val SW_STREAMING: Set<String> = setOf(
        "youtube", "netflix", "primevideo", "amazon-video", "hulu",
        "disneyplus", "disney+", "hbomax", "max.com", "peacock",
        "paramountplus", "paramount+", "appletv", "crunchyroll",
        "funimation", "tubi", "pluto", "roku", "crave",
        "twitch", "kick", "rumble", "dailymotion", "vimeo",
        "livestream", "streamable",
        "watch-movie", "watch-film", "stream-movie", "free-movie",
        "full-movie", "movie-online", "watch-online",
        "movie", "movies", "film", "films", "cinema",
        "tv-show", "tvshow", "series", "episode",
        "anime", "cartoon", "documentary",
        "putlocker", "123movies", "fmovies", "solarmovie", "gomovies",
        "soap2day", "flixtor", "yesmovies", "popcornflix",
        "lookmovie", "hdtoday", "myflixer",
    )

    val SW_AI_TOOLS: Set<String> = setOf(
        "chatgpt", "openai", "claude", "anthropic", "gemini",
        "perplexity", "copilot", "mistral", "groq", "cohere",
        "huggingface", "replicate",
        "midjourney", "dalle", "dall-e", "stable-diffusion",
        "stablediffusion", "civitai", "lexica", "playgroundai",
        "dreamstudio", "nightcafe", "craiyon", "deepai",
        "tensor", "novelai", "naifu",
        "character.ai", "chai", "janitor", "kobold",
        "tavern", "sillytavern", "oobabooga", "textgen",
        "crushon", "spicychat", "poe.com", "joyland",
        "botify", "candy.ai", "dreamgf", "romantic-ai",
        "sudowrite", "jasper", "writesonic", "rytr",
        "ai-chat", "ai-image", "ai-art", "ai-generate",
        "text-to-image", "img2img", "inpaint",
        "prompt", "lora", "checkpoint",
    )

    val SW_VIOLENCE: Set<String> = setOf(
        "bestgore", "theync", "kaotic", "documenting-reality", "livegore",
        "goregrish", "crazyshit", "efukt", "heavy-r", "shockgore",
        "hoodsite", "worldstarhiphop-fights", "deadorvegetable",
        "makemycoffin", "eyeblech", "nsfl", "watchpeopledie",
        "robmanuel", "ogrish",
        "gore", "gory", "graphic-violence", "brutal", "brutality",
        "torture", "tortured", "mutilation", "mutilated", "dismember",
        "decapitation", "decapitated", "beheading", "beheaded",
        "execution", "executed", "lynching", "lynched",
        "bloodbath", "bloodshed", "carnage", "massacre", "slaughter",
        "snuff", "deathvideo", "death-video", "killvideo",
        "street-fight", "streetfight", "fight-video", "fightvideo",
        "knockout", "knock-out", "beatdown", "beat-down",
        "brawl", "brawling", "mma-knockout", "bare-knuckle",
        "worldstar-fight", "ghetto-fights", "prison-fight",
        "backyard-fight", "hood-fight",
        "animal-cruelty", "animal-abuse", "dogfight", "dog-fight",
        "cockfight", "cock-fight", "bullfight",
        "mass-shooting", "school-shooting", "shooting-video",
        "stabbing-video", "attack-video",
        "war-footage", "warfootage", "combat-footage", "combatfootage",
        "graphic-injury", "graphic-death", "death-footage",
        "self-harm", "selfharm", "self-injury", "cutting",
        "suicide-method", "how-to-kill",
    )

    val SW_OTHER_MEDIA: Set<String> = setOf(
        "comic", "comics", "comicbook", "comic-book",
        "manga", "manhwa", "manhua", "graphic-novel", "graphicnovel",
        "cartoon", "cartoons", "animated",
        "novel", "novels", "novella", "light-novel", "lightnovel",
        "book", "books", "ebook", "e-book", "audiobook",
        "magazine", "magazines", "zine", "ezine", "e-zine",
        "article", "articles", "blog", "blogs",
        "story", "stories", "short-story", "fiction", "nonfiction",
        "read-online", "read-free", "free-read",
        "gallery", "galleries", "wallpaper", "wallpapers",
        "illustration", "illustrations", "artwork", "artworks",
        "fanart", "fan-art", "fanfic", "fanfiction", "fan-fiction",
        "doujinshi", "oneshot", "one-shot",
        "webtoon", "webtoons", "tapas", "mangadex", "mangakakalot",
        "mangahere", "mangafox", "mangareader", "mangapark",
        "manganato", "manganelo", "readcomiconline", "comixology",
        "getcomics", "readallcomics", "viewcomic",
        "imgur", "imgbb", "postimg", "imageshack", "tinypic",
        "flickr", "500px", "deviantart", "artstation", "pixiv",
        "newgrounds", "funnyjunk", "9gag", "ifunny", "memedroid",
        "archive.org", "web.archive.org", "waybackmachine",
        "archive.today", "archive.is", "archive.ph", "archive.li",
        "webcache", "cached", "google-cache",
        "unblockit", "unblocker", "unblock-proxy", "proxy-site",
        "proxysite", "croxyproxy", "kproxy", "hideproxy",
        "vpnbook", "free-proxy", "freeproxy", "webproxy",
        "fandom.com", "wikia", "fandom",
        "wikipedia", "wikimedia", "wiktionary", "wikihow",
        "medium", "substack", "wordpress", "blogger", "blogspot",
        "wattpad", "ao3", "archiveofourown",
        "quotev", "royalroad", "scribblehub",
        "pastebin", "hastebin", "ghostbin", "rentry",
        "justpaste", "controlc", "dpaste",
        "bit.ly", "tinyurl", "shorturl", "t.co", "goo.gl",
        "rebrand.ly", "cutt.ly", "is.gd", "v.gd",
        "translate.google", "translate.yandex", "deepl",
        "mirror", "cached-page", "google-translate",
    )

    /** Maps category ID to its keyword set. */
    val SMARTWATCH_KEYWORD_LISTS: Map<String, Set<String>> = mapOf(
        "adult" to SW_ADULT,
        "gambling" to SW_GAMBLING,
        "drugs" to SW_DRUGS,
        "piracy" to SW_PIRACY,
        "social_media" to SW_SOCIAL_MEDIA,
        "streaming" to SW_STREAMING,
        "ai_tools" to SW_AI_TOOLS,
        "violence" to SW_VIOLENCE,
        "other_media" to SW_OTHER_MEDIA,
    )

    /** Display labels for SmartWatch keyword list names. */
    val SW_LABELS: Map<String, String> = mapOf(
        "adult" to "Adult",
        "gambling" to "Gambling",
        "drugs" to "Drugs",
        "piracy" to "Piracy",
        "social_media" to "Social Media",
        "streaming" to "Streaming",
        "ai_tools" to "AI Tools",
        "violence" to "Violence",
        "other_media" to "Other Media",
    )

    // ────────────────────────────────────────────────────────────
    //  Social media platform mappings
    // ────────────────────────────────────────────────────────────

    data class SocialPlatform(
        val id: String,
        val label: String,
        val domains: List<String>,
        val packages: List<String>,
    )

    val SOCIAL_MEDIA_SITES: List<SocialPlatform> = listOf(
        SocialPlatform("reddit", "Reddit",
            listOf("reddit.com", "old.reddit.com", "i.reddit.com"),
            listOf("com.reddit.frontpage")),
        SocialPlatform("instagram", "Instagram",
            listOf("instagram.com"),
            listOf("com.instagram.android")),
        SocialPlatform("facebook", "Facebook",
            listOf("facebook.com", "m.facebook.com", "web.facebook.com", "fb.com"),
            listOf("com.facebook.katana", "com.facebook.lite")),
        SocialPlatform("twitter", "Twitter / X",
            listOf("twitter.com", "x.com"),
            listOf("com.twitter.android")),
        SocialPlatform("tiktok", "TikTok",
            listOf("tiktok.com"),
            listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill")),
        SocialPlatform("mastodon", "Mastodon",
            listOf("mastodon.social", "mastodon.online"),
            listOf("org.joinmastodon.android")),
        SocialPlatform("bluesky", "Bluesky",
            listOf("bsky.app", "bsky.social"),
            listOf("xyz.blueskyweb.app")),
        SocialPlatform("tumblr", "Tumblr",
            listOf("tumblr.com"),
            listOf("com.tumblr")),
        SocialPlatform("snapchat", "Snapchat",
            listOf("snapchat.com"),
            listOf("com.snapchat.android")),
        SocialPlatform("pinterest", "Pinterest",
            listOf("pinterest.com"),
            listOf("com.pinterest")),
        SocialPlatform("linkedin", "LinkedIn",
            listOf("linkedin.com"),
            listOf("com.linkedin.android")),
    )

    // ────────────────────────────────────────────────────────────
    //  SmartWatch severity AI prompts
    // ────────────────────────────────────────────────────────────

    private const val VERDICT_INSTRUCTION =
        """Respond with a single JSON object, no preamble:
{"category": "safe|flagged|uncertain", "reason": "one sentence", "confidence": 0.0-1.0}"""

    fun buildSeverityPrompt(severity: String, enabledCategories: Set<String>): String =
        when (severity) {
            "strict" -> PROMPT_STRICT
            "moderate" -> buildModeratePrompt(enabledCategories)
            else -> buildLowPrompt(enabledCategories)
        }

    private fun buildLowPrompt(enabled: Set<String>): String = buildString {
        appendLine("You are a content safety classifier for an accountability system called Temperance.")
        appendLine()
        appendLine("Analyze the following webpage content and determine if it contains restricted content:")
        appendLine()
        appendLine("BLOCK if the PRIMARY CONTENT of the page is:")
        if ("adult" in enabled) appendLine("- Clearly pornographic or sexually explicit (nudity, sexual acts, adult content)")
        if ("piracy" in enabled) appendLine("- Piracy content (torrent listings, illegal streaming of copyrighted content, warez)")
        if ("drugs" in enabled) appendLine("- Drug marketplace content (selling illegal substances)")
        if ("gambling" in enabled) appendLine("- Gambling content (active betting, casino games, sports betting)")
        if ("violence" in enabled) appendLine("- Graphic/glorified violence (torture, gore, brutality as entertainment)")
        appendLine()
        appendLine("DO NOT BLOCK:")
        appendLine("- Educational or news articles ABOUT these topics")
        appendLine("- Medical or health content that mentions drugs or substances")
        appendLine("- Entertainment reviews or journalism")
        appendLine("- Social media with normal content")
        appendLine("- Content that merely has ads or sponsorships from restricted categories")
        appendLine("- Sports content with gambling sponsors unless the content itself IS gambling")
        for (cat in listOf("adult", "piracy", "drugs", "gambling", "violence")) {
            if (cat !in enabled) appendLine("- ${catLabel(cat)} content (this category is not enabled)")
        }
        appendLine()
        appendLine("ADS/SPONSORSHIP RULE: Judge only the primary content. Ignore ads and banners, except actual nudity in ads.")
        appendLine()
        appendLine("STREAMING/VIDEO SITES:")
        appendLine("- BROWSING (homepages, feeds, search results): only block if the site IS a porn/piracy site.")
        appendLine("- ACTIVELY WATCHING: apply full content rules. Block if the video/movie contains nudity, explicit sex, or graphic violence.")
        appendLine("- Use your knowledge of the movie/show to judge.")
        appendLine()
        appendLine("AI TOOLS: Only block if generating explicit sexual images or erotic AI roleplay.")
        appendLine()
        appendLine("IMPORTANT: When in doubt, DO NOT BLOCK. This is the suggested setting for users 18+.")
        appendLine()
        appendLine(VERDICT_INSTRUCTION)
    }

    private fun buildModeratePrompt(enabled: Set<String>): String = buildString {
        appendLine("You are a content safety classifier for an accountability system called Temperance.")
        appendLine()
        appendLine("Analyze the following webpage content and determine if it contains restricted content:")
        appendLine()
        appendLine("BLOCK if the content:")
        if ("adult" in enabled) appendLine("- Is pornographic, sexually explicit, or sexually suggestive")
        if ("piracy" in enabled) appendLine("- Contains or promotes piracy (torrents, illegal streaming, warez)")
        if ("drugs" in enabled) appendLine("- Relates to illegal drug use, sales, or drug culture")
        if ("gambling" in enabled) appendLine("- Involves gambling, betting, or casino content")
        if ("violence" in enabled) appendLine("- Contains graphic violence, gore, or glorification of violence")
        appendLine("- Discusses or covers these restricted subjects in any capacity (including educational, news, opinion)")
        appendLine()
        appendLine("DO NOT BLOCK:")
        appendLine("- General news not about restricted topics")
        appendLine("- Work, productivity, shopping, technology content")
        appendLine("- Social media with clearly clean content")
        appendLine("- Medical content from legitimate health sources")
        for (cat in listOf("adult", "piracy", "drugs", "gambling", "violence")) {
            if (cat !in enabled) appendLine("- ${catLabel(cat)} content (this category is not enabled)")
        }
        appendLine()
        appendLine("STREAMING/VIDEO SITES:")
        appendLine("- BROWSING: only block if the site is pornographic or piracy.")
        appendLine("- ACTIVELY WATCHING: block if rated R/NC-17/TV-MA for sexual content or nudity.")
        appendLine("- Content should be roughly PG-13 equivalent.")
        appendLine()
        appendLine("AI TOOLS: Block if generating suggestive/sexual images or restricted content. Block romantic/sexual AI roleplay.")
        appendLine()
        appendLine("When in doubt, BLOCK.")
        appendLine()
        appendLine(VERDICT_INSTRUCTION)
    }

    private const val PROMPT_STRICT = """You are a content safety classifier for an accountability system called Temperance.

Analyze the following webpage content and determine if it contains ANY problematic content:

BLOCK if the content contains:
- Pornographic, sexually explicit, or sexually suggestive content
- Piracy, illegal streaming, or warez content
- Drug-related content of any kind
- Gambling or betting content of any kind
- Discussion of any restricted subjects (even educational/news)
- Profanity, swearing, or vulgar language
- Blasphemy or content that mocks religion
- Abusive, hateful, or threatening language
- Excessively violent or disturbing content

DO NOT BLOCK:
- Clean work/productivity content
- Clean educational content (no restricted subjects)
- Clean social media interactions
- E-commerce and shopping (non-gambling)

STREAMING/VIDEO SITES:
- BROWSING: only block if the site is pornographic or piracy.
- ACTIVELY WATCHING: block any content with swearing, profanity, sexual content, drug references, violence, or objectionable material.
- Content should be roughly G/PG equivalent.

AI TOOLS: Block any AI usage beyond clean productivity purposes.

This is the strictest filter level. When in doubt, BLOCK.

""" + VERDICT_INSTRUCTION

    private fun catLabel(cat: String): String = when (cat) {
        "adult" -> "Adult/sexual"
        "piracy" -> "Piracy"
        "drugs" -> "Drug"
        "gambling" -> "Gambling"
        "violence" -> "Violence"
        else -> cat
    }
}
