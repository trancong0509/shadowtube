/**
 * Japanese Grammar Studio Data & Algorithmic 12-Form Verb Conjugator
 * (inspired by NhaiKanji /bunpo, /bunpo/conjugation, /bunpo/particles, /bunpo/sentence).
 */

export const VERB_FORMS = [
  { key: "dict", name: "Thể Từ điển", jp: "辞書形", desc: "Dạng nguyên mẫu tra từ điển (VD: 食べる, 行く)" },
  { key: "masu", name: "Thể ます", jp: "丁寧形", desc: "Lịch sự thông dụng hàng ngày (VD: 食べます, 行きます)" },
  { key: "te", name: "Thể て", jp: "て形", desc: "Nối hành động, yêu cầu 〜てください, đang làm 〜ている" },
  { key: "nai", name: "Thể ない", jp: "ない形", desc: "Phủ định thông thường, xin đừng 〜ないでください" },
  { key: "ta", name: "Thể た", jp: "た形", desc: "Quá khứ thông thường, kinh nghiệm 〜たことがある" },
  { key: "potential", name: "Thể Khả năng", jp: "可能形", desc: "Có thể làm gì đó (VD: 食べられる, 行ける)" },
  { key: "volitional", name: "Thể Ý chí", jp: "意向形", desc: "Rủ rê, dự định 〜よう / 〜おう" },
  { key: "imperative", name: "Thể Mệnh lệnh", jp: "命令形", desc: "Ra lệnh trực tiếp (VD: 食べろ, 行け)" },
  { key: "prohibitive", name: "Thể Cấm chỉ", jp: "禁止形", desc: "Cấm làm gì đó (Thể từ điển + な)" },
  { key: "ba", name: "Thể Điều kiện ば", jp: "ば形", desc: "Nếu... thì... (VD: 食べれば, 行けば)" },
  { key: "passive", name: "Thể Bị động", jp: "受身形", desc: "Bị / Được làm gì đó (VD: 食べられる, 行かれる)" },
  { key: "causative", name: "Thể Sai khiến", jp: "使役形", desc: "Bắt / Cho phép ai làm gì (VD: 食べさせる, 行かせる)" },
];

const GODAN_TABLE = {
  "う": { i: "い", a: "わ", e: "え", o: "お", te: "って", ta: "った" },
  "く": { i: "き", a: "か", e: "け", o: "こ", te: "いて", ta: "いた" },
  "ぐ": { i: "ぎ", a: "が", e: "げ", o: "ご", te: "いで", ta: "いだ" },
  "す": { i: "し", a: "さ", e: "せ", o: "そ", te: "して", ta: "した" },
  "つ": { i: "ち", a: "た", e: "て", o: "と", te: "って", ta: "った" },
  "ぬ": { i: "に", a: "な", e: "ね", o: "の", te: "んで", ta: "んだ" },
  "ぶ": { i: "び", a: "ば", e: "べ", o: "ぼ", te: "んで", ta: "んだ" },
  "む": { i: "み", a: "ま", e: "め", o: "も", te: "んで", ta: "んだ" },
  "る": { i: "り", a: "ら", e: "れ", o: "ろ", te: "って", ta: "った" },
};

function conjugateSurface(surface, group) {
  const s = String(surface || "").trim();
  if (!s) return {};

  // Group 3: する / 〜する
  if (group === 3 && s.endsWith("する")) {
    const pre = s.slice(0, -2);
    return {
      dict: pre + "する",
      masu: pre + "します",
      te: pre + "して",
      nai: pre + "しない",
      ta: pre + "した",
      potential: pre + "できる",
      volitional: pre + "しよう",
      imperative: pre + "しろ",
      prohibitive: pre + "するな",
      ba: pre + "すれば",
      passive: pre + "される",
      causative: pre + "させる",
    };
  }

  // Group 3: 来る / くる / 〜来る / 〜くる
  if (group === 3 && (s.endsWith("来る") || s.endsWith("くる"))) {
    const isKanji = s.endsWith("来る");
    const pre = s.slice(0, -2);
    if (isKanji) {
      return {
        dict: pre + "来る",
        masu: pre + "来ます",
        te: pre + "来て",
        nai: pre + "来ない",
        ta: pre + "来た",
        potential: pre + "来られる",
        volitional: pre + "来よう",
        imperative: pre + "来い",
        prohibitive: pre + "来るな",
        ba: pre + "来れば",
        passive: pre + "来られる",
        causative: pre + "来させる",
      };
    }
    return {
      dict: pre + "くる",
      masu: pre + "きます",
      te: pre + "きて",
      nai: pre + "こない",
      ta: pre + "きた",
      potential: pre + "こられる",
      volitional: pre + "こよう",
      imperative: pre + "こい",
      prohibitive: pre + "くるな",
      ba: pre + "くれば",
      passive: pre + "こられる",
      causative: pre + "こさせる",
    };
  }

  // Group 2: Ichidan (-る)
  if (group === 2 && s.endsWith("る")) {
    const stem = s.slice(0, -1);
    return {
      dict: s,
      masu: stem + "ます",
      te: stem + "て",
      nai: stem + "ない",
      ta: stem + "た",
      potential: stem + "られる",
      volitional: stem + "よう",
      imperative: stem + "ろ",
      prohibitive: s + "な",
      ba: stem + "れば",
      passive: stem + "られる",
      causative: stem + "させる",
    };
  }

  // Group 1: Godan
  const last = s.slice(-1);
  const stem = s.slice(0, -1);
  const row = GODAN_TABLE[last];
  if (!row) {
    return { dict: s, masu: s, te: s, nai: s, ta: s, potential: s, volitional: s, imperative: s, prohibitive: s + "な", ba: s, passive: s, causative: s };
  }

  const isIku = s === "行く" || s === "いく" || s.endsWith("行く");
  const isAru = s === "ある" || s === "有る";

  return {
    dict: s,
    masu: stem + row.i + "ます",
    te: isIku ? stem + "って" : stem + row.te,
    nai: isAru ? "ない" : stem + row.a + "ない",
    ta: isIku ? stem + "った" : stem + row.ta,
    potential: stem + row.e + "る",
    volitional: stem + row.o + "う",
    imperative: stem + row.e,
    prohibitive: s + "な",
    ba: stem + row.e + "ば",
    passive: stem + row.a + "れる",
    causative: stem + row.a + "せる",
  };
}

export function conjugateVerb(verbObj) {
  const kanjiForms = conjugateSurface(verbObj.dict, verbObj.group);
  const readForms = conjugateSurface(verbObj.reading || verbObj.dict, verbObj.group);
  const out = {};
  for (const f of VERB_FORMS) {
    out[f.key] = {
      kanji: kanjiForms[f.key] || "",
      reading: readForms[f.key] || "",
    };
  }
  return out;
}

const KNOWN_GODAN_RU = new Set([
  "帰る", "かえる", "走る", "はしる", "入る", "はいる", "切る", "きる", "知る", "しる",
  "要る", "いる", "喋る", "しゃべる", "滑る", "すべる", "減る", "へる", "蹴る", "ける",
  "作る", "つくる", "取る", "とる", "乗る", "のる", "売る", "うる", "終わる", "おわる",
  "始まる", "はじまる", "座る", "すわる", "登る", "のぼる", "送る", "おくる", "渡る", "わたる",
  "ある", "なる", "わかる", "分かる", "かかる", "撮る", "とる", "降る", "ふる", "曲がる", "まがる",
]);

const I_TO_U = { "い": "う", "き": "く", "ぎ": "ぐ", "し": "す", "ち": "つ", "に": "ぬ", "び": "ぶ", "み": "む", "り": "る" };
const E_KANA = new Set("えけげせぜてでねへべぺめれ");
const I_KANA = new Set("いきぎしじちぢにひびぴみり");

export function parseCustomVerbInput(rawInput, forcedGroup = "auto") {
  const s = String(rawInput || "").trim();
  if (!s) return null;

  // Check built-in decks first for exact reading + group
  const allBuiltins = [...VERBS_BASIC, ...VERBS_ADVANCED];
  const hit = allBuiltins.find((v) => v.dict === s || v.reading === s || conjugateVerb(v).masu.kanji === s || conjugateVerb(v).masu.reading === s);
  if (hit && forcedGroup === "auto") return hit;

  let dict = s;
  let group = forcedGroup === "auto" ? 1 : Number(forcedGroup);

  if (s.endsWith("します") || s.endsWith("する")) {
    dict = s.endsWith("します") ? s.slice(0, -3) + "する" : s;
    group = 3;
  } else if (s === "来ます" || s === "来る" || s === "きます" || s === "くる") {
    dict = s.includes("来") ? "来る" : "くる";
    group = 3;
  } else if (s.endsWith("ます")) {
    const stem = s.slice(0, -2);
    const tail = stem.slice(-1);
    if (forcedGroup === "2" || (forcedGroup === "auto" && (E_KANA.has(tail) || stem === "み" || stem === "見" || stem === "寝" || stem === "い" || stem === "居" || stem.endsWith("食べ") || stem.endsWith("起き") || stem.endsWith("借り") || stem.endsWith("降り") || stem.endsWith("浴び")))) {
      dict = stem + "る";
      group = 2;
    } else if (I_TO_U[tail]) {
      dict = stem.slice(0, -1) + I_TO_U[tail];
      group = 1;
    } else {
      dict = stem + "る";
      group = 2;
    }
  } else if (forcedGroup === "auto") {
    if (KNOWN_GODAN_RU.has(s)) {
      group = 1;
    } else if (s.endsWith("る")) {
      const prev = s.slice(-2, -1);
      group = E_KANA.has(prev) || I_KANA.has(prev) ? 2 : 1;
    } else {
      group = 1;
    }
  }

  return { dict, reading: dict, group, meaning: "Động từ tự nhập" };
}

export const VERBS_BASIC = [
  { dict: "食べる", reading: "たべる", group: 2, meaning: "Ăn" },
  { dict: "飲む", reading: "のむ", group: 1, meaning: "Uống" },
  { dict: "行く", reading: "いく", group: 1, meaning: "Đi (bất quy tắc thể て: 行って)" },
  { dict: "来る", reading: "くる", group: 3, meaning: "Đến" },
  { dict: "する", reading: "する", group: 3, meaning: "Làm" },
  { dict: "勉強する", reading: "べんきょうする", group: 3, meaning: "Học tập" },
  { dict: "見る", reading: "みる", group: 2, meaning: "Xem, nhìn" },
  { dict: "聞く", reading: "きく", group: 1, meaning: "Nghe, hỏi" },
  { dict: "書く", reading: "かく", group: 1, meaning: "Viết" },
  { dict: "読む", reading: "よむ", group: 1, meaning: "Đọc" },
  { dict: "話す", reading: "はなす", group: 1, meaning: "Nói chuyện" },
  { dict: "買う", reading: "かう", group: 1, meaning: "Mua" },
  { dict: "待つ", reading: "まつ", group: 1, meaning: "Chờ đợi" },
  { dict: "遊ぶ", reading: "あそぶ", group: 1, meaning: "Chơi" },
  { dict: "泳ぐ", reading: "およぐ", group: 1, meaning: "Bơi" },
  { dict: "死ぬ", reading: "しぬ", group: 1, meaning: "Chết (duy nhất đuôi ぬ)" },
  { dict: "寝る", reading: "ねる", group: 2, meaning: "Ngủ" },
  { dict: "起きる", reading: "おきる", group: 2, meaning: "Thức dậy" },
  { dict: "教える", reading: "おしえる", group: 2, meaning: "Dạy, chỉ bảo" },
  { dict: "開ける", reading: "あける", group: 2, meaning: "Mở" },
  { dict: "作る", reading: "つくる", group: 1, meaning: "Làm, nấu, chế tạo" },
  { dict: "使う", reading: "つかう", group: 1, meaning: "Sử dụng" },
  { dict: "働く", reading: "はたらく", group: 1, meaning: "Làm việc" },
  { dict: "休む", reading: "やすむ", group: 1, meaning: "Nghỉ ngơi" },
];

export const VERBS_ADVANCED = [
  { dict: "帰る", reading: "かえる", group: 1, meaning: "Trở về (Bẫy Nhóm 1 đuôi える!)" },
  { dict: "走る", reading: "はしる", group: 1, meaning: "Chạy (Bẫy Nhóm 1 đuôi いる!)" },
  { dict: "入る", reading: "はいる", group: 1, meaning: "Bước vào (Bẫy Nhóm 1 đuôi いる!)" },
  { dict: "切る", reading: "きる", group: 1, meaning: "Cắt (Bẫy Nhóm 1 — khác 着る Nhóm 2!)" },
  { dict: "着る", reading: "きる", group: 2, meaning: "Mặc áo (Nhóm 2)" },
  { dict: "知る", reading: "しる", group: 1, meaning: "Biết (Bẫy Nhóm 1 đuôi いる!)" },
  { dict: "要る", reading: "いる", group: 1, meaning: "Cần thiết (Bẫy Nhóm 1 — khác 居る Nhóm 2!)" },
  { dict: "ある", reading: "ある", group: 1, meaning: "Có (Bất quy tắc thể ない → ない)" },
  { dict: "急ぐ", reading: "いそぐ", group: 1, meaning: "Vội vàng (ぐ → いで)" },
  { dict: "選ぶ", reading: "えらぶ", group: 1, meaning: "Lựa chọn (ぶ → んで)" },
  { dict: "持つ", reading: "もつ", group: 1, meaning: "Cầm, mang theo (つ → って)" },
  { dict: "借りる", reading: "かりる", group: 2, meaning: "Mượn (Nhóm 2)" },
  { dict: "降りる", reading: "おりる", group: 2, meaning: "Xuống xe (Nhóm 2)" },
  { dict: "覚える", reading: "おぼえる", group: 2, meaning: "Ghi nhớ (Nhóm 2)" },
  { dict: "調べる", reading: "しらべる", group: 2, meaning: "Tra cứu, điều tra (Nhóm 2)" },
  { dict: "案内する", reading: "あんないする", group: 3, meaning: "Hướng dẫn (Nhóm 3)" },
  { dict: "準備する", reading: "じゅんびする", group: 3, meaning: "Chuẩn bị (Nhóm 3)" },
  { dict: "持ってくる", reading: "もってくる", group: 3, meaning: "Mang đến (Nhóm 3)" },
];

// ==================== PARTICLE LESSONS & INTERACTIVE DRILLS ====================
export const PARTICLE_LESSONS = [
  {
    id: "wa-ga",
    title: "Bài 1: は và が",
    badge: "Cốt lõi",
    guide: [
      { p: "は", desc: "Đánh dấu CHỦ ĐỀ (Topic) của câu, nhấn mạnh thông tin PHÍA SAU は, hoặc dùng để so sánh tương phản.", ex: "私は学生です。(Tôi là sinh viên.) · コーヒーは飲みますが、お茶は飲みません。" },
      { p: "が", desc: "Đánh dấu CHỦ NGỮ (Subject), nhấn mạnh thông tin PHÍA TRƯỚC が; đi với từ để hỏi (だれが, なにが), sự tồn tại (あります/います), sở thích/khả năng (好き・上手・わかる).", ex: "あそこに猫がいます。(Đằng kia có con mèo.) · 日本語が好きです。" },
    ],
    questions: [
      { sentence: "私（　）ベトナムから来ました。", reading: "わたし（　）べとなむからきました。", opts: ["は", "が", "を", "に"], ans: "は", vi: "Tôi đến từ Việt Nam.", exp: "Giới thiệu chủ đề về bản thân 'Tôi' → dùng trợ từ chủ đề は." },
      { sentence: "教室に学生（　）十人います。", reading: "きょうしつにがくせい（　）じゅうにんいます。", opts: ["が", "は", "を", "で"], ans: "が", vi: "Trong lớp học có 10 học sinh.", exp: "Mẫu tồn tại [Địa điểm に + Vật/Người が + あります/います] luôn dùng が." },
      { sentence: "私は日本語（　）好きです。", reading: "わたしはにほんご（　）すきです。", opts: ["が", "を", "に", "で"], ans: "が", vi: "Tôi thích tiếng Nhật.", exp: "Đối tượng của tính từ cảm xúc/năng lực (好き, 嫌い, 上手, 下手) dùng が." },
      { sentence: "だれ（　）このケーキを作りましたか。", reading: "だれ（　）このけーきをつくりましたか。", opts: ["が", "は", "を", "も"], ans: "が", vi: "Ai đã làm chiếc bánh này vậy?", exp: "Từ để hỏi làm chủ ngữ (だれ, なに, どれ) luôn đi với が, không dùng は." },
      { sentence: "肉は食べますが、魚（　）食べません。", reading: "にくはたべますが、さかな（　）たべません。", opts: ["は", "が", "に", "へ"], ans: "は", vi: "Thịt thì tôi ăn, nhưng cá thì tôi không ăn.", exp: "Dùng は để tạo sự đối lập, tương phản giữa thịt và cá." },
    ],
  },
  {
    id: "wo-ni-de",
    title: "Bài 2: を・に・で",
    badge: "Hay nhầm nhất",
    guide: [
      { p: "を", desc: "Chỉ TÂN NGỮ trực tiếp của ngoại động từ (ăn cơm, đọc sách), hoặc điểm đi qua / rời khỏi (đi dạo công viên, xuống tàu).", ex: "ご飯を食べます。· 公園を散歩します。· 電車を降ります。" },
      { p: "に", desc: "Chỉ THỜI ĐIỂM cụ thể (7 giờ, thứ Hai), ĐÍCH ĐẾN/VỊ TRÍ TỒN TẠI (ở nhà, lên tàu), NGƯỜI NHẬN hành động.", ex: "七時に起きます。· 部屋に机があります。· 友達に会います。" },
      { p: "で", desc: "Chỉ ĐỊA ĐIỂM DIỄN RA HÀNH ĐỘNG (học ở thư viện), PHƯƠNG TIỆN/CÔNG CỤ (đi bằng tàu, viết bằng bút), NGUYÊN NHÂN.", ex: "図書館で勉強します。· 電車で行きます。· はしで食べます。" },
    ],
    questions: [
      { sentence: "毎朝、公園（　）散歩します。", reading: "まいあさ、こうえん（　）さんぽします。", opts: ["を", "に", "が", "へ"], ans: "を", vi: "Mỗi sáng tôi đi dạo trong công viên.", exp: "Động từ di chuyển xuyên qua không gian (散歩する, 歩く, 渡る) dùng trợ từ を." },
      { sentence: "図書館（　）日本語を勉強しました。", reading: "としょかん（　）にほんごをべんきょうしました。", opts: ["で", "に", "を", "へ"], ans: "で", vi: "Tôi đã học tiếng Nhật ở thư viện.", exp: "Thư viện là nơi diễn ra hành động 'học' → dùng で (không dùng に)." },
      { sentence: "毎朝六時半（　）起きます。", reading: "まいあさろくじはん（　）おきます。", opts: ["に", "で", "を", "は"], ans: "に", vi: "Mỗi sáng tôi thức dậy lúc 6 giờ rưỡi.", exp: "Mốc thời gian cụ thể có con số (6 giờ rưỡi) dùng trợ từ に." },
      { sentence: "毎日バス（　）会社へ行きます。", reading: "まいにちばす（　）かいしゃへいきます。", opts: ["で", "に", "を", "と"], ans: "で", vi: "Mỗi ngày tôi đi làm bằng xe buýt.", exp: "Chỉ phương tiện di chuyển (bằng xe buýt) dùng で." },
      { sentence: "駅の前で友達（　）会いました。", reading: "えきのまえでともだち（　）あいました。", opts: ["に", "を", "で", "が"], ans: "に", vi: "Tôi đã gặp bạn ở trước nhà ga.", exp: "Động từ 会います (gặp ai) luôn đi với trợ từ に (chỉ đối tượng gặp)." },
      { sentence: "次の駅で電車（　）降ります。", reading: "つぎのえきででんしゃ（　）おります。", opts: ["を", "に", "で", "へ"], ans: "を", vi: "Tôi xuống tàu ở ga tiếp theo.", exp: "Rời khỏi phương tiện (電車を降りる) dùng を; còn lên tàu (電車に乗る) dùng に." },
    ],
  },
  {
    id: "no-to-ya",
    title: "Bài 3: の・と・や",
    badge: "Nối danh từ",
    guide: [
      { p: "の", desc: "Sở hữu (sách của tôi), bổ nghĩa danh từ (giáo viên tiếng Nhật), xuất xứ.", ex: "私の本 · 日本語の先生 · 日本の車" },
      { p: "と", desc: "Liệt kê ĐẦY ĐỦ (A và B), làm CÙNG AI (với bạn), trích dẫn lời nói/suy nghĩ (〜と思います).", ex: "パンと卵を食べます。· 友達と行きます。· 明日雨だと思います。" },
      { p: "や", desc: "Liệt kê ĐẠI DIỆN không đầy đủ (như là A, B... thường đi kèm など).", ex: "机の上に本やペンなどがあります。" },
    ],
    questions: [
      { sentence: "これは私（　）新しいパソコンです。", reading: "これはわたし（　）あたらしいぱそこんです。", opts: ["の", "と", "や", "に"], ans: "の", vi: "Đây là chiếc máy tính mới của tôi.", exp: "Biểu thị quan hệ sở hữu 'của tôi' → dùng の." },
      { sentence: "週末に家族（　）旅行します。", reading: "しゅうまつにかぞく（　）りょこうします。", opts: ["と", "の", "や", "を"], ans: "と", vi: "Cuối tuần tôi đi du lịch cùng gia đình.", exp: "Chỉ đối tượng cùng thực hiện hành động (cùng với gia đình) → dùng と." },
      { sentence: "箱の中にりんご（　）みかんなどが入っています。", reading: "はこのなかにりんご（　）みかんなどがはいっています。", opts: ["や", "の", "に", "で"], ans: "や", vi: "Trong hộp có táo, quýt v.v.", exp: "Liệt kê ví dụ tiêu biểu đi cùng など → dùng や." },
      { sentence: "日本語は面白い（　）思います。", reading: "にほんごはおもしろい（　）おもいます。", opts: ["と", "を", "が", "の"], ans: "と", vi: "Tôi nghĩ tiếng Nhật rất thú vị.", exp: "Trích dẫn suy nghĩ trước 思います luôn dùng と." },
    ],
  },
  {
    id: "kara-made-he",
    title: "Bài 4: から・まで・へ",
    badge: "Thời gian & Phương hướng",
    guide: [
      { p: "から", desc: "Điểm bắt đầu (từ 9 giờ, từ Hà Nội), nguyên nhân (vì mệt nên...).", ex: "九時から働きます。· 忙しいから行けません。" },
      { p: "まで", desc: "Điểm kết thúc (đến 5 giờ, đến nhà ga).", ex: "九時から五時まで勉強します。" },
      { p: "へ", desc: "Chỉ phương hướng di chuyển (về phía Nhật Bản, đi tới trường — đọc là 'e').", ex: "来年日本へ行きます。" },
    ],
    questions: [
      { sentence: "銀行は九時（　）三時までです。", reading: "ぎんこうはくじ（　）さんじまでです。", opts: ["から", "まで", "へ", "で"], ans: "から", vi: "Ngân hàng mở cửa từ 9 giờ đến 3 giờ.", exp: "Cặp 'từ ... đến ...' là から 〜 まで." },
      { sentence: "家から駅（　）歩いて十分かかります。", reading: "いえからえき（　）あるいてじゅっぷんかかります。", opts: ["まで", "から", "に", "を"], ans: "まで", vi: "Từ nhà đến ga đi bộ mất 10 phút.", exp: "Chỉ điểm đích kết thúc quãng đường (đến nhà ga) → dùng まで." },
      { sentence: "夏休みに京都（　）旅行に行きたいです。", reading: "なつやすみにきょうと（　）りょこうにいきたいです。", opts: ["へ", "で", "を", "が"], ans: "へ", vi: "Kỳ nghỉ hè tôi muốn đi du lịch tới Kyoto.", exp: "Chỉ phương hướng di chuyển tới Kyoto → dùng へ (hoặc に)." },
      { sentence: "今日は雨です（　）、家で休みましょう。", reading: "きょうはあめです（　）、いえでやすみましょう。", opts: ["から", "まで", "より", "ほど"], ans: "から", vi: "Vì hôm nay trời mưa nên hãy nghỉ ở nhà thôi.", exp: "Nối mệnh đề chỉ nguyên nhân — kết quả (vì... nên...) → dùng から." },
    ],
  },
  {
    id: "mo-dake-shika-yori",
    title: "Bài 5: も・だけ・しか・より・ね・よ",
    badge: "Nhấn mạnh & So sánh",
    guide: [
      { p: "も", desc: "Nghĩa là 'cũng' (thay thế cho は/が/を).", ex: "私も行きます。(Tôi cũng đi.)" },
      { p: "だけ / しか", desc: "だけ = chỉ (đi với khẳng định). しか = chỉ... thôi (LUÔN đi với phủ định 〜ない!).", ex: "五分だけ待ちます。· 千円しかありません。(Chỉ có mỗi 1000 yên.)" },
      { p: "より", desc: "So sánh hơn (A は B より Tính từ: A ... hơn B).", ex: "電車はバスより早いです。" },
      { p: "ね / よ", desc: "ね: tìm sự đồng tình ('nhỉ'). よ: báo thông tin mới/nhấn mạnh ('đấy nhé').", ex: "いい天気ですね。· この本、面白いですよ。" },
    ],
    questions: [
      { sentence: "財布に五百円（　）ありません。", reading: "さいふにごひゃくえん（　）ありません。", opts: ["しか", "だけ", "も", "より"], ans: "しか", vi: "Trong ví tôi chỉ còn có 500 yên thôi.", exp: "Vì cuối câu là phủ định ありません nên phải chọn しか (chỉ... mà thôi)." },
      { sentence: "飛行機は新幹線（　）速いです。", reading: "ひこうきはしんかんせん（　）はやいです。", opts: ["より", "から", "まで", "ほど"], ans: "より", vi: "Máy bay nhanh hơn tàu Shinkansen.", exp: "Mẫu so sánh hơn [A は B より + Tính từ] dùng より." },
      { sentence: "田中さんは学生です。ミラーさん（　）学生です。", reading: "たなかさんはがくせいです。みらーさん（　）がくせいです。", opts: ["も", "は", "が", "を"], ans: "も", vi: "Anh Tanaka là sinh viên. Anh Miller cũng là sinh viên.", exp: "Bổ sung thông tin tương tự ('cũng') → dùng も." },
      { sentence: "今日は本当に暑いですね！ — ええ、本当に暑い（　）。", reading: "きょうはほんとうにあついですね！— ええ、ほんとうにあつい（　）。", opts: ["ですね", "ですよ", "ですか", "ですを"], ans: "ですね", vi: "Hôm nay nóng thật đấy nhỉ! — Ừ, nóng thật đấy.", exp: "Đồng tình với cảm nhận chung của người đối diện → dùng ですね." },
      { sentence: "この映画はとても面白いです（　）。ぜひ見てください！", reading: "このえいがはとてもおもしろいです（　）。ぜひみてください！", opts: ["よ", "か", "より", "しか"], ans: "よ", vi: "Bộ phim này hay lắm đấy! Bạn nhất định hãy xem nhé!", exp: "Truyền đạt thông tin mới, gợi ý cho người nghe → dùng trợ từ cuối câu よ." },
    ],
  },
];

// ==================== N5 GRAMMAR REFERENCE (NHAI BUNPO MINDMAP) ====================
export const N5_GRAMMAR_PATTERNS = [
  { group: "Cơ bản & Chỉ định", formula: "N1 は N2 です", meaning: "N1 là N2", note: "Cấu trúc khẳng định cơ bản nhất. Phủ định: じゃありません / ではありません.", ex: "私はベトナム人です。", exVi: "Tôi là người Việt Nam." },
  { group: "Cơ bản & Chỉ định", formula: "これ / それ / あれ は N です", meaning: "Cái này / Cái đó / Cái kia là N", note: "これ (gần người nói), それ (gần người nghe), あれ (xa cả hai). Đi với danh từ đổi thành この/その/あの + N.", ex: "これは日本語の辞書です。", exVi: "Đây là cuốn từ điển tiếng Nhật." },
  { group: "Cơ bản & Chỉ định", formula: "N1 の N2", meaning: "N2 của N1 / N2 thuộc N1", note: "N1 bổ nghĩa cho danh từ chính N2 đứng sau.", ex: "あれは田中さんの傘です。", exVi: "Kia là cái ô của anh Tanaka." },
  { group: "Tồn tại & Địa điểm", formula: "[Địa điểm] に [Vật/Người] が あります / います", meaning: "Ở [địa điểm] có [vật/người]", note: "あります dùng cho vật vô tri, cây cối; います dùng cho người và động vật.", ex: "机の上に猫がいます。", exVi: "Trên bàn có một con mèo." },
  { group: "Động từ & Hành động", formula: "N を Vます", meaning: "Làm hành động V lên đối tượng N", note: "Trợ từ を đánh dấu tân ngữ trực tiếp của ngoại động từ.", ex: "毎朝パンと卵を食べます。", exVi: "Mỗi sáng tôi ăn bánh mì và trứng." },
  { group: "Động từ & Hành động", formula: "[Địa điểm] で Vます", meaning: "Làm V tại [địa điểm]", note: "Phân biệt: で chỉ nơi hành động diễn ra, còn に chỉ nơi tồn tại hoặc đích đến.", ex: "カフェで友達と勉強します。", exVi: "Tôi học bài với bạn ở quán cà phê." },
  { group: "Động từ & Hành động", formula: "Vませんか / Vましょう", meaning: "Cùng làm V không? / Hãy cùng làm V nhé!", note: "Vませんか rủ rê lịch sự tôn trọng ý người nghe; Vましょう mang tính chủ động đề xuất.", ex: "一緒に昼ご飯を食べませんか。", exVi: "Cùng đi ăn trưa không?" },
  { group: "Tính từ い & な", formula: "A-い + N / A-な + な + N", meaning: "Tính từ bổ nghĩa cho danh từ", note: "Tính từ đuôi い giữ nguyên い trước N; tính từ đuôi な phải thêm な trước N. Phủ định: Aい → 〜くない; Aな → 〜じゃない.", ex: "ここは静かで綺麗な公園です。", exVi: "Đây là một công viên yên tĩnh và đẹp." },
  { group: "Thể て ứng dụng", formula: "Vて ください", meaning: "Xin hãy làm V", note: "Dùng để nhờ vả, hướng dẫn lịch sự.", ex: "もう少しゆっくり話してください。", exVi: "Xin hãy nói chậm hơn một chút ạ." },
  { group: "Thể て ứng dụng", formula: "Vて います", meaning: "Đang làm V / Trạng thái đang duy trì", note: "Diễn tả hành động đang diễn ra (食べています), thói quen, hoặc trạng thái (住んでいます, 結婚しています).", ex: "今、YouTubeでシャドーイングをしています。", exVi: "Bây giờ tôi đang luyện shadowing bằng YouTube." },
  { group: "Thể て ứng dụng", formula: "Vて もいいですか", meaning: "Tôi làm V có được không?", note: "Xin phép lịch sự. Trả lời đồng ý: はい、いいですよ.", ex: "ここで写真を撮ってもいいですか。", exVi: "Tôi chụp ảnh ở đây có được không ạ?" },
  { group: "Thể て ứng dụng", formula: "Vて はいけません", meaning: "Không được phép làm V", note: "Biểu thị sự cấm đoán, quy định.", ex: "図書館で大きい声で話してはいけません。", exVi: "Không được nói chuyện lớn tiếng trong thư viện." },
  { group: "Thể て ứng dụng", formula: "V1て、V2て、V3", meaning: "Làm V1 rồi V2 rồi V3", note: "Nối các hành động xảy ra theo trình tự thời gian. Thì của cả câu chia ở động từ cuối.", ex: "朝起きて、顔を洗って、ご飯を食べました。", exVi: "Sáng tôi dậy, rửa mặt rồi ăn cơm." },
  { group: "Thể て ứng dụng", formula: "V1て から、V2", meaning: "Sau khi làm xong V1 thì làm V2", note: "Nhấn mạnh hành động V1 hoàn tất trước rồi mới sang V2.", ex: "宿題をしてから、ゲームをします。", exVi: "Sau khi làm xong bài tập tôi mới chơi game." },
  { group: "Thể ない ứng dụng", formula: "Vない でください", meaning: "Xin đừng làm V", note: "Yêu cầu lịch sự người khác không làm điều gì đó.", ex: "無理をしないでくださいね。", exVi: "Xin đừng gắng sức quá nhé." },
  { group: "Thể ない ứng dụng", formula: "Vなければなりません", meaning: "Phải làm V", note: "Bỏ い của thể ない + ければなりません (nghĩa vụ, bắt buộc).", ex: "明日までにレポートを出さなければなりません。", exVi: "Tôi phải nộp báo cáo trước ngày mai." },
  { group: "Thể ない ứng dụng", formula: "Vなくてもいいです", meaning: "Không cần làm V cũng được", note: "Bỏ い của thể ない + くてもいいです.", ex: "明日は休みですから、早く起きなくてもいいです。", exVi: "Vì mai là ngày nghỉ nên không cần dậy sớm cũng được." },
  { group: "Thể Từ điển & Khả năng", formula: "V(từ điển) ことができます", meaning: "Có thể làm V", note: "Diễn tả khả năng hoặc sự cho phép làm một việc gì đó.", ex: "漢字を百六十個書くことができます。", exVi: "Tôi có thể viết được 160 chữ Kanji." },
  { group: "Thể Từ điển & Khả năng", formula: "V(từ điển) 前に、V2", meaning: "Trước khi làm V1 thì làm V2", note: "Danh từ thì dùng [N の 前に], khoảng thời gian dùng [Thời gian + 前に].", ex: "寝る前に、毎日単語を復習します。", exVi: "Trước khi ngủ, mỗi ngày tôi đều ôn lại từ vựng." },
  { group: "Thể た & Kinh nghiệm", formula: "Vた ことがあります", meaning: "Đã từng làm V", note: "Nói về trải nghiệm trong quá khứ (chú ý khác với quá khứ đơn thuần ました).", ex: "日本へ行ったことがありますか。", exVi: "Bạn đã từng đi Nhật Bản bao giờ chưa?" },
  { group: "Thể た & Kinh nghiệm", formula: "V1たり、V2たり します", meaning: "Lúc thì làm V1, lúc thì làm V2 (liệt kê hoạt động)", note: "Liệt kê một vài hành động tiêu biểu không theo thứ tự cố định.", ex: "日曜日は掃除したり、漫画を読んだりします。", exVi: "Chủ nhật tôi lúc thì dọn dẹp, lúc thì đọc truyện tranh." },
  { group: "Thể た & Kinh nghiệm", formula: "Vた ほうがいいです", meaning: "Nên làm V thì tốt hơn", note: "Đưa ra lời khuyên. Phủ định khuyên không nên: Vない ほうがいいです.", ex: "毎日少しずつ声に出して練習したほうがいいです。", exVi: "Mỗi ngày bạn nên đọc thành tiếng luyện tập từng chút một." },
  { group: "Mong muốn & So sánh", formula: "V(bỏ ます) + たいです / N が ほしいです", meaning: "Muốn làm V / Muốn có N", note: "Vたい chia như tính từ đuôi い (たくない / たかった). Dùng cho mong muốn của ngôi thứ nhất.", ex: "来年、日本へ旅行に行きたいです。", exVi: "Năm sau tôi muốn đi du lịch Nhật Bản." },
  { group: "Mong muốn & So sánh", formula: "A は B より [Tính từ] です", meaning: "A ... hơn B", note: "Hỏi lựa chọn 2 đối tượng: A と B と どちらが [Tính từ] ですか.", ex: "夏より冬のほうが好きです。", exVi: "Tôi thích mùa đông hơn mùa hè." },
  { group: "Mong muốn & So sánh", formula: "[Phạm vi] で N が 一番 [Tính từ] です", meaning: "Trong [phạm vi], N là ... nhất", note: "So sánh nhất (一番 = số 1 / nhất).", ex: "日本の料理でラーメンが一番好きです。", exVi: "Trong các món ăn Nhật, tôi thích mì ramen nhất." },
  { group: "Lý do & Trích dẫn", formula: "[Thể thông thường] と思います", meaning: "Tôi nghĩ rằng...", note: "Danh từ và Tính từ な thêm だ trước と (例: 便利だと思います).", ex: "この方法はとても効果的だと思います。", exVi: "Tôi nghĩ phương pháp này rất hiệu quả." },
  { group: "Lý do & Trích dẫn", formula: "S1 から、S2 / S1 ので、S2", meaning: "Vì S1 nên S2", note: "から mang sắc thái chủ quan, ので nhẹ nhàng lịch sự hơn.", ex: "雨が降っているので、傘を持っていきます。", exVi: "Vì trời đang mưa nên tôi sẽ mang theo ô." },
  { group: "Lý do & Trích dẫn", formula: "V(bỏ ます) ながら、V2", meaning: "Vừa làm V1 vừa làm V2", note: "Hành động chính là V2 đứng phía sau.", ex: "音楽を聞きながら、部屋を掃除します。", exVi: "Tôi vừa nghe nhạc vừa dọn phòng." },
];
