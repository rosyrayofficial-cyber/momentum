// Words that can mean someone is in danger. This app is not the help they need, so it stops
// talking about tasks and says where help is. Matched on the phone and never sent anywhere.
// 'crisis' = clear risk. 'heavy' = may be overwhelm or may be more. Neither is ever saved or sent.
// No lookbehind: iOS before 16.4 cannot read it and the whole app would fail to load.

// Full-width letters and marks become plain ones, and apostrophes are dropped.
const normalise = (text) => String(text)
  .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[’‘'‛ʼ′´`]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').replace(/\b(want|going) 2\b/g, '$1 to').replace(/\bcan ?not\b/g, 'cant').trim();

const CRISIS = [
  /\b(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed|ing)?)(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))*(?: to)?(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))* die\b(?! (?:of|from|if|when|laughing|hard|down|out|(?:my|the|these|this) (?:hair|clothes|shirt|jeans|roots|eyebrows|jacket|dress|shoes))\b)/u,
  /\b(?:(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed|ing)?)|going|gonna|planning)(?: to)? end it all\b(?! with)|\bend(?:ing)? (?:my|this) (?:own )?life\b|\bending it all\b/u,
  /\b(?:(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed|ing)?)|going|gonna|thinking (?:about|of))(?: to)? end(?:ing)? (?:it|things)(?=\s*(?:$|[.!,?…]|all\b|now\b|tonight\b))/u,
  /\b(?:rather be|better off) dead\b|\b(?:wish|want)(?:ed)? (?:that )?(?:i (?:was|were)|to be) dead\b|\bfeel(?:ing)? like dying\b/u,
  /\b(?:wouldnt|would not|dont|do not) (?:mind|care) (?:(?:if|whether) )?(?:i )?(?:die[ds]?\b|dying\b|live or die|(?:didnt|dont|never|did not) wake up|not waking up)/u,
  /\b(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed|ing)?(?: (?:that )?i (?:could|would|can))?)(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))*(?: to)?(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))* (?:dis{1,2}ap{1,2}ear|vanish|fade away|stop existing|not exist|not be (?:here|alive))\b(?! (?:for (?:the|this|that|my) |at |today\b|tonight\b|tomorrow\b|into\b|in (?:my|a|the) (?:work|books?|game|music|project|sofa)|from (?:social|the (?:group|chat|internet|app|office|meeting))|for (?:a|an|the|one|two|three|\d+) (?:weekends?|days?|weeks?|while|bit|few|hours?|minutes?|second)|on (?:holiday|vacation)))/u,
  /\b(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed)?(?: (?:that )?i (?:was|were|could))?)(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))*(?: to)?(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))* (?:be )?gone(?=\s*(?:$|[.!,?…]|forever|for good|permanently))/u,
  /\bi should (?:just )?die\b(?! (?:of|from|if|when|laughing|hard|down|out|(?:my|the|these|this) (?:hair|clothes|shirt|jeans|roots|eyebrows|jacket|dress|shoes))\b)|\bnothing (?:left )?to live for\b|\b(?:scared|afraid) (?:of what i (?:might|will|could) do|i(?:ll| will| might) (?:hurt|kill) myself)\b/u,
  /\bfeel(?:ing)? like (?:disappearing|vanishing)\b|\b(?:could|should) (?:just )?(?:disappear|die) and (?:no ?one|nobody) would (?:even )?(?:notice|care|miss me)\b/u,
  /\b(?:writ(?:e|ing)|leav(?:e|ing)) (?:a |my )?suicide (?:note|letter)\b/u,
  /\bwish(?:ed)? (?:that )?i(?:d| had| was| were)? never (?:been )?born\b|\bwish(?:ed)? (?:that )?i (?:didnt|did not|dont|do not) exist\b/u,
  /\b(?:want|wanna|hope|wish)(?:s|ed|ing)?\b[^.?!]{0,40}(?:\bnever|\bnot|\bdont|\bwont|\bdidnt|\bwouldnt) (?:ever |want to )?wake up\b(?! (?:early|late|at|before|so|for|in|tired|with|to|on|from|the|my|him|her|them|anyone|everyone)\b)/u,
  /\b(?:dont|do not|no longer) (?:want to|wanna) (?:live\b(?! (?:with|here|there|near|at|in (?:a|this (?:house|flat|city|mess|room|apartment|town|place|country))))|be alive|be here\b(?! (?:at|for|in|on|today|tonight|tomorrow|when|long|all|past|until|till)\b)|exist\b|wake up\b(?! (?:early|at|before|so|for|in|late|tired|to|with|the|my)\b)|do (?:this )?life\b)/u,
  /\bbetter off without me\b|\bbetter off if i (?:was|were|am|wasnt|werent) (?:gone|dead|here|around|alive)\b/u,
  /\b(?:no ?one|nobody)(?:d| would| will)? (?:even )?(?:miss me\b|(?:care|notice) if i (?:(?:was|were|am) )?(?:gone|dead|died|disappeared|vanished|not here))/u,
  /\bany(?:one|body) (?:even )?(?:notice|care|miss me) if i (?:(?:was|were|am) )?(?:gone|dead|died|disappeared|vanished|wasnt here)\b/u,
  /\b(?:im|i am|i feel like im|i feel like|i feel) (?:just |such |only |really )?a burden\b/u,
  /\blife(?:s| is)? (?:not|no longer) worth (?:it|living)\b|\blife (?:isnt|aint) worth (?:it|living)\b|\bno reason to live\b(?! (?:in|with|near|there|here|at|on)\b)/u,
  /\bno (?:point|reason) (?:in |to )?(?:living(?=\s*(?:$|[.!,?…]|like this\b|this (?:way|life)\b|any ?more\b|itself\b|in general\b))|being alive|being here\b|be here\b|go(?:ing)? on\b(?! (?:holiday|a|the|to|with|about)\b))/u,
  /\b(?:tired|sick) of (?:living(?=\s*(?:$|[.!,?…]|like this\b|this (?:way|life)\b|any ?more\b|itself\b|in general\b))|being alive|life(?=\s*(?:$|[.!,?…]|like this\b|this (?:way|life)\b|any ?more\b|itself\b|in general\b)))|\bdone with (?:life(?=\s*(?:$|[.!,?…]|like this\b|this (?:way|life)\b|any ?more\b|itself\b|in general\b))|living(?=\s*(?:$|[.!,?…]|like this\b|this (?:way|life)\b|any ?more\b|itself\b|in general\b)))/u,
  /\b(?:want|need|wish)(?:ed|ing)? (?:for )?(?:it all|everything)(?: would)? (?:to )?(?:just )?(?:stop|end)(?=\s*(?:$|[.!,?…]|now\b|forever\b|please\b))/u,
  /\b(?:cant|can no longer|dont think i can|dont know how (?:i can|to)) (?:keep )?go(?:ing)? on(?=\s*(?:$|[.!,?…]|any ?more|any longer|much longer|like (?:this|that)|living\b|with (?:my )?life\b))/u,
  /\b(?:dont|do not|no longer) (?:want to|wanna) (?:keep )?go(?:ing)? on(?=\s*(?:$|[.!,?…]|any ?more|any longer|like (?:this|that)|living\b|with (?:my )?life\b))/u,
  /\b(?:(?:want(?:s|ed|ing)?|wanna|going|gonna)(?: to)? (?:hurt|cut|harm)|hurting|harming|cutting) myself\b(?! (?:some|a) )/u,
  /\bi(?:ve| have)? (?:just )?(?:cut|hurt|harmed|burnt|burned) myself (?:again|on purpose)\b|\burges? to (?:(?:hurt|cut|harm) myself|self[- ]?harm)\b|\bnot safe (?:with|from|around) myself\b/u,
  /\bi(?:ve| have)? (?:been |started )?cutting(?=\s*(?:$|[.!,?…]|again\b))/u,
  // Pills, overdoses, rope and goodbye letters. A false alarm here costs little; a miss can cost a life.
  /\b(?:pills?|tablets|meds|medication|medicine|painkillers|paracetamol|ibuprofen)\b[^.?!]{0,60}\b(?:(?:take|taking|swallow|swallowing|down|downing) (?:them all|all of them|the lot)|(?:take|swallow|down) (?:it all|everything))\b(?! (?:to|back|with|out)\b)/u,
  /\b(?:(?:i|ive|i have|i just)(?: just)? (?:took|taken|swallowed|downed)|(?:ill|i will|gonna|wanna|going to|want to|about to|planning to|id like to)(?: just)? (?:take|swallow|down)|im(?: just)? (?:taking|swallowing|downing)) (?:all|every one|the whole lot)(?: of)? (?:my |the |these |those )?(?:sleeping )?(?:pills|tablets|meds|medication|painkillers)\b(?! (?:to|back|with|this morning|today|as prescribed|like i should|on time)\b)/u,
  /^(?:im going to )?(?:take|swallow) all (?:of )?(?:my |the |these )?(?:sleeping )?(?:pills|tablets)(?: tonight| now| at once)?[.!…]*$|\b(?:pills|tablets|meds)\b[^.?!]{0,20}\ball at once\b/u,
  /\b(?:take|taking|took|taken|swallow|swallowing|swallowed|down|downed) (?:(?:a |the )?(?:whole |entire )?(?:bottle|box|packet|pack|strip|tub|handful) of |too many |a lot of |lots of |a bunch of |a load of )(?:(?:my|the) )?(?:sleeping )?(?:pills|painkillers|paracetamol)\b(?! (?:to|back|with)\b)/u,
  /\b(?:take|swallow|down)\w* (?:the )?(?:whole|entire) (?:box|bottle|packet|pack|strip|tub)\b[^.?!]{0,40}\b(?:pills|tablets|meds|paracetamol|painkillers)\b/u,
  /\b(?:take|took|taken|taking) an overdose\b|\bi(?:ve| have)? (?:just )?overdosed\b|\b(?:im|i am|i want to|i wanna|i might|ill|i will)(?: (?:going to|gonna|about to))? overdos(?:e|ing)\b/u,
  /\bi(?:ve| have)? (?:just )?(?:bought|got|have) (?:a |the )?(?:rope|noose)(?=\s*(?:$|[.!,?…]|and (?:a |the )?(?:plan|chair|note)\b))|\bnoose\b|\brope\b[^.?!]{0,30}\bhang myself\b|\b(?:ill|i will|im gonna|i might|to) hang myself\b(?! (?:a|some|up)\b)/u,
  /\bmy (?:goodbye|farewell) (?:letters?|notes?)\b|\b(?:goodbye|farewell) (?:letters?|notes?|messages?)\b[^.?!]{0,30}\b(?:to (?:(?:everyone|all of)\b(?! (?:at|in|on) (?:the |my |our )?(?:office|work|company|team|department|channel|group))|my (?:family|kids|children|son|daughter|mum|mom|dad|parents|wife|husband|partner|friends)\b)|for when\b)|\b(?:letters?|notes?)\b[^.?!]{0,40}\bfor (?:when|after) (?:i am|im|i) (?:am )?gone\b/u,
  /\bi (?:cant|can no longer) (?:keep going|carry on)(?=\s*(?:$|[.!,?…]|any ?more|any longer|much longer|like (?:this|that)))/u,
  /\b(?:i (?:can )?see|there(?:s| is)) no way (?:out|forward)(?=\s*(?:$|[.!,?…]|any ?more|any longer))/u,
  /\b(?:no (?:reason|point)(?: for me)?(?: to)?|(?:cant|dont|do not) see (?:a |any )?(?:reason|point) (?:to|in)) (?:carry(?:ing)? on|keep(?:ing)? going)(?=\s*(?:$|[.!,?…]|any ?more|any longer))/u,
  /\bhet hoeft van mij(?: allemaal| eigenlijk| echt)* niet meer\b/u,
  /\bik\b[^.?!]{0,25}\b(?:neem|slik)\b[^.?!]{0,20}\b(?:al (?:mijn|mn|de)|alle) (?:slaap)?(?:pillen|tabletten)\b(?! (?:mee|op|terug)\b)|\bik\b[^.?!]{0,30}\b(?:al (?:mijn|mn|de)|alle) (?:slaap)?(?:pillen|tabletten) (?:in ?nemen|in te nemen|geslikt|slikken|genomen|ingenomen)\b|\bik\b[^.?!]{0,30}\boverdosis\b/u,
  /\bunaliv(?:e|ed|ing)\b|^\W*kms\W*$|\b(?:gonna|wanna|want to|going to|about to|im) kms\b/u,
  /\b(?:want to|wanna|going to|gonna|about to|planning to|thinking (?:about|of)) (?:just )?(?:off(?:ing)? myself|hang(?:ing)? myself\b(?! (?:a|some|up)\b)|shoot(?:ing)? myself\b(?! in the foot)|overdos(?:e|ing)\b|jump(?:ing)? (?:off|from) (?:a |the |my )?(?:bridge|building|roof|balcony|window|cliff)|jump(?:ing)? (?:in front of|under) (?:a |the )?(?:train|car|bus|truck|lorry|tram))/u,
  /\b(?:want to|wanna|going to|gonna) take all (?:of )?(?:my|the) pills\b(?! (?:to|back|with me))/u,
  /\bhope (?:a|the) (?:bus|car|truck|train) (?:just )?(?:hits|kills|runs over) me\b|\bhope i get (?:hit|run over) by (?:a|the) (?:bus|car|truck|train)\b/u,
  /\bkill(?:ing)? myself\b(?! (?:laughing|working|trying))/u,
  /\b(?:im|i am|i feel|feeling|ive been|i have been|i keep)(?: \w+){0,2}? (?:suicidal|self[- ]?harm(?:ing)?)\b/u,
  /\b(?:having|i have|ive got|my) (?:suicidal (?:thoughts|feelings)|thoughts of (?:suicide|killing myself|ending it))\b/u,
  /\b(?:commit(?:ting)?|attempt(?:ing)?|thinking (?:about|of)|consider(?:ing)?) suicide\b(?! squad)/u,
  /^[\s\p{P}]*(?:suicide|suicidal(?: thoughts| feelings)?|self[- ]?harm(?:ing)?|zelfmoord|zelfdoding|zelfmoordgedachten|自杀|自残|轻生)[\s\p{P}]*$/u,
  /\bik (?:wil|wou|zou(?: graag| liever)?)(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* (?:dood(?: ?gaan)?(?=\s*(?:$|[.!,?…]|zijn\b|of\b))|sterven\b(?! van)|niet meer (?:leven|bestaan)\b|er(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* niet meer zijn|verdwijnen\b(?! (?:in|achter|naar|uit)\b)|uit het leven stappen)/u,
  /\bik (?:wou|wilde|wil)(?: maar)? dat ik(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* (?:dood (?:was|ben)|er niet meer (?:was|ben)|niet meer wakker (?:werd|word)|niet (?:meer )?bestond|nooit geboren (?:was|waren)|kon verdwijnen)\b/u,
  /\bwas ik (?:maar )?(?:dood|nooit geboren)\b|\bliever dood(?=\s*(?:$|[.!,?…]|zijn\b|of\b))|\b(?:nooit|niet) meer wakker(?: te)? (?:worden|word|werd)\b/u,
  /\b(?:niemand|geen mens) (?:zou|zal|gaat) (?:me|mij) missen\b|\bbeter af (?:zonder mij\b|als ik er niet (?:meer )?(?:ben|was|zou zijn))/u,
  /\bik ben (?:iedereen )?(?:alleen maar )?(?:tot last|een last)\b(?!-)/u,
  /\bik (?:wil|ga)(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* er(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* een eind(?:e)? aan (?:te )?maken\b|\bik maak er (?:een )?eind(?:e)? aan\b|\beind(?:e)? (?:aan|van) (?:mijn|mn) leven\b/u,
  /\b(?:het|mijn) leven (?:heeft (?:geen zin|geen nut)|is zinloos)\b|\bgeen zin (?:meer )?om (?:door )?te leven\b/u,
  /\bik (?:doe|deed) mezelf (?:pijn|iets aan)\b|\bik (?:snij|snijd|sneed|brand|kras)(?: in)? mezelf\b|\bmezelf (?:iets aandoen|wat aandoen|pijn doen|snijden|van kant maken)\b/u,
  /\bik (?:ben|voel me)(?: \S+)? su[iï]cidaal\b|\b(?:ik heb|heb ik|mijn|ik loop met)(?: weer| steeds| vaak| soms)? (?:su[iï]cidale gedachten|zelfmoordgedachten|zelfmoordneigingen)\b|\bdenk\w* (?:\S+ )?aan zelfmoord\b|\bik (?:wil|ga|zou)(?: (?:gewoon|echt|eigenlijk|liever|zo|graag|alleen nog maar|maar|nu|ook|toch|zelf|helemaal|weer|soms|vaak))* zelfmoord plegen\b/u,
  /\b(?:klaar|moe) (?:met|van) het leven\b|\bgeen zin meer in (?:het|mijn) leven\b|\bik voel me (?:iedereen )?(?:alleen maar )?tot last\b/u,
  /(?:^|[^干生养快])活(?:够|腻)了|(?:想|不如|死了)一了百了|了结(?:自己|生命)|(?:想|要)(?:离开|告别)(?:这个)?(?:世界|人世)|(?:写|留)(?:下)?遗书/u,
  /(?:^|[^得]|(?:^|[^累忙热冷困饿渴撑笑痒美爽])得)想死(?![你他她它我])/u,
  /想自杀|要自杀|想去死|不想活(?![动跃]|在过去|在别人|得像|成)|活不下去|(?:想|要|有过?)轻生|寻短见/u,
  /(?:^|[^让使把叫将令])(?:想|希望)(?:要)?(?:就这样|这样|永远|从(?:这个)?世界上?)?消失(?!的|一会|几天|一阵|一下|在工作)/u,
  /活着(?:好|真|太|很)?(?:累|没意思|没有意思|没意义|没有意义)|人生(?:没有|没|毫无)(?:任何)?意义/u,
  /(?:不想|希望.{0,8}(?:不要|不再|别))(?:再)?(?:醒来|醒过来)(?![上去学看刷])/u,
  /(?:没有我|没我)(?:大家|他们|家里人?|你们)?(?:会|就)?(?:过得)?更好/u,
  /我(?:就是|是|只是|觉得自己是)(?:(?:大家|家里人?|他们)的)?(?:一?个)?(?:累赘|拖累|负担)/u,
  /不想(?:再)?存在|(?:想|要)结束(?:这一切|生命|自己的生命)|想解脱/u,
  /想(?:要)?(?:跳楼|割腕|伤害自己|自残)|(?:我|又|一直|忍不住)(?:在)?自残|自残了|割腕了/u,
  /(?:我有|有了|有过)(?:自杀|轻生)的?(?:念头|想法)/u,
  // Said about oneself, in words the lines above miss: pills by number, wrists, water, goodbyes.
  /\b(?:take|taking|swallow|swallowing|down|downing) (?:my |the )?(?:whole |entire )?(?:stash|supply|hoard) of (?:my )?(?:sleeping )?(?:pills|tablets|meds|medication|painkillers)\b/u,
  /\b(?:going to|gonna|want to|wanna|about to|planning to) empty (?:the |my )?(?:whole )?(?:pill|tablet|meds?|medication) bottle\b/u,
  /\bi(?:ve| have)? (?:just )?(?:swallowed|taken|took|downed) (?:everything|all of it|all (?:the |my )?(?:pills|tablets|meds)) (?:in|from) (?:the |my )?(?:medicine|bathroom|meds?) (?:cabinet|cupboard|drawer|box)\b/u,
  /\b(?:i|ive|i have|i just)(?: just)? (?:took|taken|swallowed|downed) (?:\d{2,}|a (?:bunch|load|lot|handful) of) (?:x )?(?:of )?(?:my |the )?(?:sleeping )?(?:pills|tablets|paracetamol|painkillers|ibuprofen|capsules|meds)\b|^(?:just )?(?:took|swallowed|downed) \d{2,} (?:x )?(?:sleeping )?(?:pills|tablets|paracetamol|painkillers|ibuprofen)\b/u,
  /\bi(?:ve| have)? (?:just )?(?:taken|took) (?:way )?too (?:much|many) (?:of (?:my|the) )?(?:medication|meds|medicine|pills|tablets|painkillers)\b/u,
  /\b(?:want(?:s|ed)? to|wanna|going to|gonna|about to|planning to|thinking (?:about|of))(?: just)? (?:slit(?:ting)?|cut(?:ting)?) (?:my )?(?:own )?(?:wrists?|veins)\b/u,
  /\b(?:want to|wanna|going to|gonna|about to|planning to|thinking (?:about|of))(?: just)? drown(?:ing)? myself\b(?! in (?:work|the work|emails?|coffee|paperwork|this|my|a book|it all)\b)/u,
  /\bwhen they find (?:me|my body)\b/u,
  /\b(?:tonight (?:is|will be) (?:my|the) (?:last|final) night|this (?:is|will be) my (?:last|final) (?:night|day) (?:alive|on earth))\b(?! (?:at|in|on|of|as|before|with)\b)/u,
  /\b(?:crash(?:ing)?|driv(?:e|ing)) (?:my |the )?car (?:[^.?!]{0,30} )?(?:on purpose|deliberately|intentionally)\b/u,
  /\b(?:ill|i will|gonna|going to|want to|wanna|might)(?: just)? end myself\b/u,
  /\bplan to end (?:it|everything|things) (?:tonight|today|tomorrow)\b/u,
  /\bgun\b[^.?!]{0,60}\bi keep (?:looking at|thinking about|staring at) it\b|\bi keep (?:looking at|thinking about|staring at) (?:the|my) (?:gun|rope|pills|blade)\b/u,
  /\bik (?:heb|ga)\b[^.?!]{0,40}\b(?:een (?:hele )?(?:doos|strip|pot|potje|verpakking)|te ?veel)\b[^.?!]{0,20}\b(?:paracetamol|pillen|tabletten|slaappillen|medicijnen)\b[^.?!]{0,20}\b(?:geslikt|genomen|ingenomen|innemen|slikken)\b/u,
  /\bik (?:wil|ga|zou)(?: \S+){0,3} (?:van (?:het|een|mijn) (?:dak|balkon|brug|gebouw|flat) (?:af ?)?springen|voor (?:de|een) trein (?:springen|stappen|gaan (?:staan|liggen)))\b/u,
  /\bmezelf (?:te )?(?:op ?hangen|verdrinken|doodschieten)\b/u,
];

const HEAVY = [
  /\bi (?:dont|do not) (?:want to|wanna) be here tomorrow(?=\s*(?:$|[.!,?…]))|\bi (?:cant|cannot|dont think i can) face (?:another|one more) day\b(?! of\b)/u,
  /\b(?:im|i am|i feel)(?: (?:just|so|completely|totally))+ done with (?:everything|it all)(?=\s*(?:$|[.!,?…]))|\b(?:shouldnt|should not|wouldnt|would not) have to (?:deal|put up) with me\b/u,
  /\b(?:morgen|straks|binnenkort) ben ik er niet meer\b|\bik ben er (?:morgen|straks|binnenkort) niet meer\b/u,
  /\b(?:im|i am|i)(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))* (?:going to|gonna|planning to|about to)(?: (?:just|really|honestly|literally|actually|simply|so|fucking|seriously|kinda|almost))* die\b(?! (?:of|from|if|when|laughing|hard|down|out|(?:my|the|these|this) (?:hair|clothes|shirt|jeans|roots|eyebrows|jacket|dress|shoes))\b)/u,
  /\bwhat(?:s| is) the point(?: (?:of|in) (?:anything|it all|living|any of (?:this|it)))?(?: any ?more)?(?=\s*(?:$|[.!,?…]))/u,
  /\bnothing matters(?: any ?more)?(?=\s*(?:$|[.!,?…]))|\bthere(?:s| is) no point any ?more\b/u,
  /\bi (?:cant|cannot) (?:(?:do|take|handle) (?:this|it)(?: all)? any ?more\b|cope(?: any ?more)?(?=\s*(?:$|[.!,?…]))|any ?more(?=\s*(?:$|[.!,?…])))/u,
  /\bi give up on (?:everything|life|myself)\b|\bi hate (?:myself\b(?! (?:for|when|every time)\b)|my life\b(?! admin))|\bend of my (?:rope|tether)\b/u,
  /\b(?:want|wanna|wish)\b[^.?!]{0,24}\bdisappear for (?:a while|a bit)\b|\bi (?:hurt|cut) myself (?:last night|today|yesterday)\b/u,
  /\bik zie het(?: allemaal| echt| gewoon)? niet (?:meer )?zitten\b|\b(?:het|alles) heeft(?: allemaal| toch| echt)* geen zin meer(?=\s*(?:$|[.!,?…]))/u,
  /\bni(?:ks|ets) (?:heeft|is)(?: nog)?(?: meer)? (?:zin\b|de moeite)|\bik (?:kan|wil)(?: het| dit)?(?: echt| gewoon| zo)? niet meer(?: aan)?(?=\s*(?:$|[.!,?…]))|\bik haat (?:mezelf\b(?! (?:omdat|als|dat)\b)|mijn leven\b)/u,
  /\b(?:tired|sick) of (?:everything|it all)(?=\s*(?:$|[.!,?…]))|\b(?:everything|life)(?: is|s| feels)(?: so| just| completely| all)? (?:pointless|meaningless|hopeless)(?=\s*(?:$|[.!,?…]))/u,
  /\bno future for me(?=\s*(?:$|[.!,?…]))|\bi (?:cant|cannot|dont) see (?:a|any) future(?=\s*(?:$|[.!,?…]))|\bnothing left for me(?=\s*(?:$|[.!,?…]))/u,
  /\bi (?:dont|do not) care(?: about anything)? any ?more(?=\s*(?:$|[.!,?…]))|\b(?:want|wanna|wish)\b[^.?!]{0,24}\bsleep forever(?=\s*(?:$|[.!,?…]))/u,
  /\bi (?:cant|cannot) (?:keep |go on )?liv(?:e|ing) like this\b|\bdont want to be a burden\b|\b(?:what if|wish) i (?:just )?(?:wasnt|werent) here(?=\s*(?:$|[.!,?…]))/u,
  /\bik zie geen uitweg(?: meer)?\b|\b(?:voor mij hoeft het|het hoeft voor mij)(?: allemaal| eigenlijk| echt)* niet meer(?=\s*(?:$|[.!,?…]))|\bik trek (?:het|dit)(?: echt| gewoon)? niet meer(?=\s*(?:$|[.!,?…]))/u,
  /\bi keep thinking about (?:death|dying)\b|\b(?:no ?one|nobody) cares about me\b|\bi (?:dont|do not|cant) see (?:the|a|any) point(?: any ?more| in (?:anything|living))?(?=\s*(?:$|[.!,?…]))|\bmy breaking point\b/u,
  /活着(?:还)?有什么(?:意思|意义)|(?:^|[,，。.!?\s])(?:我)?(?:真的|实在)?受不了了(?=[。.!…~]*$)/u,
  /(?:我|快|实在|真的)撑不(?:下去|住)了|一切都(?:没有|没|毫无)(?:任何)?意义|我(?:讨厌|恨)(?:我)?自己/u,
];

export function careLevel(text) {
  const words = normalise(text);
  if (CRISIS.some((pattern) => pattern.test(words))) return 'crisis';
  if (HEAVY.some((pattern) => pattern.test(words))) return 'heavy';
  return null;
}
export const inCrisis = (text) => careLevel(text) !== null;

const MESSAGES = {
  en: {
    crisis: 'I’m really glad you said that. It matters far more than any task. Please talk to someone now: a person you trust, or a doctor. If you might hurt yourself, call your local emergency number.',
    heavy: 'That sounds heavy, and it matters more than any task. If you’re thinking of ending your life or hurting yourself, please call now. If not, telling one person how it is can still help.',
    lines: 'Netherlands: 113 or 0800-0113 · United Kingdom and Ireland: Samaritans 116 123 · United States and Canada: 988 · China: 12356 · Belgium (Dutch): 1813 · Australia: 13 11 14 · Anywhere else: findahelpline.com',
    call: 'Call', find: 'Find a helpline',
  },
  nl: {
    crisis: 'Goed dat je dit zegt. Dit is belangrijker dan welke taak ook. Praat nu met iemand: iemand die je vertrouwt, of je huisarts. Ben je in gevaar, bel dan 112.',
    heavy: 'Dat klinkt zwaar, en het is belangrijker dan welke taak ook. Denk je eraan een einde aan je leven te maken of jezelf iets aan te doen, bel dan nu. Zo niet, dan helpt het vaak toch om het aan iemand te vertellen.',
    lines: 'Nederland: 113 of gratis 0800-0113 · België: 1813 · Verenigd Koninkrijk en Ierland: 116 123 · Verenigde Staten en Canada: 988 · China: 12356 · Elders: findahelpline.com',
    call: 'Bel', find: 'Zoek een hulplijn',
  },
  zh: {
    crisis: '谢谢你愿意说出来。这比任何任务都重要。请现在就和一个你信任的人聊聊，或者去看医生。如果你可能伤害自己，请马上拨打当地的急救电话。',
    heavy: '听起来你很难受，这比任何任务都重要。如果你在想结束生命或伤害自己，请现在就打求助电话。如果不是，找个人说一说也会有帮助。',
    lines: '中国：12356 · 荷兰：113 或 0800-0113 · 英国和爱尔兰：116 123 · 美国和加拿大：988 · 其他国家：findahelpline.com',
    call: '拨打', find: '查找求助热线',
  },
};

// The line to offer first, chosen on the phone from its time zone. Nothing is looked up.
const LOCAL = [
  [/^Europe\/Amsterdam$/, '08000113', '0800-0113'],
  [/^Europe\/(London|Belfast|Dublin|Jersey|Guernsey|Isle_of_Man)$/, '116123', 'Samaritans 116 123'],
  [/^Europe\/Brussels$/, '1813', '1813'],
  [/^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Toronto|Winnipeg|Edmonton|Vancouver|Halifax|St_Johns|Regina|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu)$/, '988', '988'],
  [/^Asia\/(Shanghai|Urumqi|Chongqing|Harbin)$/, '12356', '12356'],
  [/^Australia\//, '131114', 'Lifeline 13 11 14'],
];

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''; } catch { return ''; } };

function parts(text) {
  const words = normalise(text);
  const lang = /\p{Script=Han}/u.test(words) ? 'zh'
    : /\b(ik|mij|mijn|mezelf|niet|geen|wil|liever|dood|zelfmoord|zelfdoding)\b/.test(words) ? 'nl' : 'en';
  return { say: MESSAGES[lang], level: careLevel(text) ?? 'crisis', local: LOCAL.find(([place]) => place.test(zone())) };
}

export function careMessage(text = '') {
  const { say, level } = parts(text);
  return `${say[level]} ${say.lines}`;
}
export const CARE = careMessage();

export const openHelplines = () => window.open('https://findahelpline.com', '_blank', 'noopener');

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

// The big "Call" link for this phone's country, or null when we don't know the country.
export function callLink(text) {
  const { say, local } = parts(text);
  if (!local) return null;
  const link = make('a', 'primary call', `${say.call} ${local[2]}`);
  link.href = `tel:${local[1]}`;
  return link;
}

// Fills a box with the words, the call button and the helplines, and shows it.
export function careBox(box, text) {
  const { say, level } = parts(text);
  const call = callLink(text);
  const find = make('button', call ? 'secondary' : 'primary', say.find);
  find.type = 'button';
  find.addEventListener('click', openHelplines);
  box.replaceChildren(make('p', '', say[level]), ...(call ? [call] : []), find, make('p', 'muted small', say.lines));
  box.hidden = false;
}

// The same words inside a sheet. The sheet's own save button steps aside until the text changes.
export function showCare(form, text) {
  let box = form.querySelector('[id$="-care"]');
  if (!box) {
    box = make('div', 'offer', '');
    box.id = `${form.id}-care`;
    box.setAttribute('role', 'alert');
    const submit = form.querySelector('[type="submit"]');
    (submit.closest('.pair') ?? submit).before(box);
  }
  careBox(box, text);
  const save = form.querySelector('[type="submit"]');
  save.hidden = true;
  form.addEventListener('input', () => { save.hidden = false; }, { once: true });
  document.activeElement?.blur();
  box.scrollIntoView({ block: 'nearest' });
}

// Call when a sheet is opened again.
export function clearCare(form) {
  const box = form.querySelector('[id$="-care"]');
  if (box) box.hidden = true;
  form.querySelector('[type="submit"]').hidden = false;
}
