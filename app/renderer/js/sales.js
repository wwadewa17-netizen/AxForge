"use strict";
/* Store sale calendar. Official dates announced by Steam and Epic; it ships inside the app and changes only with a new version.
   s / e = first and last day (local calendar days). k: sale = store-wide sale, fest = themed fest (discounts by genre). */
const SALES={
 steam:[
 {n:"Winter Sale 2026",ar:"تخفيضات الشتاء 2026",s:"2026-12-17",e:"2027-01-04",k:"sale"},
 {n:"Desktop Companion Fest",ar:"مهرجان رفقاء سطح المكتب",s:"2027-01-14",e:"2027-01-18",k:"fest"},
 {n:"Shop Keeper Fest",ar:"مهرجان ألعاب إدارة المتاجر",s:"2027-01-25",e:"2027-02-01",k:"fest"},
 {n:"Sheep Fest",ar:"مهرجان الخراف",s:"2027-02-04",e:"2027-02-08",k:"fest"},
 {n:"Couch Co-Op Fest",ar:"مهرجان اللعب التعاوني",s:"2027-02-08",e:"2027-02-15",k:"fest"},
 {n:"Next Fest — February 2027",ar:"نكست فست — فبراير 2027",s:"2027-02-22",e:"2027-03-01",k:"fest"},
 {n:"Rhythm Fest",ar:"مهرجان ألعاب الإيقاع",s:"2027-03-08",e:"2027-03-15",k:"fest"},
 {n:"Spring Sale 2027",ar:"تخفيضات الربيع 2027",s:"2027-03-18",e:"2027-03-25",k:"sale"},
 {n:"Dinos vs. Robots Fest",ar:"مهرجان الديناصورات ضد الروبوتات",s:"2027-03-29",e:"2027-04-05",k:"fest"},
 {n:"Racing Fest",ar:"مهرجان ألعاب السباق",s:"2027-04-12",e:"2027-04-19",k:"fest"},
 {n:"Witch Fest",ar:"مهرجان السحرة",s:"2027-04-22",e:"2027-04-26",k:"fest"},
 {n:"Fighting Fest",ar:"مهرجان ألعاب القتال",s:"2027-04-26",e:"2027-05-03",k:"fest"},
 {n:"Real-Time Strategy Fest",ar:"مهرجان الاستراتيجية الفورية",s:"2027-05-10",e:"2027-05-17",k:"fest"},
 {n:"Mountaineering Fest",ar:"مهرجان تسلّق الجبال",s:"2027-05-31",e:"2027-06-03",k:"fest"},
 {n:"Next Fest — June 2027",ar:"نكست فست — يونيو 2027",s:"2027-06-14",e:"2027-06-21",k:"fest"},
 {n:"Summer Sale 2027",ar:"تخفيضات الصيف 2027",s:"2027-06-24",e:"2027-07-08",k:"sale"}
 ],
 epic:[
 {n:"Holiday Sale 2026",ar:"تخفيضات الأعياد 2026",s:"2026-12-10",e:"2027-01-07",k:"sale"}
 ]
};
