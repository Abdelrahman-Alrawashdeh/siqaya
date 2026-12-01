export type Chapter = {key:string,no:string,title:string,body:string,tag?:string}
export type Copy = {
  eyebrow:string,headline:[string,string],lead:string,body:string,
  primary:string,secondary:string,secondaryHref:string,poster:string,scroll:string,
  storyTitle:string,chapters:Chapter[],chapterNav:string,illustrative:string,
  finalTitle:string,finalBody:string,finalCta:string,finalSecondary:string,
  steps:{title:string,body:string,href:string,link:string}[],howTitle:string,howEyebrow:string,
}

export const en:Copy = {
  eyebrow:'Precision agriculture',
  headline:['Intelligence in','Every Drop.'],
  lead:'Precision agriculture, powered by connected intelligence.',
  body:'SIQAYA joins soil and climate sensing, local irrigation rules and agricultural data, so every decision about water starts with evidence.',
  primary:'Explore the platform', secondary:'Discover our technology', secondaryHref:'/technology',
  poster:'Commercial greenhouse with cultivated rows and drip irrigation lines', scroll:'Scroll to follow the story',
  storyTitle:'From one drop to a decision.', chapterNav:'Story chapters', illustrative:'Illustrative',
  chapters:[
    {key:'drop',no:'01',title:'The Drop',body:'Water is the one input a crop cannot do without — and the easiest to misjudge. SIQAYA treats every irrigation as a measured decision, not a timetable.'},
    {key:'plant',no:'02',title:'The Plant',body:'Start with what the crop experiences: soil moisture, air temperature and humidity, light. Measured where it grows, at the plant.'},
    {key:'roots',no:'03',title:'The Roots',body:'A probe reads moisture at root depth. Local rules then allow time for the soil to absorb water before the next pulse is considered.',tag:'Illustrative section'},
    {key:'sensing',no:'04',title:'Precision Sensing',body:'Seven measurements feed each device record: soil moisture, air temperature, air humidity, water temperature, tank level, light and pH.'},
    {key:'irrigation',no:'05',title:'Intelligent Irrigation',body:'Reservoir, pump and lines are governed by interlocks that run on the device itself. Reported pump state is shown as a relay command, never as measured flow.',tag:'Illustrative flow'},
    {key:'connected',no:'06',title:'Connected Technology',body:'An ESP32-S3 publishes versioned telemetry over TLS MQTT. A broker with per-device accounts and topic rules hands it to the SIQAYA service.'},
    {key:'digital',no:'07',title:'Digital Intelligence',body:'The workspace shows the latest readings, history, alerts, exports and an irrigation digital twin — each tied to what the device actually reported.'},
    {key:'brand',no:'08',title:'SIQAYA',body:'Intelligence in every drop.'},
  ],
  finalTitle:'Ready to see your fields clearly?', finalBody:'Sign in to your workspace, or talk to your SIQAYA administrator about connecting a device.', finalCta:'Open the workspace', finalSecondary:'Plan a deployment',
  howEyebrow:'How it works', howTitle:'From field conditions to irrigation decisions.',
  steps:[
    {title:'Sense',body:'Collect environmental readings where crops are growing.',href:'/technology',link:'See the technology'},
    {title:'Decide',body:'Use local moisture, water availability and absorption rules to evaluate irrigation.',href:'/sustainability',link:'Explore water management'},
    {title:'Monitor',body:'Review device telemetry and growing conditions in the SIQAYA workspace.',href:'/platform',link:'See the platform'},
  ],
}

export const ar:Copy = {
  eyebrow:'الزراعة الدقيقة',
  headline:['ذكاء في','كل قطرة.'],
  lead:'زراعة دقيقة بذكاء متصل.',
  body:'تجمع سقاية بين استشعار التربة والمناخ وقواعد الري المحلية والبيانات الزراعية، فيبدأ كل قرار بشأن المياه من دليل قياس.',
  primary:'استكشف المنصة', secondary:'تعرّف على التقنية', secondaryHref:'/ar/technology',
  poster:'صفوف مزروعة داخل بيت محمي مع خطوط ري بالتنقيط', scroll:'مرّر لمتابعة القصة',
  storyTitle:'من قطرة واحدة إلى قرار.', chapterNav:'فصول القصة', illustrative:'توضيحي',
  chapters:[
    {key:'drop',no:'٠١',title:'القطرة',body:'الماء مدخل لا غنى عنه للمحصول، وهو الأسهل تقديرًا بشكل خاطئ. تعامل سقاية كل ريّة كقرار مبني على قياس، لا كجدول زمني.'},
    {key:'plant',no:'٠٢',title:'النبات',body:'ابدأ مما يعيشه المحصول: رطوبة التربة وحرارة الهواء ورطوبته والإضاءة، مقيسة حيث ينمو.'},
    {key:'roots',no:'٠٣',title:'الجذور',body:'يقرأ المجسّ الرطوبة عند عمق الجذور. ثم تمنح القواعد المحلية التربة وقتًا لامتصاص الماء قبل النظر في النبضة التالية.',tag:'مقطع توضيحي'},
    {key:'sensing',no:'٠٤',title:'استشعار دقيق',body:'سبعة قياسات في كل سجل للجهاز: رطوبة التربة، حرارة الهواء، رطوبة الهواء، حرارة الماء، مستوى الخزان، الإضاءة، والحموضة.',},
    {key:'irrigation',no:'٠٥',title:'ري ذكي',body:'يخضع الخزان والمضخة والخطوط لضوابط أمان تعمل على الجهاز نفسه. تُعرض حالة المضخة كأمر مرحّل لا كتدفق مقيس.',tag:'تدفق توضيحي'},
    {key:'connected',no:'٠٦',title:'تقنية متصلة',body:'ينشر ESP32-S3 قياسات بإصدارات محددة عبر MQTT المشفّر. ثم يمررها وسيط بحسابات لكل جهاز وقواعد للمواضيع إلى خدمة سقاية.'},
    {key:'digital',no:'٠٧',title:'ذكاء رقمي',body:'تعرض مساحة العمل أحدث القياسات والسجل والتنبيهات والتصدير وتوأمًا رقميًا للري، وكلها مرتبطة بما أبلغ به الجهاز فعلًا.'},
    {key:'brand',no:'٠٨',title:'سقاية',body:'ذكاء في كل قطرة.'},
  ],
  finalTitle:'جاهز لترى حقولك بوضوح؟', finalBody:'سجّل الدخول إلى مساحة العمل، أو تحدث إلى مسؤول سقاية في مؤسستك لربط جهاز.', finalCta:'افتح مساحة العمل', finalSecondary:'خطّط للتشغيل',
  howEyebrow:'كيف تعمل سقاية', howTitle:'من رصد ظروف الحقل إلى اتخاذ قرار الري.',
  steps:[
    {title:'الرصد',body:'اجمع القياسات البيئية في مواقع نمو المحاصيل.',href:'/ar/technology',link:'تعرّف على التقنية'},
    {title:'اتخاذ القرار',body:'قيّم الحاجة إلى الري بناءً على رطوبة التربة وتوفّر المياه ومدة الامتصاص.',href:'/ar/sustainability',link:'اكتشف أساليب إدارة المياه'},
    {title:'المتابعة',body:'راجع قياسات الأجهزة وظروف الزراعة في مساحة عمل سقاية.',href:'/ar/platform',link:'استكشف المنصة'},
  ],
}
