package com.temperance.app.data

/**
 * Curated Bible verses organized by content blocking category.
 * Ported from desktop verses.py.
 */
object Verses {

    data class Verse(val ref: String, val text: String)

    val GENERAL: List<Verse> = listOf(
        Verse("1 Corinthians 10:13",
            "No temptation has overtaken you that is not common to man. God is faithful, and he " +
            "will not let you be tempted beyond your ability, but with the temptation he will also " +
            "provide the way of escape, that you may be able to endure it."),
        Verse("James 4:7",
            "Submit yourselves therefore to God. Resist the devil, and he will flee from you."),
        Verse("Philippians 4:8",
            "Finally, brothers, whatever is true, whatever is honorable, whatever is just, " +
            "whatever is pure, whatever is lovely, whatever is commendable, if there is any " +
            "excellence, if there is anything worthy of praise, think about these things."),
        Verse("Proverbs 4:23",
            "Keep your heart with all vigilance, for from it flow the springs of life."),
        Verse("Romans 12:2",
            "Do not be conformed to this world, but be transformed by the renewal of your mind, " +
            "that by testing you may discern what is the will of God, what is good and acceptable and perfect."),
        Verse("Psalm 101:3",
            "I will not set before my eyes anything that is worthless."),
    )

    val ADULT: List<Verse> = listOf(
        Verse("1 Corinthians 6:18-20",
            "Flee from sexual immorality. Every other sin a person commits is outside the body, " +
            "but the sexually immoral person sins against his own body. Or do you not know that " +
            "your body is a temple of the Holy Spirit within you, whom you have from God?"),
        Verse("1 Thessalonians 4:3-5",
            "For this is the will of God, your sanctification: that you abstain from sexual " +
            "immorality; that each one of you know how to control his own body in holiness and " +
            "honor, not in the passion of lust like the Gentiles who do not know God."),
        Verse("Matthew 5:28",
            "But I say to you that everyone who looks at a woman with lustful intent " +
            "has already committed adultery with her in his heart."),
        Verse("Job 31:1",
            "I have made a covenant with my eyes; how then could I gaze at a virgin?"),
        Verse("Colossians 3:5",
            "Put to death therefore what is earthly in you: sexual immorality, impurity, passion, " +
            "evil desire, and covetousness, which is idolatry."),
        Verse("2 Timothy 2:22",
            "So flee youthful passions and pursue righteousness, faith, love, and peace, " +
            "along with those who call on the Lord from a pure heart."),
        Verse("Galatians 5:16",
            "But I say, walk by the Spirit, and you will not gratify the desires of the flesh."),
        Verse("Romans 13:14",
            "But put on the Lord Jesus Christ, and make no provision for the flesh, " +
            "to gratify its desires."),
        Verse("1 Peter 2:11",
            "Beloved, I urge you as sojourners and exiles to abstain from the passions of the " +
            "flesh, which wage war against your soul."),
        Verse("Matthew 5:8",
            "Blessed are the pure in heart, for they shall see God."),
        Verse("Psalm 119:9",
            "How can a young man keep his way pure? By guarding it according to your word."),
    )

    val GAMBLING: List<Verse> = listOf(
        Verse("1 Timothy 6:9-10",
            "But those who desire to be rich fall into temptation, into a snare, into many " +
            "senseless and harmful desires that plunge people into ruin and destruction. " +
            "For the love of money is a root of all kinds of evils."),
        Verse("Proverbs 13:11",
            "Wealth gained hastily will dwindle, but whoever gathers little by little will increase it."),
        Verse("Hebrews 13:5",
            "Keep your life free from love of money, and be content with what you have, " +
            "for he has said, \u2018I will never leave you nor forsake you.\u2019"),
        Verse("Proverbs 28:20",
            "A faithful man will abound with blessings, " +
            "but whoever hastens to be rich will not go unpunished."),
        Verse("Ecclesiastes 5:10",
            "He who loves money will not be satisfied with money, " +
            "nor he who loves wealth with his income; this also is vanity."),
        Verse("Matthew 6:24",
            "No one can serve two masters, for either he will hate the one and love the other, " +
            "or he will be devoted to the one and despise the other. You cannot serve God and money."),
    )

    val PIRACY: List<Verse> = listOf(
        Verse("Exodus 20:15",
            "You shall not steal."),
        Verse("Ephesians 4:28",
            "Let the thief no longer steal, but rather let him labor, doing honest work with his " +
            "own hands, so that he may have something to share with anyone in need."),
        Verse("Romans 13:7",
            "Pay to all what is owed to them: taxes to whom taxes are owed, revenue to whom revenue is owed."),
        Verse("Proverbs 10:2",
            "Treasures gained by wickedness do not profit, but righteousness delivers from death."),
        Verse("Luke 16:10",
            "One who is faithful in a very little is also faithful in much, " +
            "and one who is dishonest in a very little is also dishonest in much."),
        Verse("Proverbs 11:1",
            "A false balance is an abomination to the Lord, but a just weight is his delight."),
    )

    val DRUGS: List<Verse> = listOf(
        Verse("1 Corinthians 6:19-20",
            "Do you not know that your body is a temple of the Holy Spirit within you, whom you " +
            "have from God? You are not your own, for you were bought with a price. " +
            "So glorify God in your body."),
        Verse("1 Peter 5:8",
            "Be sober-minded; be watchful. Your adversary the devil prowls around " +
            "like a roaring lion, seeking someone to devour."),
        Verse("Proverbs 20:1",
            "Wine is a mocker, strong drink a brawler, and whoever is led astray by it is not wise."),
        Verse("Galatians 5:19-21",
            "Now the works of the flesh are evident: sexual immorality, impurity, sensuality, " +
            "idolatry, sorcery, enmity, strife, jealousy, fits of anger, rivalries, dissensions, " +
            "divisions, envy, drunkenness, orgies, and things like these."),
        Verse("Isaiah 5:22",
            "Woe to those who are heroes at drinking wine, and valiant men in mixing strong drink."),
    )

    val VIOLENCE: List<Verse> = listOf(
        Verse("Psalm 11:5",
            "The Lord tests the righteous, but his soul hates the wicked " +
            "and the one who loves violence."),
        Verse("Proverbs 3:31",
            "Do not envy a man of violence and do not choose any of his ways."),
        Verse("Matthew 5:9",
            "Blessed are the peacemakers, for they shall be called sons of God."),
        Verse("Romans 12:17-18",
            "Repay no one evil for evil, but give thought to do what is honorable in the sight of all. " +
            "If possible, so far as it depends on you, live peaceably with all."),
    )

    val CIRCUMVENTION: List<Verse> = listOf(
        Verse("Proverbs 28:13",
            "Whoever conceals his transgressions will not prosper, " +
            "but he who confesses and forsakes them will obtain mercy."),
        Verse("Numbers 32:23",
            "But if you will not do so, behold, you have sinned against the Lord, and be sure your sin will find you out."),
        Verse("Proverbs 12:22",
            "Lying lips are an abomination to the Lord, but those who act faithfully are his delight."),
        Verse("Hebrews 4:13",
            "And no creature is hidden from his sight, but all are naked and exposed " +
            "to the eyes of him to whom we must give account."),
    )

    private val CATEGORY_MAP: Map<String, List<Verse>> = mapOf(
        "adult" to ADULT,
        "gambling" to GAMBLING,
        "piracy" to PIRACY,
        "drugs" to DRUGS,
        "violence" to VIOLENCE,
        "circumvention" to CIRCUMVENTION,
    )

    /**
     * Return a random verse appropriate for the given category.
     * Falls back to general verses if category is unknown or null.
     */
    fun getForCategory(category: String?): Verse {
        val pool = if (category != null) {
            (CATEGORY_MAP[category] ?: GENERAL) + GENERAL
        } else {
            GENERAL
        }
        return pool.random()
    }
}
