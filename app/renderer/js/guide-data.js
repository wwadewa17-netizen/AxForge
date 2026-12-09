'use strict';
/* AxForge — Game Guide content (no AI, no API: everything is written here and works offline).
   One game = one entry.  Each chapter has steps; a step = { t: title, d: explanation, k: [keys shown as chips] } in Arabic (ar) and English (en).
   To add a game: add its entry here + its process names in main/guide.js (GAMES) + a card in js/guide-ui.js (CATALOG). */
const GUIDE_DATA = {
  gta5: {
    name: { ar: 'جي تي أي 5', en: 'GTA V' },
    chapters: [
      { id: 'basics', t: { ar: '١) الأساسيات والتحكم', en: '1) Basics & controls' }, steps: [
        { t: { ar: 'الحركة والجري والقفز', en: 'Moving, sprinting, jumping' },
          d: { ar: 'تحرّك بأزرار الأسهم W A S D وحرّك الماوس لتدير الكاميرا. اضغط Shift للجري، وكرّر الضغط عليه لتجري أسرع، وSpace للقفز. الجري يستهلك الستامينا فيتحسّن مع الوقت.', en: 'Move with W A S D and turn the camera with the mouse. Hold Shift to run (tap it repeatedly to run faster) and press Space to jump. Running trains your stamina, so it improves with use.' },
          k: ['W A S D', 'Shift', 'Space'] },
        { t: { ar: 'التصويب وإطلاق النار والتغطية', en: 'Aiming, shooting, cover' },
          d: { ar: 'كليك يمين للتصويب وكليك يسار لإطلاق النار، وR لإعادة التعبئة. اضغط Q بجانب جدار أو سيارة لتحتمي خلفه (تغطية)، ومن التغطية صوّب وأطلق ثم عد للاحتماء. التغطية أهم مهارة للنجاة في الاشتباكات.', en: 'Right mouse button aims, left mouse button fires, R reloads. Press Q next to a wall or car to take cover, aim and shoot from cover, then duck back. Cover is the most important survival skill in firefights.' },
          k: ['RMB', 'LMB', 'R', 'Q'] },
        { t: { ar: 'عجلة الأسلحة', en: 'The weapon wheel' },
          d: { ar: 'اضغط مطولًا على Tab لفتح عجلة الأسلحة، حرّك الماوس نحو السلاح ثم أفلت Tab. الأسلحة مقسّمة لفئات (مسدسات، رشاشات، بنادق، قنابل...). اشترِ الذخيرة والأسلحة من متاجر Ammu-Nation.', en: 'Hold Tab to open the weapon wheel, move the mouse toward a weapon and release. Weapons are grouped by category (pistols, SMGs, rifles, explosives...). Buy weapons and ammo at Ammu-Nation stores.' },
          k: ['Tab'] },
        { t: { ar: 'السيارات والقيادة', en: 'Vehicles and driving' },
          d: { ar: 'اقترب من أي سيارة واضغط F للركوب. W للتسارع وS للفرامل والرجوع للخلف وSpace للفرامل اليدوية. H للإضاءة وE للزمور. اضغط V لتبديل زاوية الكاميرا. تمسّك بالطريق في البداية لأن الاصطدام يضرّ السيارة وقد يرفع مستوى المطلوب.', en: 'Walk up to any car and press F to get in. W accelerates, S brakes and reverses, Space is the handbrake. H toggles headlights and E is the horn. Press V to change the camera view. Stay on the road at first: crashes damage the car and can attract police.' },
          k: ['F', 'W / S', 'Space', 'V'] },
        { t: { ar: 'الهاتف', en: 'The phone' },
          d: { ar: 'اضغط السهم للأعلى لفتح الهاتف. منه تتصل بالشخصيات وتستخدم الإنترنت (للأسهم والمتاجر) وتلتقط صور السيلفي وتفتح الكاميرا والأخبار. وللرجوع اضغط Backspace.', en: 'Press the Up arrow to open the phone. From it you call characters, use the internet (stocks and shops), take selfies, open the camera and read the news. Press Backspace to go back.' },
          k: ['↑'] },
        { t: { ar: 'الخريطة ونقطة الوصول (GPS)', en: 'Map and GPS waypoint' },
          d: { ar: 'اضغط Esc ثم تبويب «الخريطة». ضع المؤشر على أي مكان واضغط Enter لوضع نقطة وصول، وسيظهر لك مسار أرجواني على الرادار أثناء القيادة. أيقونات الحروف على الخريطة هي المهمات الرئيسية.', en: 'Press Esc, then open the Map tab. Hover any place and press Enter to set a waypoint; a purple route then shows on your radar while driving. The letter icons on the map are story missions.' },
          k: ['Esc', 'Enter'] },
        { t: { ar: 'فهم الشاشة (HUD)', en: 'Reading the HUD' },
          d: { ar: 'الرادار أسفل اليسار: الشريط الأحمر صحتك، والأزرق الدرع، والشريط الأبيض/الأصفر في الوسط قدرتك الخاصة. فوق يمين الشاشة ترى نقودك. الصحة تتجدد ببطء مع الوقت، والدرع تشتريه من Ammu-Nation.', en: 'The radar bottom-left shows your health (red) and armor (blue) arcs and your special ability. Your cash is top-right. Health regenerates slowly over time; armor is bought at Ammu-Nation.' } }
      ] },
      { id: 'story', t: { ar: '٢) بداية القصة والشخصيات الثلاث', en: '2) Story start & the three characters' }, steps: [
        { t: { ar: 'البداية: المهمة التمهيدية', en: 'The start: the prologue' },
          d: { ar: 'اللعبة تبدأ بمشهد سرقة بنك (مهمة Prologue) تتعلّم فيها الحركة والتصويب والتغطية، ثم تنتقل لعام 2013 مع فرانكلين. اتبع التعليمات الظاهرة أعلى الشاشة وتجاوز المشاهد السينمائية بالضغط على Space إن أردت.', en: 'The game opens with a bank-robbery prologue that teaches movement, aiming and cover, then jumps to 2013 with Franklin. Follow the on-screen prompts at the top; press Space to skip cutscenes if you want.' },
          k: ['Space'] },
        { t: { ar: 'كيف تبدأ مهمة', en: 'How to start a mission' },
          d: { ar: 'المهمات الرئيسية تظهر على الخريطة كدوائر بحرف الشخصية: فرانكلين (أخضر F)، مايكل (أزرق M)، تريفور (برتقالي T). اذهب للدائرة وادخلها. بعد بدء المهمة يظهر الهدف أعلى اليسار بلون أصفر، وفي الرادار نقطة صفراء توضّح المكان.', en: 'Story missions appear on the map as lettered circles: Franklin (green F), Michael (blue M), Trevor (orange T). Drive into the circle to start. During a mission the objective shows top-left and a yellow blip on the radar marks where to go.' },
          k: ['F', 'M', 'T'] },
        { t: { ar: 'تبديل الشخصيات', en: 'Switching characters' },
          d: { ar: 'عندما تتوفر الشخصيات الثلاث، اضغط مطولًا Left Alt لفتح عجلة التبديل واختر الشخصية بالماوس. تقدر تبدّل في أي وقت خارج المهمات، وأحيانًا داخلها حين تظهر أيقونة التبديل. كل شخصية لها بيت وسيارة ومال خاص بها.', en: 'Once all three are unlocked, hold Left Alt to open the switch wheel and pick a character with the mouse. You can switch any time outside missions, and sometimes inside them when a switch prompt appears. Each has their own home, car and money.' },
          k: ['Left Alt'] },
        { t: { ar: 'القدرات الخاصة', en: 'Special abilities' },
          d: { ar: 'اضغط Caps Lock عندما يمتلئ الشريط. مايكل: إبطاء الوقت أثناء التصويب. فرانكلين: إبطاء الوقت أثناء القيادة لمناورات صعبة. تريفور: وضع الغضب (تقل الأضرار التي يتلقاها وتزيد قوته). تمتلئ القدرة بالقيام بأمور مثيرة كالرماية في الرأس والانجراف.', en: 'Press Caps Lock when the bar is full. Michael slows time while aiming. Franklin slows time while driving for tight manoeuvres. Trevor enters a rage (takes less damage, hits harder). The bar fills by doing stylish things like headshots and drifts.' },
          k: ['Caps Lock'] },
        { t: { ar: 'إعادة المهمة والميداليات', en: 'Replaying missions and medals' },
          d: { ar: 'إذا فشلت المهمة يعرض لك خيار إعادة المحاولة من آخر نقطة حفظ. وبعد إنهائها تقدر تعيدها من قائمة «Replay Mission» في قائمة الإيقاف، وتحصل على ميدالية ذهبية بتحقيق شروط إضافية مثل الدقة أو الوقت.', en: 'If you fail, you can retry from the last checkpoint. After finishing, replay any mission from the Pause menu (Replay Mission) and go for gold by meeting extra goals such as accuracy or time.' } },
        { t: { ar: 'حفظ اللعبة', en: 'Saving your game' },
          d: { ar: 'اللعبة تحفظ تلقائيًا بعد المهمات. للحفظ اليدوي اذهب إلى بيت أي شخصية (الأيقونة على الخريطة) وادخل وتفاعل مع السرير ثم اختر الحفظ. لا تغلق اللعبة أثناء ظهور أيقونة الحفظ الدوّارة.', en: 'The game autosaves after missions. To save manually, visit any character’s safehouse (marked on the map), use the bed and choose to save. Do not close the game while the spinning save icon is on screen.' } }
      ] },
      { id: 'money', t: { ar: '٣) المال والتطور', en: '3) Money & progression' }, steps: [
        { t: { ar: 'السرقات الكبرى (Heists)', en: 'Heists' },
          d: { ar: 'السرقات هي أكبر مصدر للمال في القصة. قبل التنفيذ تُخطّط مع ليستر: تختار الأسلوب (مثلًا في سرقة المجوهرات: الهادئ أو الصاخب) وتختار الطاقم (سائق، قناص/مسلّح، مخترق). الطاقم الأفضل يأخذ نسبة أكبر من الغنيمة لكنه يضمن نجاحًا أعلى. جهّز المرحلة التحضيرية كاملة قبل الموعد.', en: 'Heists are the biggest story payouts. You plan with Lester: pick the approach (e.g. the jewel store job can be done quietly or loudly) and choose your crew (driver, gunman, hacker). Better crew take a larger cut but raise your chance of success. Finish every prep mission before the heist day.' } },
        { t: { ar: 'البورصة (الأسهم)', en: 'The stock market' },
          d: { ar: 'من الهاتف افتح الإنترنت ثم BAWSAQ أو LCN. في مهمات الاغتيال التي يعطيها ليستر، اشترِ أسهم الشركة المنافسة للهدف قبل المهمة، وبعد تنفيذها وارتفاع السعر بِع الأسهم. هذه من أسرع طرق جمع المال في القصة. الاستثمار يستخدم مال الشخصية التي تلعب بها حاليًا.', en: 'Open the phone’s internet, then BAWSAQ or LCN. During Lester’s assassination missions, buy shares in the target’s rival company before you carry out the job, then sell after the price jumps. It is one of the fastest ways to earn in story mode. Investments use the active character’s money.' } },
        { t: { ar: 'الغرباء والمخلوقات (Strangers & Freaks)', en: 'Strangers & Freaks' },
          d: { ar: 'الأيقونات البيضاء «?» على الخريطة مهمات جانبية قصيرة تعطي مالًا ومكافآت وتبني القصة. تُفتح تدريجيًا مع تقدمك. أنهِها حين تكون جاهزًا ولا تقلق إن فاتتك بعضها فغالبًا تبقى متاحة.', en: 'White “?” icons on the map are short side missions that give cash, rewards and extra story. They unlock as you progress. Do them when ready; most stay available if you miss them.' } },
        { t: { ar: 'المهارات والتدريب', en: 'Skills and training' },
          d: { ar: 'لكل شخصية مهارات: القيادة، الطيران، التصويب، القوة، التحمّل، سعة الرئة، التخفّي. تتحسّن بالممارسة، فاقفز وسبح وتمرّن لتتطور. افتح قائمة الإيقاف ثم الحالة (Stats) لرؤية مستوى كل مهارة. المهارات العالية تفيد في المهمات الصعبة.', en: 'Every character has skills: driving, flying, shooting, strength, stamina, lung capacity and stealth. They improve with use, so run, swim and train to raise them. Check each skill in the Pause menu stats. Higher skills help in harder missions.' } },
        { t: { ar: 'الممتلكات والأنشطة', en: 'Properties and activities' },
          d: { ar: 'تقدر شراء أعمال وعقارات من الإنترنت لها دخل ثابت، وتمارس أنشطة كالغولف والتنس واليوغا والسباقات لتحصل على مكافآت وتطوّر مهاراتك وتنمّي المهارات. اشترِ الممتلكات بعد أن يتوفّر لديك مال كافٍ ولا تصرف كل مالك على المقتنيات الأولى.', en: 'You can buy businesses and properties online that earn steady income, and play activities such as golf, tennis, yoga and races for rewards and skill gains. Buy properties only once you have enough cash and avoid spending everything on the first purchases.' } }
      ] },
      { id: 'police', t: { ar: '٤) الشرطة والنجاة', en: '4) Police & survival' }, steps: [
        { t: { ar: 'مستوى المطلوب (النجوم)', en: 'Wanted level (stars)' },
          d: { ar: 'عندما ترتكب جريمة تظهر النجوم بجانب النقود، وكل نجمة تعني قوة أكبر من الشرطة (من دوريات حتى مروحيات وجيش). كلما قللت اللفت للنظر وابتعدت عن مجال رؤية الشرطة، قلّت النجوم.', en: 'Crimes add stars near your cash; more stars mean stronger police (patrols, helicopters, even military). Staying out of sight of the police helps the stars drop.' } },
        { t: { ar: 'كيف تهرب من الشرطة', en: 'How to escape the police' },
          d: { ar: 'اخرج من الدائرة الزرقاء/الحمراء الوامضة على الرادار (منطقة البحث)، ثم اختبئ خارج مجال رؤيتهم (بين مبانٍ أو في زقاق أو تحت جسر) حتى تتوقف النجوم عن الوميض وتختفي. غيّر السيارة إن عُرفت، وتجنّب الطرق الرئيسية والمروحيات بالدخول تحت الجسور أو الأنفاق.', en: 'Leave the flashing blue/red search circle on the radar, then hide out of sight (between buildings, in an alley, under a bridge) until the stars stop flashing and vanish. Swap cars if yours was spotted, and use tunnels or bridges to lose helicopters.' } },
        { t: { ar: 'العلاج والدرع', en: 'Healing and armor' },
          d: { ar: 'الصحة تتجدد ببطء حتى نصفها تقريبًا، وللعلاج الكامل ادخل مستشفى أو تناول الأطعمة من المتاجر. الدرع يُشترى من Ammu-Nation أو يُلتقط أثناء المهمات. إذا مت تظهر عند أقرب مستشفى وتخسر بعض المال والأسلحة التي لم تكن معك.', en: 'Health regenerates only to a point; for a full heal visit a hospital or eat from shops. Armor is bought at Ammu-Nation or picked up in missions. If you die you respawn at a hospital and lose some cash.' } },
        { t: { ar: 'وضع التخفّي', en: 'Stealth mode' },
          d: { ar: 'اضغط Left Ctrl لتقف بوضع التخفّي وتحرّك ببطء بصمت. استخدمه عند الاقتراب من الحراس لتسقطهم بضربة صامتة أو لتتفادى رؤيتهم. الأسلحة المزوّدة بكاتم الصوت تقلل الضجيج في مهمات التسلل.', en: 'Press Left Ctrl to crouch into stealth and move slowly and quietly. Use it near guards to take them down silently or avoid being seen. Suppressed weapons reduce noise in stealth missions.' },
          k: ['Left Ctrl'] }
      ] },
      { id: 'online', t: { ar: '٥) أساسيات GTA Online', en: '5) GTA Online basics' }, steps: [
        { t: { ar: 'الدخول وإنشاء الشخصية', en: 'Getting in and creating your character' },
          d: { ar: 'من القائمة الرئيسية اختر GTA Online. تُنشئ شخصية وتبدأ بمشهد تمهيدي ثم تنتقل إلى لوس سانتوس. تحتاج حساب Rockstar وإنترنت مستقر. تأكد أن اللعبة في وضع النافذة أو النافذة بلا حواف إن أردت أن تظهر نافذة AxForge فوقها.', en: 'Choose GTA Online from the main menu. You create a character, watch the intro, then land in Los Santos. You need a Rockstar account and a stable connection. Use windowed or borderless mode if you want the AxForge overlay to show above the game.' } },
        { t: { ar: 'قائمة التفاعل (M)', en: 'The Interaction Menu (M)' },
          d: { ar: 'اضغط M لفتح قائمة التفاعل: منها تبدأ المهمات (Jobs)، تدعو الأصدقاء، تغيّر الملابس، تدير السيارات والأعمال، وتفعّل الوضع السلبي (Passive Mode) لتتجنب اللاعبين المعادين. تعلّم كل قوائمها لأنها محور اللعب في Online.', en: 'Press M to open the Interaction Menu: start Jobs, invite friends, change outfits, manage vehicles and businesses and switch on Passive Mode to avoid hostile players. Learn it well, it is the hub of Online.' },
          k: ['M'] },
        { t: { ar: 'جمع المال في البداية', en: 'Making early money' },
          d: { ar: 'ابدأ بالمهمات الأولى (من الاتصالات مثل Lamar وLester) والمهام المتكررة التي تعطي مالًا ثابتًا، وسباقات الطرق وأحداث Freemode. تجنّب أن تصرف مالك على السيارات الغالية قبل أن تفتح أول مصدر دخل مستمر.', en: 'Start with the first contact missions (Lamar, Lester and others), then repeatable Jobs, races and Freemode events for steady income. Avoid spending on expensive cars before you have a reliable source of money.' } },
        { t: { ar: 'الأعمال والسرقات الكبرى', en: 'Businesses and big heists' },
          d: { ar: 'لاحقًا تشتري الأعمال والممتلكات (مكتب، ورشة، نادي ليلي...) لتجني دخلًا ثابتًا. وسرقات Online (مثل كازينو دايموند وكايو بيريكو) تحتاج استعدادًا ومالًا لشراء متطلباتها، وبعضها يمكن لعبه منفردًا. ابدأ بالأرخص وتعلّم قبل أن تستثمر.', en: 'Later you buy businesses and properties (Office, Auto Shop, Nightclub...) for steady income. Online heists (such as the Diamond Casino and Cayo Perico) need preparation and money for their requirements, and some can be done solo. Start with the cheaper ones and learn before you invest.' } },
        { t: { ar: 'السلامة والحسابات', en: 'Safety and accounts' },
          d: { ar: 'لا تشارك بيانات حسابك مع أحد، واحذر من «أدوات الغش» ومواقع الأموال المجانية لأنها قد تؤدي لحظر الحساب. شراء العملة داخل اللعبة (Shark Cards) يكلّف مالًا حقيقيًا، وتستطيع جمع المال بدونها باللعب.', en: 'Never share your account details, and avoid cheat tools or “free money” sites: they can get your account banned. Shark Cards cost real money, but you can earn cash by playing without them.' } }
      ] }
    ]
  }
};
if (typeof module !== 'undefined') module.exports = GUIDE_DATA;
