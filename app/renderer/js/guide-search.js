'use strict';
/* AxForge — Game Guide SEARCH (1.9).  No AI, no API, no internet: the player types a question ("كيف أسرق بيت في ROB RUN")
   and the answer is found in the knowledge base written below (+ the GTA V lesson steps of guide-data.js).
   How it works: the question is normalised (Arabic letters unified, punctuation removed), every word is mapped to a "concept"
   (اسرق / rob / steal / loot … -> "rob"), and each entry is scored by how many of the question's concepts it contains
   (tags x3, question x2, answer x1).  To add knowledge: add an entry to KB below — { id, game, q, a, tags, src } with ar/en texts;
   lines of an answer are separated by "\n".  To add a game name: add it to GAMES.  */
const GUIDESEARCH = (() => {
  const GAMES = {
    robrun: { name: { ar: 'ROB RUN', en: 'ROB RUN' }, alias: [/rob\s*run/, /روب\s*ران/, /روب\s*رن/, /ربران/] },
    gta5: { name: { ar: 'جي تي أي 5', en: 'GTA V' }, alias: [/gta\s*5/, /gta\s*v\b/, /gtav/, /جي\s*تي\s*اي/, /جتا/] }
  };

  /* concept -> words (any language, written normal: lower-case, Arabic without diacritics).  Words are matched after normalisation. */
  const CONCEPTS = {
    rob: 'rob robbery robbing robber steal stealing theft thief loot looting raid raiding breach breaching burglary heist hack hacking break اسرق سرق يسرق سرقه سرقات لص حرامي نهب انهب اقتحام اقتحم اقتحام هجوم غاره اهجم تسلل سطو',
    house: 'house houses home building mansion trailer villa base bases بيت بيوت منزل منازل دار قاعده قواعد مبني مبان فيلا قصر مقر',
    police: 'police cop cops officer cops arrest arrested بوليس شرطه شرطي شرطيين اعتقال اعتقل قبض',
    escape: 'escape flee run getaway evade avoid هروب اهرب هرب فرار تهرب اتهرب تجنب',
    money: 'money cash income profit earn earning farm farming rich فلوس مال نقود كاش ربح ارباح اربح اكسب كسب ثروه',
    sell: 'sell selling fence buyer بيع ابيع يبيع تصريف فينس',
    launder: 'launder laundering laundry wash clean غسيل غسل اغسل تبييض',
    decoder: 'decoder decoders ديكودر ديكودرز فك',
    security: 'security alarm alarms fuse fuses lock locked lockpick unlock safe safes vault panel امان انذار جرس قفل مقفل مقفول خزنه خزائن خزينه قفل',
    key: 'key keys masterkey مفتاح مفاتيح',
    bank: 'bank banks drill بنك مصرف مثقاب',
    beginner: 'beginner beginners start starting first newbie tips tip tutorial guide مبتدا مبتدئ بدايه ابدا اول نصايح نصائح نصيحه تعليم شرح',
    die: 'die death dead lose lost respawn penalty موت اموت مات خسر اخسر خساره ضياع',
    server: 'server servers wipe reset weekly سيرفر سيرفرات مسح اعاده اسبوعي ويب',
    plot: 'plot land rent rented settlement property ارض قطعه ايجار استاجر مستوطنه عقار',
    evict: 'evict eviction طرد اطرد اخلاء',
    car: 'car cars vehicle drive driving سياره سيارات مركبه قياده',
    weapon: 'weapon weapons gun guns pistol rifle shoot shooting aim سلاح اسلحه مسدس بندقيه تصويب صوب رشاش',
    map: 'map gps waypoint خريطه',
    phone: 'phone mobile call هاتف جوال تلفون',
    mask: 'mask criminal civilian قناع مجرم مدني',
    friends: 'friends friend party team crew group اصدقاء صديق فريق مجموعه',
    cargo: 'cargo shipment شحنه شحنات',
    gtaheist: 'prologue story mission missions franklin michael trevor قصه مهمه مهمات مهام'
  };
  const STOP = new Set(('how to do does did can i you the a an in on at of for with my me is are it and or what where when which should would please ' +
    'كيف كيفيه طريقه طريق اين وين متي ايش شو ماذا ما هو هي هذا هذه هاي هاذا في على من الى الي عن مع لو بدي اريد ابغي ابي اقدر يمكن ممكن لعبه العبه لعب انا انت').split(' '));

  const norm = (s) => String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim();

  const WORD = {};                                   // normalised word -> concept
  Object.keys(CONCEPTS).forEach((c) => CONCEPTS[c].split(/\s+/).forEach((w) => { if (w) WORD[norm(w)] = c; }));

  function variants(w) {
    const v = [w];
    if (/[\u0600-\u06FF]/.test(w)) {
      if (w.startsWith('ال') && w.length > 4) v.push(w.slice(2));
      if (w.length > 3 && 'والبفكيتن'.includes(w[0])) v.push(w.slice(1));
      if (w.length > 4 && w.startsWith('وال')) v.push(w.slice(3));
      if (w.length > 4 && w.startsWith('بال')) v.push(w.slice(3));
    } else {
      if (w.endsWith('ing') && w.length > 5) v.push(w.slice(0, -3));
      if (w.endsWith('es') && w.length > 4) v.push(w.slice(0, -2));
      if (w.endsWith('s') && w.length > 3) v.push(w.slice(0, -1));
    }
    return v;
  }
  /* text -> { games:Set, concepts:Set, words:Set } */
  function analyse(text) {
    let s = ' ' + norm(text) + ' ';
    const games = new Set();
    Object.keys(GAMES).forEach((id) => GAMES[id].alias.forEach((re) => { if (re.test(s)) { games.add(id); s = s.replace(new RegExp(re.source, 'g'), ' '); } }));
    const concepts = new Set(), words = new Set();
    s.split(' ').forEach((w) => {
      if (!w || STOP.has(w)) return;
      let hit = null;
      for (const x of variants(w)) { if (WORD[x]) { hit = WORD[x]; break; } }
      if (hit) concepts.add(hit); else if (w.length > 2) words.add(variants(w).slice(-1)[0]);
    });
    return { games, concepts, words };
  }

  /* ------------------------------------------------------------------ knowledge base ------------------------------------------------------------------ */
  const SRC_RR = { ar: 'مصدر المعلومة: أدلة منشورة للعبة (KeenGamer · Destructoid · GAMES.GG). قد تتغير التفاصيل مع تحديثات اللعبة.', en: 'Source: published ROB RUN guides (KeenGamer · Destructoid · GAMES.GG). Details can change with game updates.' };
  const KB = [
    { id: 'rr_rob_house', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أسرق بيت في ROB RUN؟', en: 'How do I rob a house in ROB RUN?' },
      a: {
        ar: 'بيوت المدينة (Looty Bay):\n1) ادخل المدينة بدون قناع (كمدني) واستكشف البيت والمخارج وأماكن الشرطة قبل أي شيء.\n2) أوقف سيارتك قريبة ووجهها ناحية طريق الهروب، ثم البس القناع لتصبح «مجرم».\n3) افحص الأمان قبل الدخول: لوحة الأمان على جدار البيت وجرس الإنذار. عطّل الإنذار أولًا حتى لا يتصل السكان بالشرطة.\n4) لو معك سلاح خلّي السكان تحت التهديد كي لا يبلّغوا الشرطة.\n5) فتّش الخزائن والأدراج، واستخدم الـ Lockpick للغرف أو الأبواب المقفلة.\n6) لا تطوّل: خذ الأغراض الثمينة واخرج قبل وصول الشرطة، ثم بعها عند الـ Fence واخرج من Looty Bay ليزول عنك لقب مجرم.\nأما بيوت اللاعبين الآخرين فتُقتحم بطريقة مختلفة (Decoders) — ابحث: «كيف أهاجم قاعدة لاعب».',
        en: 'City houses (Looty Bay):\n1) Enter the city without your mask (as a Civilian) and scout the house, the exits and where police are before anything else.\n2) Park close, facing your escape route, then put on the Mask to become a Criminal.\n3) Check security before entering: the security panel on the wall and the alarm. Disable the alarm first so residents cannot call the police.\n4) If you carry a weapon, keep residents at gunpoint so they cannot raise the alarm.\n5) Search cabinets and drawers, and use a Lockpick for locked rooms or doors.\n6) Do not linger: grab the valuables and leave before police arrive, sell at the Fence, then leave Looty Bay to clear the Criminal status.\nOther players’ houses are raided a different way (Decoders) — search: “how to raid a player base”.' },
      tags: { ar: 'اسرق بيت سرقه منزل اقتحام انذار قناع مجرم لوكبيك قفل', en: 'rob house steal home break in burglary alarm mask criminal lockpick looty bay' } },

    { id: 'rr_raid_base', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أهاجم قاعدة أو بيت لاعب آخر؟', en: 'How do I raid another player’s base or house?' },
      a: {
        ar: 'تحتاج Decoders (أجهزة تفك نظام الأمان) وعددها يعتمد على قوة دفاع المبنى.\n1) سافر لمستوطنة لاعب خارج Looty Bay واختر مبنى ضعيف الدفاع (كراج أو معمل كيماويات أسهل من القصر).\n2) ابحث عن لوحة الـ Security System على الجدار الخارجي للمبنى.\n3) استخدم Decoder واحد تلو الآخر (كل واحد يستغرق 12 ثانية ويُستهلك) حتى تصل نقاط الدفاع إلى صفر.\n4) بعد نجاح الاختراق تصبح الأبواب والبوابات والنوافذ مفتوحة مؤقتًا: ادخل وخذ ما تقدر عليه.\n5) للخزائن المحمية تحتاج Master Key.\n6) اخرج بسرعة: صاحب البيت يقدر يصلّح نظام الأمان فيُقفل عليك، وقد يكون عنده Alarm يخبره هو وعشيرته.\nكل مبنى له نظام أمان مستقل: اختراق البيت لا يفتح الكراج أو المخزن. وإذا قتلك لاعب أثناء الهجوم تخسر معداتك.',
        en: 'You need Decoders (tools that weaken a building’s Security System); how many depends on the building’s defence.\n1) Travel to a player settlement outside Looty Bay and pick a weakly defended building (a garage or chemical lab is easier than a mansion).\n2) Find the Security System panel on the building’s outside wall.\n3) Use Decoders one after another (each takes 12 seconds and is consumed) until the defence points reach zero.\n4) After the breach the doors, gates and windows are open for a while: go in and take what you can.\n5) Protected safes need a Master Key.\n6) Leave quickly: the owner can repair the security system and lock you out, and an Alarm may warn the owner and their clan.\nEvery building has its own Security System: hacking a house does not open the garage or warehouse. If a player kills you during the raid you lose your gear.' },
      tags: { ar: 'هاجم قاعده لاعب اقتحام بيت ديكودر نظام امان raid base player decoder', en: 'raid player base house decoder security system breach hack mansion garage' } },

    { id: 'rr_get_decoders', game: 'robrun', src: SRC_RR,
      q: { ar: 'من أين أحصل على Decoders؟', en: 'How do I get Decoders?' },
      a: {
        ar: '• Uncommon Decoder: من المسار المجاني في Battle Pass (Season 1: Pure Chemistry) الصفحة 3، أو يظهر كغنيمة عشوائية. أكمل مهام في Looty Bay لتجمع عملة الموسم.\n• Epic Decoder: من تاجر المقايضة خلف «الباب المشبوه» داخل Lenny’s Motel:\n   - 3 Uncommon Decoders + ‎$10,000 = Epic Decoder واحد.\n   - أو كاميرا Action Camera (Epic) ممتلئة = Epic Decoder واحد.\n• Legendary Decoder: لا توجد طريقة مؤكدة للحصول عليه حاليًا.\nلا تبع الـ Uncommon Decoders كغنائم عادية لأنك تحتاجها للمقايضة.\nقوة الاختراق: Uncommon = 1 نقطة، Epic = 3 نقاط، Legendary = 5 نقاط.',
        en: '• Uncommon Decoder: from the free track of the Season 1: Pure Chemistry Battle Pass (page 3), or as random loot. Complete jobs in Looty Bay to earn Season Currency.\n• Epic Decoder: from the barter trader behind the “Suspicious Door” inside Lenny’s Motel:\n   - 3 Uncommon Decoders + $10,000 = 1 Epic Decoder.\n   - Or a full Epic Action Camera = 1 Epic Decoder.\n• Legendary Decoder: no confirmed way to get one right now.\nDo not sell Uncommon Decoders as normal loot — you need them for the barter.\nBreaching strength: Uncommon = 1 point, Epic = 3, Legendary = 5.' },
      tags: { ar: 'ديكودر ديكودرز احصل مقايضه ليني موتيل باتل باس', en: 'decoder decoders get obtain barter lenny motel battle pass epic uncommon legendary' } },

    { id: 'rr_decoder_count', game: 'robrun', src: SRC_RR,
      q: { ar: 'كم Decoder أحتاج لاقتحام مبنى؟', en: 'How many Decoders do I need to raid a building?' },
      a: {
        ar: 'عدد Epic Decoders اللازمة (بدون فيوزات ← الحد الأقصى):\n• Trailer: 2 ← 17\n• Small House: 5 ← 50\n• Mansion: 10 ← 80\n• Car Garage: 2 ← 12 · Large Car Garage: 2 ← 22\n• Warehouse: 4 ← 29 · Workshop: 2 ← 17 · Grow Room: 2 ← 17\n• Chemical Laboratory: 1 ← 11\n• الأسوار: Mesh 1 ← 6 · Metal 2 ← 12 · Concrete 4 ← 19\nكل Electronic Fuse يضيف دفاعًا: Uncommon +1 · Epic +3 · Legendary +5. مثال: بيت صغير دفاعه 15 ومعه 10 فيوزات Epic يصبح 45، فتحتاج 15 Epic Decoder.\nنصيحة: في أول مرة اختر مبنى ضعيفًا ولا تهاجم أكبر قصر.',
        en: 'Epic Decoders needed (no fuses → maximum defence):\n• Trailer: 2 → 17\n• Small House: 5 → 50\n• Mansion: 10 → 80\n• Car Garage: 2 → 12 · Large Car Garage: 2 → 22\n• Warehouse: 4 → 29 · Workshop: 2 → 17 · Grow Room: 2 → 17\n• Chemical Laboratory: 1 → 11\n• Fences: Mesh 1 → 6 · Metal 2 → 12 · Concrete 4 → 19\nEach Electronic Fuse adds defence: Uncommon +1 · Epic +3 · Legendary +5. Example: a Small House has 15 defence; with 10 Epic Fuses it becomes 45, so you need 15 Epic Decoders.\nTip: for your first raid pick a weak building, not the biggest mansion.' },
      tags: { ar: 'كم عدد ديكودر احتاج مبنى كراج قصر بيت صغير فيوز دفاع', en: 'how many decoders needed building garage mansion small house fuse defense defence' } },

    { id: 'rr_master_key', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أفتح الخزائن (Safes) أثناء الاقتحام؟', en: 'How do I open safes during a raid?' },
      a: {
        ar: 'دخول المبنى لا يفتح كل شيء: الخزائن والصناديق المحمية تحتاج Master Key.\n1) افتح بحث الـ Lockpick.\n2) ادخل Trade Laptop من المستوى الثاني (Tier II).\n3) ادفع ‎$50,000 لبحث الـ Master Key.\n4) اشترِ المفتاح بـ ‎$55,000.\n5) خذه معك عند اقتحام أي قاعدة فيها تخزين محمي.\nلا تصرف كل فلوسك على الـ Decoders قبل ما تتأكد أنك تقدر تشتري المفتاح.',
        en: 'Getting inside does not open everything: protected safes and containers need a Master Key.\n1) Unlock the Lockpick research.\n2) Use a Tier II Trade Laptop.\n3) Spend $50,000 to research the Master Key.\n4) Buy the key for $55,000.\n5) Bring it when raiding a base with protected storage.\nDo not spend all your money on Decoders before making sure you can afford the key.' },
      tags: { ar: 'خزنه خزائن مفتاح ماستر فتح قفل لوكبيك', en: 'safe safes master key open unlock lockpick vault storage' } },

    { id: 'rr_evict', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أطرد لاعب وآخذ قاعدته؟', en: 'How do I evict a player and take their base?' },
      a: {
        ar: 'تحتاج Eviction Right وهو غير الاقتحام العادي ويحتاج موارد كثيرة:\n1) اجمع 50 Epic Decoder.\n2) بدّلها بـ Eviction Right عند Lenny’s Motel.\n3) سافر لقطعة اللاعب.\n4) اخترق كل أنظمة الأمان (Security Systems) في قاعدته.\n5) طبّق الـ Eviction Right على الـ Plot Plan.\n6) أكمل الطرد لإخراج المالك وأخذ جزء من الممتلكات.\nالاقتحام العادي يسمح لك بالدخول والسرقة فقط ولا ينقل الملكية.',
        en: 'You need an Eviction Right, which is separate from a normal raid and costs a lot:\n1) Collect 50 Epic Decoders.\n2) Exchange them for an Eviction Right at Lenny’s Motel.\n3) Travel to the player’s plot.\n4) Hack every Security System on their base.\n5) Apply the Eviction Right to the Plot Plan.\n6) Complete the eviction to remove the owner and take part of the property.\nAn ordinary raid only lets you enter and steal — it does not transfer ownership.' },
      tags: { ar: 'طرد اخلاء لاعب قاعده ملكيه', en: 'evict eviction player base take over plot plan' } },

    { id: 'rr_escape_police', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أهرب من الشرطة في ROB RUN؟', en: 'How do I escape the police in ROB RUN?' },
      a: {
        ar: 'الشرطة لاعبون حقيقيون: يطاردونك ويسدّون الطرق ويعتقلونك أو يقبلون رشوة.\n• قبل السرقة: خطّط لطريق الهروب وأوقف السيارة باتجاهه.\n• عطّل إنذارات البيوت وامنع السكان من الاتصال بالشرطة (بالتهديد بالسلاح).\n• اسرق بسرعة واخرج، ولا تطوّل لأجل غرض إضافي.\n• إذا حاصرتك الشرطة ولا يوجد مهرب: الاستسلام (Surrender) أفضل من الموت — تُصادَر حقيبتك لكنك تحتفظ بالمعدات المرتدية.\n• تقدر تعرض رشوة من رصيدك البنكي، لكن الضابط هو من يقرر.\n• خلع القناع لا يزيل صفة المجرم؛ لازم تغادر Looty Bay.\n• ارتفاع الـ Notoriety يرفع سعر البيع عند الـ Fence لكن يجلب شرطة أكثر.',
        en: 'Police are real players: they chase you, block roads, arrest you or accept bribes.\n• Before robbing: plan your escape route and park facing it.\n• Disable house alarms and stop residents from calling the police (keep them at gunpoint).\n• Be quick and leave — do not linger for one more item.\n• If police corner you with no escape, Surrendering is better than dying — your bag is confiscated but you keep equipped gear.\n• You can offer a bribe from your bank balance, but the officer decides.\n• Taking off the mask does not remove Criminal status; you must leave Looty Bay.\n• Higher Notoriety improves Fence payouts but attracts more police.' },
      tags: { ar: 'اهرب شرطه بوليس هروب استسلام رشوه مطاردة', en: 'escape cops police flee run away surrender bribe chase notoriety' } },

    { id: 'rr_lose_on_death', game: 'robrun', src: SRC_RR,
      q: { ar: 'ماذا أخسر لو متُّ أو اعتقلتني الشرطة؟', en: 'What do I lose if I die or get arrested?' },
      a: {
        ar: '• تموت كمدني داخل Looty Bay: تحتفظ بمحتوى الحقيبة والمعدات.\n• تموت كمجرم داخل Looty Bay: تخسر المخزون والمعدات.\n• تستسلم للشرطة: تُصادَر حقيبتك وتحتفظ بالمعدات المرتدية.\n• تموت خارج Looty Bay: تخسر ما تحمله من مخزون ومعدات.\nلهذا لا تحمل أشياء ثمينة بدون داعي.',
        en: '• Die as a Civilian in Looty Bay: you keep your bag contents and equipped gear.\n• Die as a Criminal in Looty Bay: you lose your inventory and equipped gear.\n• Surrender to police: your bag is confiscated, you keep equipped gear.\n• Die outside Looty Bay: you lose your carried inventory and gear.\nSo do not carry valuables you do not need.' },
      tags: { ar: 'موت اموت مت خسر اخسر عقوبه اعتقال استسلام', en: 'die death lose lost penalty arrest surrender respawn' } },

    { id: 'rr_first_money', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أكسب أول فلوس في ROB RUN؟', en: 'How do I make my first money in ROB RUN?' },
      a: {
        ar: '1) أكمل المقدمة وخذ سيارة مجانية من الـ Parking Terminal (الإيجار مجاني إذا ما عندك سيارة).\n2) ابدأ بسرقة المتاجر الصغيرة القريبة، واختر متجرًا ما حوله لاعبون.\n3) حدّد طريق الهروب، ثم البس القناع، وخلّ الموظفين تحت التهديد، وخذ النقود والأشياء الثمينة.\n4) ارجع لسيارتك واخرج قبل وصول الشرطة.\n5) بع الغنائم عند الـ Fence، ولا تنسَ تأخذ الكاش من الطاولة بعد البيع.\n6) غادر Looty Bay ثم خزّن الكاش عند Lenny.\nيمكنك أيضًا تفتيش حاويات القمامة (Dumpsters) لكاش إضافي. اجعل السرقات قصيرة: ربح قليل وآمن أفضل من خسارة كل شيء.',
        en: '1) Finish the intro and rent a free car at a Parking Terminal (free if you have no active vehicle).\n2) Start with small nearby stores, one with no players around.\n3) Plan the escape route, put on the mask, keep employees at gunpoint and grab the cash and valuables.\n4) Return to the car and leave before police arrive.\n5) Sell the loot at a Fence — and remember to pick up the cash from the counter after the sale.\n6) Leave Looty Bay, then stash the cash with Lenny.\nYou can also search Dumpsters for extra cash. Keep robberies short: a small safe profit beats losing everything.' },
      tags: { ar: 'اول فلوس مال كاش اكسب ربح مبتدا بدايه متجر محل', en: 'first money cash earn start beginner store shop dumpster' } },

    { id: 'rr_fence', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أبيع الغنائم المسروقة (Fence)؟', en: 'How do I sell stolen loot (Fence)?' },
      a: {
        ar: '1) افتح الخريطة وابحث عن فان الـ Fence المعلّم بعلامة الدولار.\n2) اذهب إليه بالغنائم وبعها.\n3) خذ النقود من الطاولة بعد إتمام البيع (لا تدخل مباشرة في مخزونك، ولاعب آخر قد يسرقها).\n4) غادر Looty Bay لتزيل صفة المجرم.\n5) ارجع لـ Lenny’s Motel وخزّن الكاش. ملاحظة: Lenny يخزّن الكاش وليس الأغراض المسروقة.',
        en: '1) Open the map and find the Fence van marked with a dollar sign.\n2) Go there with your loot and sell it.\n3) Pick up the cash from the counter after the sale (it does not go straight into your inventory, and another player can steal it).\n4) Leave Looty Bay to clear Criminal status.\n5) Return to Lenny’s Motel and store the cash. Note: Lenny stores cash, not stolen goods.' },
      tags: { ar: 'بيع غنائم مسروقات فينس تصريف', en: 'sell loot stolen goods fence buyer' } },

    { id: 'rr_launder', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أغسل الأموال وأحمي فلوسي؟', en: 'How do I launder money and keep my cash safe?' },
      a: {
        ar: 'الكاش في جيبك قد يُسرق أو يُصادَر، أما مال البنك فمحمي من اللاعبين، لكن المال المسروق لازم يُغسل أولًا.\n1) افتح حسابًا في Looty Bay Bank وأنت مدني.\n2) أجّر قطعة أرض وابنِ قاعدتك.\n3) ابنِ أو استخدم Laundering Desk في قاعدتك.\n4) ضع الكاش «المتسخ» في المكتب وانتظر انتهاء المعالجة.\n5) ينتقل المال إلى حسابك البنكي، وتسحب من الـ ATM وقت الحاجة.\nقبل أن تملك قاعدة: خزّن الكاش عند Lenny’s Motel بين كل سرقة وأخرى.',
        en: 'Cash in your inventory can be stolen or confiscated; bank money is protected from players, but stolen cash must be laundered first.\n1) Open an account at Looty Bay Bank as a Civilian.\n2) Rent a plot and build your base.\n3) Build or use a Laundering Desk at your base.\n4) Put the dirty cash in the desk and wait for it to process.\n5) The money moves to your bank account; withdraw from an ATM when needed.\nBefore you own a base: stash cash at Lenny’s Motel between robbery runs.' },
      tags: { ar: 'غسيل غسل اموال فلوس بنك حساب حماية', en: 'launder laundering money cash bank account safe protect desk' } },

    { id: 'rr_base_plot', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أستأجر أرض وأبني قاعدتي الأولى؟', en: 'How do I rent a plot and build my first base?' },
      a: {
        ar: '1) افتح الخريطة العامة وابحث عن مستوطنة (Settlement) لها مالك وفيها قطع للإيجار.\n2) اشترِ/ابحث عن Land Plot Title يناسب متطلبات المنطقة من Lenny’s Black Market أو Trade Laptop (إيجار المستوى 1 صار يحتاج مستندات بدل النقود).\n3) سافر للمستوطنة وابحث عن قطعة فاضية.\n4) تفاعل مع لافتة الإيجار وأكمل الاتفاق.\n5) افتح قائمة البناء وضع بيتك والمرافق الأساسية.\nابدأ بـ: تخزين، Workbench، وLaundering Desk. القاعدة تصبح نقطة الإحياء لكنها ليست آمنة تمامًا — يمكن لللاعبين مهاجمتها.',
        en: '1) Open the global map and find a Settlement with an owner and plots for rent.\n2) Get a Land Plot Title matching the district at Lenny’s Black Market or a Trade Laptop (Tier 1 rentals now need documents instead of cash).\n3) Travel to the settlement and find a vacant plot.\n4) Interact with the rental sign and complete the agreement.\n5) Open the build menu and place your house and essential facilities.\nStart with storage, a Workbench and a Laundering Desk. Your base becomes a respawn point but it is not fully safe — other players can raid it.' },
      tags: { ar: 'ارض قطعه ايجار قاعده ابني بناء مستوطنه عقار', en: 'plot land rent base build settlement property first base' } },

    { id: 'rr_server_wipe', game: 'robrun', src: SRC_RR,
      q: { ar: 'أي سيرفر أختار؟ ومتى يتم المسح الأسبوعي؟', en: 'Which server should I choose, and when is the weekly wipe?' },
      a: {
        ar: '• اختر سيرفرًا جديدًا نسبيًا؛ اللاعبون القدامى يكون عندهم سلاح وسيارات أفضل.\n• تُفتح سيرفرات جديدة يوميًا: أوروبا 5 مساءً UTC، وشرق أمريكا 8 مساءً بتوقيت شرق أمريكا.\n• كل 7 أيام يمسح نظام Federal Raid السيرفر: تضيع الأموال والأسلحة والممتلكات، ويبقى التجميل وهوية الشخصية وإكمال المقدمة وسجل السجن/Authority.\n• اللعب مع الأصدقاء: الفريق حتى 3 لاعبين، ولازم يدخلوا نفس السيرفر قبل الاستثمار في عقار.\n• إذا قرب المسح لا تصرف كثيرًا على عقار جديد.',
        en: '• Choose a relatively new server; older players already have better weapons and vehicles.\n• New servers open daily: Europe 5 PM UTC and East US 8 PM Eastern.\n• Every 7 days the Federal Raid system wipes the server: money, weapons and property are lost; cosmetics, character identity, tutorial completion and jail time/Authority carry over.\n• Playing with friends: parties support up to 3 players and everyone must join the same server before investing in property.\n• If the wipe is close, do not spend heavily on a new property.' },
      tags: { ar: 'سيرفر مسح اسبوعي اصدقاء فريق اختار', en: 'server wipe reset weekly federal raid friends party choose' } },

    { id: 'rr_bank', game: 'robrun', src: SRC_RR,
      q: { ar: 'كيف أسرق البنك (Bank Vault)؟', en: 'How do I rob the bank vault?' },
      a: {
        ar: 'سرقة خزنة البنك هي «السرقة الكبرى» وتحتاج تخطيطًا مسبقًا. العناصر المطلوبة حسب الأدلة: Drill و Mini Drill و ID Card. جهّزها قبل الذهاب، وخطّط لطريق الهروب، وخذ معك ما يكفي من المعدات. لا تحمل معك أغراضًا ثمينة بدون داعٍ لأنك تخسرها إن متّ.',
        en: 'The bank vault is the big heist and needs careful planning. Items required according to the guides: a Drill, a Mini Drill and an ID Card. Prepare them before you go, plan your escape route and bring enough equipment. Do not carry valuables you do not need — you lose them if you die.' },
      tags: { ar: 'بنك خزنه خزينه مثقاب سرقه كبرى', en: 'bank vault drill mini drill id card heist' } },

    { id: 'rr_beginner', game: 'robrun', src: SRC_RR,
      q: { ar: 'نصائح للمبتدئين في ROB RUN', en: 'Beginner tips for ROB RUN' },
      a: {
        ar: '• ابدأ على سيرفر جديد.\n• استخدم السيارة المجانية من الـ Parking Terminal ولا تشترِ سيارة مبكرًا.\n• اكشف المكان قبل السرقة (المخارج واللاعبون والهروب) قبل أن تلبس القناع.\n• اجعل السرقات قصيرة وبع الغنائم بعد كل جولة.\n• لا تقاتل كل لاعب، وخصوصًا وأنت تحمل غنائم.\n• خزّن الكاش عند Lenny إلى أن تبني Laundering Desk.\n• اشترِ المعدات المفيدة قبل الأسلحة الغالية: مسدس بسيط، ترقية الحقيبة، Lockpick، درع.\n• وفّر لأول قطعة أرض، فهي تفتح التخزين والتصنيع والغسيل.\n• جرّب العمل كشرطي إذا كانت السرقة صعبة عليك.',
        en: '• Start on a fresh server.\n• Use the free car from the Parking Terminal; do not buy a car early.\n• Scout before robbing (exits, players, escape) and only then put on the mask.\n• Keep robberies short and sell loot after each run.\n• Do not fight every player, especially while carrying loot.\n• Stash cash with Lenny until you build a Laundering Desk.\n• Buy useful gear before expensive weapons: a basic pistol, a bag upgrade, a Lockpick, body armor.\n• Save for your first plot — it unlocks storage, crafting and laundering.\n• Try police work if robbing is hard for you.' },
      tags: { ar: 'نصائح نصايح مبتدا مبتدئين بدايه تعليم شرح اللعبه', en: 'beginner tips guide start newbie tutorial how to play' } }
  ];

  /* ---------------------------------------------------------------- build the searchable list ---------------------------------------------------------------- */
  let index = null;
  function build() {
    if (index) return index;
    index = [];
    KB.forEach((e) => {
      index.push({
        kind: 'kb', id: e.id, game: e.game, ent: e,
        tags: analyse((e.tags.ar || '') + ' ' + (e.tags.en || '')),
        qa: analyse((e.q.ar || '') + ' ' + (e.q.en || '')),
        aa: analyse((e.a.ar || '') + ' ' + (e.a.en || ''))
      });
    });
    try {                                                                              // every GTA V lesson step is searchable too
      Object.keys(GUIDE_DATA || {}).forEach((g) => {
        let n = 0;
        GUIDE_DATA[g].chapters.forEach((c) => c.steps.forEach((s) => {
          index.push({ kind: 'step', id: g + '_' + (n++), game: g, ent: { chap: c.t, t: s.t, d: s.d, k: s.k },
            tags: analyse(''), qa: analyse((s.t.ar || '') + ' ' + (s.t.en || '')), aa: analyse((s.d.ar || '') + ' ' + (s.d.en || '')) });
        }));
      });
    } catch (e) { /* GUIDE_DATA not loaded: knowledge base only */ }
    return index;
  }

  function score(q, it) {
    let sc = 0, hit = 0;
    const byWords = q.concepts.size === 0;           // unknown words only count when the question has no known concept
    q.concepts.forEach((c) => {
      if (it.tags.concepts.has(c)) { sc += 3; hit++; }
      else if (it.qa.concepts.has(c)) { sc += 2; hit++; }
      else if (it.aa.concepts.has(c)) { sc += 1; hit++; }
    });
    q.words.forEach((w) => {
      if (it.tags.words.has(w) || it.qa.words.has(w)) sc += 2; else if (it.aa.words.has(w)) sc += 1; else return;
      if (byWords) hit++;
    });
    return { sc, hit };
  }

  /* search(text) -> { game, results:[{ kind, game, gameName:{ar,en}, title:{ar,en}, body:{ar,en}, src, chap, k, score }] } */
  function search(text) {
    const q = analyse(text), idx = build();
    const out = [];
    const need = q.concepts.size || q.words.size;
    if (!need && !q.games.size) return { empty: true, results: [] };
    idx.forEach((it) => {
      if (q.games.size && !q.games.has(it.game)) return;                              // the player named a game: stay inside it
      let s = 0;
      if (need) { const r = score(q, it); if (r.hit === 0 || r.hit < Math.ceil(need * 0.6)) return; s = r.sc + r.hit * 2; }
      else s = it.kind === 'kb' ? 1 : 0;                                              // only a game name: show that game's guide topics
      if (!need && it.kind !== 'kb') return;
      if (need && s < 3) return;
      out.push({ it, s });
    });
    out.sort((a, b) => b.s - a.s);
    const top = out.length ? out[0].s : 0;
    const keep = need ? out.filter((o) => o.s >= top * 0.7).slice(0, 4) : out.slice(0, 20);   // best matches only; a game name alone lists all its topics
    const results = keep.map((o) => {
      const it = o.it, g = GAMES[it.game] || { name: { ar: it.game, en: it.game } };
      if (it.kind === 'kb') return { kind: 'kb', id: it.id, game: it.game, gameName: g.name, title: it.ent.q, body: it.ent.a, src: it.ent.src, score: o.s };
      return { kind: 'step', id: it.id, game: it.game, gameName: g.name, title: it.ent.t, body: it.ent.d, chap: it.ent.chap, k: it.ent.k, score: o.s };
    });
    return { empty: false, results, game: q.games.size ? [...q.games][0] : null };
  }

  const SUGGEST = [
    { ar: 'كيف أسرق بيت في ROB RUN', en: 'how to rob a house in ROB RUN' },
    { ar: 'كيف أهاجم قاعدة لاعب', en: 'how to raid a player base' },
    { ar: 'من أين أحصل على ديكودر', en: 'how to get decoders' },
    { ar: 'كيف أهرب من الشرطة', en: 'how to escape the police' },
    { ar: 'غسيل الأموال', en: 'how to launder money' },
    { ar: 'التصويب والتغطية في GTA V', en: 'aiming and cover in GTA V' }
  ];

  const api = { search, SUGGEST, KB, GAMES, _analyse: analyse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
