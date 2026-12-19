/**
 * Complete N5 Kanji Curriculum (Lessons 1–14, 161 Kanji)
 * Transcribed from DungMori N5 Chữ Hán textbook (pages 1–80),
 * with exact Han-Viet, Kun/On readings (typos corrected), and vocabulary examples.
 */
export const KANJI_LESSONS = [
  { id: 1, title: "Bài 1", subtitle: "Số đếm & Tiền tệ" },
  { id: 2, title: "Bài 2", subtitle: "Lửa, Nước & Thời tiết" },
  { id: 3, title: "Bài 3", subtitle: "Ngày, Trăng & Kích cỡ" },
  { id: 4, title: "Bài 4", subtitle: "Cây cối, Cơ thể & Nghỉ ngơi" },
  { id: 5, title: "Bài 5", subtitle: "Đất, Phương vị & Ngoại giới" },
  { id: 6, title: "Bài 6", subtitle: "Tiền bạc, Di chuyển & Ăn uống" },
  { id: 7, title: "Bài 7", subtitle: "Thời gian, Đời sống & Học tập" },
  { id: 8, title: "Bài 8", subtitle: "Gia đình & Trường học" },
  { id: 9, title: "Bài 9", subtitle: "Âm thanh, Giao thông & Nghe" },
  { id: 10, title: "Bài 10", subtitle: "Chờ đợi, Quan sát & Mua sắm" },
  { id: 11, title: "Bài 11", subtitle: "Con người, Thiên nhiên & Ngôn ngữ" },
  { id: 12, title: "Bài 12", subtitle: "Đồng ruộng, Giới tính & Đọc bán" },
  { id: 13, title: "Bài 13", subtitle: "Đông Tây Nam Bắc & Cây cỏ" },
  { id: 14, title: "Bài 14", subtitle: "Du lịch, Xã hội & Sức khỏe" },
];

export const KANJI_DATA = [
  // ==================== BÀI 1 (14 chữ) ====================
  {
    kanji: "一", lesson: 1, group: "1A", hanViet: "NHẤT",
    kun: "ひと、ひと・つ", on: "イチ、イツ",
    examples: [
      { word: "一人で", reading: "ひとりで", meaning: "Một mình" },
      { word: "一つ", reading: "ひとつ", meaning: "1 cái" },
      { word: "一日", reading: "ついたち", meaning: "Mùng 1" },
      { word: "一生懸命", reading: "いっしょうけんめい", meaning: "Chăm chỉ" },
    ],
  },
  {
    kanji: "二", lesson: 1, group: "1A", hanViet: "NHỊ",
    kun: "ふた、ふた・つ", on: "ニ",
    examples: [
      { word: "二つ", reading: "ふたつ", meaning: "2 cái" },
      { word: "二日", reading: "ふつか", meaning: "Mùng 2" },
      { word: "二月", reading: "にがつ", meaning: "Tháng 2" },
    ],
  },
  {
    kanji: "三", lesson: 1, group: "1A", hanViet: "TAM",
    kun: "み、み・つ、みっ・つ", on: "サン",
    examples: [
      { word: "三日", reading: "みっか", meaning: "Mùng 3" },
      { word: "三つ", reading: "みっつ", meaning: "3 cái" },
      { word: "三月", reading: "さんがつ", meaning: "Tháng 3" },
    ],
  },
  {
    kanji: "四", lesson: 1, group: "1A", hanViet: "TỨ",
    kun: "よ、よ・つ、よっ・つ、よん", on: "シ",
    examples: [
      { word: "四日", reading: "よっか", meaning: "Mùng 4" },
      { word: "四つ", reading: "よっつ", meaning: "4 cái" },
      { word: "四月", reading: "しがつ", meaning: "Tháng 4" },
    ],
  },
  {
    kanji: "五", lesson: 1, group: "1A", hanViet: "NGŨ",
    kun: "いつ、いつ・つ", on: "ゴ",
    examples: [
      { word: "五つ", reading: "いつつ", meaning: "5 cái" },
      { word: "五日", reading: "いつか", meaning: "Mùng 5" },
      { word: "五月", reading: "ごがつ", meaning: "Tháng 5" },
    ],
  },
  {
    kanji: "六", lesson: 1, group: "1A", hanViet: "LỤC",
    kun: "む、むい、む・つ、むっ・つ", on: "ロク",
    examples: [
      { word: "六日", reading: "むいか", meaning: "Mùng 6" },
      { word: "六つ", reading: "むっつ", meaning: "6 cái" },
      { word: "六月", reading: "ろくがつ", meaning: "Tháng 6" },
    ],
  },
  {
    kanji: "七", lesson: 1, group: "1A", hanViet: "THẤT",
    kun: "なな、なな・つ、なの", on: "シチ",
    examples: [
      { word: "七日", reading: "なのか", meaning: "Mùng 7" },
      { word: "七つ", reading: "ななつ", meaning: "7 cái" },
      { word: "七月", reading: "しちがつ", meaning: "Tháng 7" },
    ],
  },
  {
    kanji: "八", lesson: 1, group: "1B", hanViet: "BÁT",
    kun: "や、や・つ、やっ・つ、よう", on: "ハチ",
    examples: [
      { word: "八日", reading: "ようか", meaning: "Mùng 8" },
      { word: "八つ", reading: "やっつ", meaning: "8 cái" },
      { word: "八月", reading: "はちがつ", meaning: "Tháng 8" },
    ],
  },
  {
    kanji: "九", lesson: 1, group: "1B", hanViet: "CỬU",
    kun: "ここの、ここの・つ", on: "ク、キュウ",
    examples: [
      { word: "九日", reading: "ここのか", meaning: "Mùng 9" },
      { word: "九つ", reading: "ここのつ", meaning: "9 cái" },
      { word: "九月", reading: "くがつ", meaning: "Tháng 9" },
    ],
  },
  {
    kanji: "十", lesson: 1, group: "1B", hanViet: "THẬP",
    kun: "とお、と", on: "ジュウ、ジッ",
    examples: [
      { word: "十日", reading: "とおか", meaning: "Mùng 10" },
      { word: "十分な", reading: "じゅうぶんな", meaning: "Đầy đủ, trọn vẹn" },
      { word: "十月", reading: "じゅうがつ", meaning: "Tháng 10" },
    ],
  },
  {
    kanji: "百", lesson: 1, group: "1C", hanViet: "BÁCH",
    kun: "—", on: "ヒャク",
    examples: [
      { word: "百", reading: "ひゃく", meaning: "100" },
      { word: "三百", reading: "さんびゃく", meaning: "300" },
      { word: "六百", reading: "ろっぴゃく", meaning: "600" },
      { word: "八百", reading: "はっぴゃく", meaning: "800" },
    ],
  },
  {
    kanji: "千", lesson: 1, group: "1C", hanViet: "THIÊN",
    kun: "ち", on: "セン",
    examples: [
      { word: "二千", reading: "にせん", meaning: "2,000" },
      { word: "三千", reading: "さんぜん", meaning: "3,000" },
      { word: "八千", reading: "はっせん", meaning: "8,000" },
    ],
  },
  {
    kanji: "万", lesson: 1, group: "1C", hanViet: "VẠN",
    kun: "—", on: "マン、バン",
    examples: [
      { word: "一万", reading: "いちまん", meaning: "1 vạn = 10,000" },
      { word: "万里の長城", reading: "ばんりのちょうじょう", meaning: "Vạn Lý Trường Thành" },
    ],
  },
  {
    kanji: "円", lesson: 1, group: "1C", hanViet: "VIÊN",
    kun: "まる・い", on: "エン",
    examples: [
      { word: "円", reading: "えん", meaning: "Yên" },
      { word: "五円", reading: "ごえん", meaning: "5 yên" },
    ],
  },

  // ==================== BÀI 2 (10 chữ) ====================
  {
    kanji: "火", lesson: 2, group: "2A", hanViet: "HỎA",
    kun: "ひ、ほ", on: "カ",
    examples: [
      { word: "花火", reading: "はなび", meaning: "Pháo hoa" },
      { word: "火", reading: "ひ", meaning: "Lửa" },
      { word: "火曜日", reading: "かようび", meaning: "Thứ Ba" },
      { word: "火事", reading: "かじ", meaning: "Hỏa hoạn" },
    ],
  },
  {
    kanji: "畑", lesson: 2, group: "2A", hanViet: "ĐIỀN (Cánh đồng)",
    kun: "はた、はたけ", on: "—",
    examples: [
      { word: "畑", reading: "はたけ", meaning: "Cánh đồng" },
    ],
  },
  {
    kanji: "秋", lesson: 2, group: "2A", hanViet: "THU",
    kun: "あき", on: "シュウ",
    examples: [
      { word: "秋", reading: "あき", meaning: "Mùa thu" },
    ],
  },
  {
    kanji: "氷", lesson: 2, group: "2B", hanViet: "BĂNG",
    kun: "こおり、ひ", on: "ヒョウ",
    examples: [
      { word: "氷", reading: "こおり", meaning: "Băng, đá" },
    ],
  },
  {
    kanji: "泳", lesson: 2, group: "2B", hanViet: "VỊNH",
    kun: "およ・ぐ", on: "エイ",
    examples: [
      { word: "泳ぐ", reading: "およぐ", meaning: "Bơi" },
      { word: "水泳", reading: "すいえい", meaning: "Việc bơi lội" },
    ],
  },
  {
    kanji: "水", lesson: 2, group: "2B", hanViet: "THỦY",
    kun: "みず", on: "スイ",
    examples: [
      { word: "水", reading: "みず", meaning: "Nước" },
      { word: "水曜日", reading: "すいようび", meaning: "Thứ Tư" },
      { word: "水道", reading: "すいどう", meaning: "Nước máy" },
    ],
  },
  {
    kanji: "雨", lesson: 2, group: "2C", hanViet: "VŨ",
    kun: "あめ、あま", on: "ウ",
    examples: [
      { word: "雨", reading: "あめ", meaning: "Mưa" },
    ],
  },
  {
    kanji: "電", lesson: 2, group: "2C", hanViet: "ĐIỆN",
    kun: "—", on: "デン",
    examples: [
      { word: "電気", reading: "でんき", meaning: "Điện, bóng đèn" },
      { word: "電話", reading: "でんわ", meaning: "Điện thoại" },
      { word: "電車", reading: "でんしゃ", meaning: "Tàu điện" },
      { word: "電池", reading: "でんち", meaning: "Pin" },
      { word: "電源", reading: "でんげん", meaning: "Nguồn điện" },
    ],
  },
  {
    kanji: "雪", lesson: 2, group: "2C", hanViet: "TUYẾT",
    kun: "ゆき", on: "セツ",
    examples: [
      { word: "雪", reading: "ゆき", meaning: "Tuyết" },
    ],
  },
  {
    kanji: "雲", lesson: 2, group: "2C", hanViet: "VÂN",
    kun: "くも", on: "ウン",
    examples: [
      { word: "雲", reading: "くも", meaning: "Mây" },
    ],
  },

  // ==================== BÀI 3 (12 chữ) ====================
  {
    kanji: "日", lesson: 3, group: "3A", hanViet: "NHẬT",
    kun: "ひ、か", on: "ニチ、ジツ",
    examples: [
      { word: "母の日", reading: "ははのひ", meaning: "Ngày của mẹ" },
      { word: "日曜日", reading: "にちようび", meaning: "Chủ nhật" },
      { word: "二日", reading: "ふつか", meaning: "Mùng 2" },
      { word: "日本", reading: "にほん", meaning: "Nhật Bản" },
      { word: "毎日", reading: "まいにち", meaning: "Mỗi ngày" },
    ],
  },
  {
    kanji: "白", lesson: 3, group: "3A", hanViet: "BẠCH",
    kun: "しろ・い、しら", on: "ハク、ビャク",
    examples: [
      { word: "白い", reading: "しろい", meaning: "Màu trắng" },
    ],
  },
  {
    kanji: "早", lesson: 3, group: "3A", hanViet: "TẢO",
    kun: "はや・い", on: "ソウ、サッ",
    examples: [
      { word: "早い", reading: "はやい", meaning: "Sớm" },
    ],
  },
  {
    kanji: "月", lesson: 3, group: "3B", hanViet: "NGUYỆT",
    kun: "つき", on: "ゲツ、ガツ",
    examples: [
      { word: "月", reading: "つき", meaning: "Mặt trăng" },
      { word: "月曜日", reading: "げつようび", meaning: "Thứ Hai" },
      { word: "今月", reading: "こんげつ", meaning: "Tháng này" },
      { word: "来月", reading: "らいげつ", meaning: "Tháng sau" },
    ],
  },
  {
    kanji: "明", lesson: 3, group: "3B", hanViet: "MINH",
    kun: "あ・ける、あか・るい、あき", on: "メイ、ミョウ",
    examples: [
      { word: "明るい", reading: "あかるい", meaning: "Sáng" },
      { word: "明日", reading: "あした", meaning: "Ngày mai" },
      { word: "説明します", reading: "せつめいします", meaning: "Giải thích" },
      { word: "説明書", reading: "せつめいしょ", meaning: "Sách hướng dẫn" },
    ],
  },
  {
    kanji: "朝", lesson: 3, group: "3B", hanViet: "TRIỀU",
    kun: "あさ", on: "チョウ",
    examples: [
      { word: "朝", reading: "あさ", meaning: "Buổi sáng" },
      { word: "毎朝", reading: "まいあさ", meaning: "Mỗi sáng" },
      { word: "今朝", reading: "けさ", meaning: "Sáng nay" },
      { word: "朝食", reading: "ちょうしょく", meaning: "Bữa sáng" },
    ],
  },
  {
    kanji: "大", lesson: 3, group: "3C", hanViet: "ĐẠI",
    kun: "おお・きい", on: "ダイ、タイ",
    examples: [
      { word: "大きい", reading: "おおきい", meaning: "To, lớn" },
      { word: "適当な大きさに", reading: "てきとうなおおきさに", meaning: "Kích thước phù hợp" },
      { word: "大きな", reading: "おおきな", meaning: "To, lớn" },
      { word: "大学", reading: "だいがく", meaning: "Đại học" },
    ],
  },
  {
    kanji: "犬", lesson: 3, group: "3C", hanViet: "KHUYỂN",
    kun: "いぬ", on: "ケン",
    examples: [
      { word: "犬", reading: "いぬ", meaning: "Con chó" },
    ],
  },
  {
    kanji: "太", lesson: 3, group: "3C", hanViet: "THÁI",
    kun: "ふと・い、ふと・る", on: "タイ、タ",
    examples: [
      { word: "太い", reading: "ふとい", meaning: "Béo, mập" },
      { word: "太ります", reading: "ふとります", meaning: "Béo lên, mập lên" },
      { word: "太陽", reading: "たいよう", meaning: "Mặt trời" },
    ],
  },
  {
    kanji: "小", lesson: 3, group: "3D", hanViet: "TIỂU",
    kun: "こ、お、ちい・さい", on: "ショウ",
    examples: [
      { word: "小さい", reading: "ちいさい", meaning: "Nhỏ, bé" },
      { word: "小さな", reading: "ちいさな", meaning: "Nhỏ, bé" },
      { word: "小学校", reading: "しょうがっこう", meaning: "Trường tiểu học" },
      { word: "小説", reading: "しょうせつ", meaning: "Tiểu thuyết" },
      { word: "小説家", reading: "しょうせつか", meaning: "Tiểu thuyết gia" },
    ],
  },
  {
    kanji: "少", lesson: 3, group: "3D", hanViet: "THIỂU",
    kun: "すく・ない、すこ・し", on: "ショウ",
    examples: [
      { word: "少し", reading: "すこし", meaning: "Một chút" },
      { word: "少ない", reading: "すくない", meaning: "Ít" },
    ],
  },
  {
    kanji: "京", lesson: 3, group: "3D", hanViet: "KINH",
    kun: "—", on: "キョウ、ケイ",
    examples: [
      { word: "京都", reading: "きょうと", meaning: "Kyōto" },
      { word: "東京", reading: "とうきょう", meaning: "Tōkyō" },
    ],
  },

  // ==================== BÀI 4 (8 chữ) ====================
  {
    kanji: "木", lesson: 4, group: "4A", hanViet: "MỘC",
    kun: "き、こ", on: "ボク、モク",
    examples: [
      { word: "木", reading: "き", meaning: "Cây" },
      { word: "木曜日", reading: "もくようび", meaning: "Thứ Năm" },
    ],
  },
  {
    kanji: "林", lesson: 4, group: "4A", hanViet: "LÂM",
    kun: "はやし", on: "リン",
    examples: [
      { word: "林", reading: "はやし", meaning: "Rừng" },
    ],
  },
  {
    kanji: "森", lesson: 4, group: "4A", hanViet: "SÂM",
    kun: "もり", on: "シン",
    examples: [
      { word: "森", reading: "もり", meaning: "Rừng rậm" },
      { word: "森林", reading: "しんりん", meaning: "Vùng rừng rậm" },
    ],
  },
  {
    kanji: "本", lesson: 4, group: "4B", hanViet: "BẢN",
    kun: "もと", on: "ホン",
    examples: [
      { word: "日本", reading: "にほん", meaning: "Nhật Bản" },
      { word: "日本語", reading: "にほんご", meaning: "Tiếng Nhật" },
      { word: "本社", reading: "ほんしゃ", meaning: "Trụ sở chính" },
      { word: "本物", reading: "ほんもの", meaning: "Hàng thật" },
      { word: "絵本", reading: "えほん", meaning: "Truyện tranh, sách tranh" },
    ],
  },
  {
    kanji: "体", lesson: 4, group: "4B", hanViet: "THỂ",
    kun: "からだ", on: "タイ、テイ",
    examples: [
      { word: "体", reading: "からだ", meaning: "Cơ thể" },
      { word: "体にいい", reading: "からだにいい", meaning: "Tốt cho cơ thể" },
      { word: "体育館", reading: "たいいくかん", meaning: "Phòng tập thể dục" },
    ],
  },
  {
    kanji: "休", lesson: 4, group: "4B", hanViet: "HƯU",
    kun: "やす・む", on: "キュウ",
    examples: [
      { word: "休み", reading: "やすみ", meaning: "Nghỉ, vắng mặt" },
      { word: "昼休み", reading: "ひるやすみ", meaning: "Nghỉ trưa" },
      { word: "休憩します", reading: "きゅうけいします", meaning: "Nghỉ giải lao" },
      { word: "連休", reading: "れんきゅう", meaning: "Kì nghỉ, đợt nghỉ dài" },
    ],
  },
  {
    kanji: "長", lesson: 4, group: "4B", hanViet: "TRƯỜNG",
    kun: "なが・い", on: "チョウ",
    examples: [
      { word: "長い", reading: "ながい", meaning: "Dài" },
      { word: "長さ", reading: "ながさ", meaning: "Độ dài" },
      { word: "長生き", reading: "ながいき", meaning: "Sống lâu" },
      { word: "課長", reading: "かちょう", meaning: "Trưởng phòng" },
      { word: "社長", reading: "しゃちょう", meaning: "Giám đốc" },
      { word: "部長", reading: "ぶちょう", meaning: "Trưởng ban" },
    ],
  },
  {
    kanji: "髪", lesson: 4, group: "4B", hanViet: "PHÁT",
    kun: "かみ", on: "ハツ",
    examples: [
      { word: "髪", reading: "かみ", meaning: "Tóc" },
      { word: "髪の毛", reading: "かみのけ", meaning: "Sợi tóc" },
      { word: "前髪", reading: "まえがみ", meaning: "Tóc mái" },
    ],
  },

  // ==================== BÀI 5 (12 chữ) ====================
  {
    kanji: "土", lesson: 5, group: "5A", hanViet: "THỔ",
    kun: "つち", on: "ド",
    examples: [
      { word: "土曜日", reading: "どようび", meaning: "Thứ Bảy" },
      { word: "お土産", reading: "おみやげ", meaning: "Quà quê" },
    ],
  },
  {
    kanji: "上", lesson: 5, group: "5A", hanViet: "THƯỢNG",
    kun: "うえ、うわ、かみ、あ・げる、のぼ・る", on: "ジョウ",
    examples: [
      { word: "上", reading: "うえ", meaning: "Trên, bên trên" },
      { word: "上げます", reading: "あげます", meaning: "Cho, tặng" },
      { word: "上着", reading: "うわぎ", meaning: "Áo khoác" },
      { word: "以上", reading: "いじょう", meaning: "Hơn, trên (đi kèm giá trị); trên đây" },
      { word: "上手な", reading: "じょうずな", meaning: "Giỏi" },
    ],
  },
  {
    kanji: "下", lesson: 5, group: "5A", hanViet: "HẠ",
    kun: "した、おろ・す、お・りる、しも、もと、さ・げる、くだ・さる", on: "カ、ゲ",
    examples: [
      { word: "下", reading: "した", meaning: "Dưới, bên dưới" },
      { word: "下ろします", reading: "おろします", meaning: "Rút (tiền); hạ xuống" },
      { word: "地下", reading: "ちか", meaning: "Dưới mặt đất, tầng hầm" },
      { word: "以下", reading: "いか", meaning: "Dưới (đi kèm giá trị); dưới đây" },
      { word: "下手", reading: "へた", meaning: "Kém, không giỏi" },
    ],
  },
  {
    kanji: "不", lesson: 5, group: "5A", hanViet: "BẤT",
    kun: "—", on: "フ、ブ",
    examples: [
      { word: "不便", reading: "ふべん", meaning: "Sự bất tiện" },
      { word: "不思議な", reading: "ふしぎな", meaning: "Kì lạ, kì quái" },
    ],
  },
  {
    kanji: "石", lesson: 5, group: "5B", hanViet: "THẠCH",
    kun: "いし", on: "セキ、シャク、コク",
    examples: [
      { word: "石", reading: "いし", meaning: "Hòn đá" },
      { word: "石油", reading: "せきゆ", meaning: "Dầu mỏ" },
    ],
  },
  {
    kanji: "右", lesson: 5, group: "5B", hanViet: "HỮU",
    kun: "みぎ", on: "ウ、ユウ",
    examples: [
      { word: "右", reading: "みぎ", meaning: "Bên phải" },
    ],
  },
  {
    kanji: "左", lesson: 5, group: "5B", hanViet: "TẢ",
    kun: "ひだり", on: "サ",
    examples: [
      { word: "左", reading: "ひだり", meaning: "Bên trái" },
    ],
  },
  {
    kanji: "友", lesson: 5, group: "5B", hanViet: "HỮU",
    kun: "とも", on: "ユウ",
    examples: [
      { word: "友達", reading: "ともだち", meaning: "Bạn bè" },
      { word: "親友", reading: "しんゆう", meaning: "Bạn thân" },
    ],
  },
  {
    kanji: "夕", lesson: 5, group: "5C", hanViet: "TỊCH",
    kun: "ゆう", on: "セキ",
    examples: [
      { word: "夕方", reading: "ゆうがた", meaning: "Chiều tối" },
    ],
  },
  {
    kanji: "多", lesson: 5, group: "5C", hanViet: "ĐA",
    kun: "おお・い", on: "タ",
    examples: [
      { word: "多い", reading: "おおい", meaning: "Nhiều" },
      { word: "多分", reading: "たぶん", meaning: "Có lẽ" },
    ],
  },
  {
    kanji: "名", lesson: 5, group: "5C", hanViet: "DANH",
    kun: "な", on: "メイ、ミョウ",
    examples: [
      { word: "名前", reading: "なまえ", meaning: "Tên" },
      { word: "名刺", reading: "めいし", meaning: "Danh thiếp" },
      { word: "有名", reading: "ゆうめい", meaning: "Nổi tiếng" },
    ],
  },
  {
    kanji: "外", lesson: 5, group: "5C", hanViet: "NGOẠI",
    kun: "そと、ほか、はず・れる、はず・す", on: "ガイ、ゲ",
    examples: [
      { word: "外", reading: "そと", meaning: "Bên ngoài" },
      { word: "外れます", reading: "はずれます", meaning: "Tuột, lệch" },
      { word: "外します", reading: "はずします", meaning: "Tháo ra, gỡ bỏ, rời khỏi (chỗ)" },
      { word: "外国", reading: "がいこく", meaning: "Nước ngoài" },
      { word: "海外", reading: "かいがい", meaning: "Nước ngoài" },
    ],
  },

  // ==================== BÀI 6 (12 chữ) ====================
  {
    kanji: "金", lesson: 6, group: "6A", hanViet: "KIM",
    kun: "かね、かな", on: "キン、コン",
    examples: [
      { word: "お金", reading: "おかね", meaning: "Tiền" },
      { word: "金曜日", reading: "きんようび", meaning: "Thứ Sáu" },
      { word: "貯金します", reading: "ちょきんします", meaning: "Tiết kiệm tiền" },
      { word: "金額", reading: "きんがく", meaning: "Khoản tiền" },
      { word: "現金", reading: "げんきん", meaning: "Tiền mặt" },
    ],
  },
  {
    kanji: "銀", lesson: 6, group: "6A", hanViet: "NGÂN",
    kun: "—", on: "ギン",
    examples: [
      { word: "銀行", reading: "ぎんこう", meaning: "Ngân hàng" },
    ],
  },
  {
    kanji: "行", lesson: 6, group: "6A", hanViet: "HÀNH",
    kun: "い・く、ゆ・く、おこな・う", on: "コウ、ギョウ",
    examples: [
      { word: "行きます", reading: "いきます", meaning: "Đi" },
      { word: "行います", reading: "おこないます", meaning: "Tiến hành, tổ chức" },
    ],
  },
  {
    kanji: "半", lesson: 6, group: "6B", hanViet: "BÁN",
    kun: "なか・ば", on: "ハン",
    examples: [
      { word: "半分", reading: "はんぶん", meaning: "Một nửa, nửa phần" },
      { word: "半年", reading: "はんとし", meaning: "Nửa năm" },
    ],
  },
  {
    kanji: "米", lesson: 6, group: "6B", hanViet: "MỄ",
    kun: "こめ", on: "マイ、ベイ",
    examples: [
      { word: "米", reading: "こめ", meaning: "Gạo" },
    ],
  },
  {
    kanji: "来", lesson: 6, group: "6B", hanViet: "LAI",
    kun: "く・る、きた・す", on: "ライ",
    examples: [
      { word: "持って来ます", reading: "もってきます", meaning: "Mang đến" },
      { word: "来週", reading: "らいしゅう", meaning: "Tuần sau" },
      { word: "来年", reading: "らいねん", meaning: "Năm sau" },
      { word: "将来", reading: "しょうらい", meaning: "Tương lai" },
      { word: "再来月", reading: "さらいげつ", meaning: "Tháng sau nữa" },
    ],
  },
  {
    kanji: "前", lesson: 6, group: "6B", hanViet: "TIỀN",
    kun: "まえ", on: "ゼン",
    examples: [
      { word: "前", reading: "まえ", meaning: "Phía trước" },
      { word: "名前", reading: "なまえ", meaning: "Tên" },
      { word: "駅前", reading: "えきまえ", meaning: "Trước nhà ga" },
      { word: "午前", reading: "ごぜん", meaning: "Sáng (trước 12h)" },
    ],
  },
  {
    kanji: "帰", lesson: 6, group: "6B", hanViet: "QUY",
    kun: "かえ・る", on: "キ",
    examples: [
      { word: "帰ります", reading: "かえります", meaning: "Về, trở về (nhà)" },
      { word: "お帰りなさい", reading: "おかえりなさい", meaning: "Mừng bạn trở về" },
      { word: "帰国", reading: "きこく", meaning: "Về nước" },
    ],
  },
  {
    kanji: "良", lesson: 6, group: "6C", hanViet: "LƯƠNG",
    kun: "よ・い", on: "リョウ",
    examples: [
      { word: "良い", reading: "よい", meaning: "Tốt" },
    ],
  },
  {
    kanji: "食", lesson: 6, group: "6C", hanViet: "THỰC",
    kun: "たべ・る、く・う", on: "ショク、ジキ",
    examples: [
      { word: "食べます", reading: "たべます", meaning: "Ăn" },
      { word: "食事", reading: "しょくじ", meaning: "Bữa ăn" },
      { word: "和食", reading: "わしょく", meaning: "Đồ ăn kiểu Nhật" },
      { word: "食べ物", reading: "たべもの", meaning: "Đồ ăn" },
    ],
  },
  {
    kanji: "飲", lesson: 6, group: "6C", hanViet: "ẨM",
    kun: "の・む", on: "イン",
    examples: [
      { word: "飲みます", reading: "のみます", meaning: "Uống" },
      { word: "飲み物", reading: "のみもの", meaning: "Đồ uống" },
    ],
  },
  {
    kanji: "飯", lesson: 6, group: "6C", hanViet: "PHẠN",
    kun: "めし", on: "ハン",
    examples: [
      { word: "朝ご飯", reading: "あさごはん", meaning: "Bữa sáng" },
      { word: "昼ご飯", reading: "ひるごはん", meaning: "Bữa trưa" },
      { word: "晩ご飯", reading: "ばんごはん", meaning: "Bữa tối" },
    ],
  },

  // ==================== BÀI 7 (15 chữ) ====================
  {
    kanji: "今", lesson: 7, group: "7A", hanViet: "KIM",
    kun: "いま", on: "コン、キン",
    examples: [
      { word: "今", reading: "いま", meaning: "Bây giờ" },
      { word: "今晩", reading: "こんばん", meaning: "Tối nay" },
      { word: "今週", reading: "こんしゅう", meaning: "Tuần này" },
      { word: "今度", reading: "こんど", meaning: "Lần này; lần tới" },
    ],
  },
  {
    kanji: "会", lesson: 7, group: "7A", hanViet: "HỘI",
    kun: "あ・う", on: "カイ、エ",
    examples: [
      { word: "会います", reading: "あいます", meaning: "Gặp" },
      { word: "会社", reading: "かいしゃ", meaning: "Công ty" },
      { word: "会社員", reading: "かいしゃいん", meaning: "Nhân viên công ty" },
      { word: "会議", reading: "かいぎ", meaning: "Cuộc họp" },
    ],
  },
  {
    kanji: "合", lesson: 7, group: "7A", hanViet: "HỢP",
    kun: "あ・う", on: "カッ、ガッ、ゴウ",
    examples: [
      { word: "合います", reading: "あいます", meaning: "Hợp, phù hợp" },
      { word: "試合", reading: "しあい", meaning: "Trận đấu, cuộc thi" },
      { word: "間に合います", reading: "まにあいます", meaning: "Kịp (giờ)" },
      { word: "合格します", reading: "ごうかくします", meaning: "Đỗ, đậu (kì thi)" },
    ],
  },
  {
    kanji: "口", lesson: 7, group: "7B", hanViet: "KHẨU",
    kun: "くち", on: "コウ、ク",
    examples: [
      { word: "口", reading: "くち", meaning: "Miệng" },
      { word: "入り口", reading: "いりぐち", meaning: "Lối vào" },
      { word: "出口", reading: "でぐち", meaning: "Lối ra" },
    ],
  },
  {
    kanji: "中", lesson: 7, group: "7B", hanViet: "TRUNG",
    kun: "なか、うち、あた・る", on: "チュウ、ジュウ",
    examples: [
      { word: "中", reading: "なか", meaning: "Ở giữa, bên trong" },
      { word: "真ん中", reading: "まんなか", meaning: "Chính giữa" },
      { word: "中国", reading: "ちゅうごく", meaning: "Trung Quốc" },
      { word: "仕事中", reading: "しごとちゅう", meaning: "Đang làm việc" },
      { word: "世界中", reading: "せかいじゅう", meaning: "Trên khắp thế giới" },
    ],
  },
  {
    kanji: "古", lesson: 7, group: "7B", hanViet: "CỔ",
    kun: "ふる・い、ふる・す", on: "コ",
    examples: [
      { word: "古い", reading: "ふるい", meaning: "Cũ" },
    ],
  },
  {
    kanji: "牛", lesson: 7, group: "7B", hanViet: "NGƯU",
    kun: "うし", on: "ギュウ",
    examples: [
      { word: "牛", reading: "うし", meaning: "Con bò" },
      { word: "牛乳", reading: "ぎゅうにゅう", meaning: "Sữa bò" },
      { word: "牛肉", reading: "ぎゅうにく", meaning: "Thịt bò" },
      { word: "牛どん", reading: "ぎゅうどん", meaning: "Cơm thịt bò" },
    ],
  },
  {
    kanji: "物", lesson: 7, group: "7B", hanViet: "VẬT",
    kun: "もの", on: "ブツ、モツ",
    examples: [
      { word: "物", reading: "もの", meaning: "Đồ vật" },
      { word: "果物", reading: "くだもの", meaning: "Trái cây" },
      { word: "品物", reading: "しなもの", meaning: "Hàng hóa" },
      { word: "忘れ物", reading: "わすれもの", meaning: "Đồ bị bỏ quên" },
      { word: "着物", reading: "きもの", meaning: "Kimono" },
      { word: "食べ物", reading: "たべもの", meaning: "Đồ ăn" },
      { word: "飲み物", reading: "のみもの", meaning: "Đồ uống" },
      { word: "買い物します", reading: "かいものします", meaning: "Mua sắm" },
    ],
  },
  {
    kanji: "午", lesson: 7, group: "7C", hanViet: "NGỌ",
    kun: "—", on: "ゴ",
    examples: [
      { word: "午前", reading: "ごぜん", meaning: "Sáng (trước 12h)" },
      { word: "午後", reading: "ごご", meaning: "Chiều (sau 12h)" },
    ],
  },
  {
    kanji: "年", lesson: 7, group: "7C", hanViet: "NIÊN",
    kun: "とし", on: "ネン",
    examples: [
      { word: "～年", reading: "ねん", meaning: "Năm" },
      { word: "半年", reading: "はんとし", meaning: "Nửa năm" },
      { word: "来年", reading: "らいねん", meaning: "Năm sau" },
      { word: "去年", reading: "きょねん", meaning: "Năm ngoái" },
      { word: "再来年", reading: "さらいねん", meaning: "Năm sau nữa" },
    ],
  },
  {
    kanji: "生", lesson: 7, group: "7C", hanViet: "SINH",
    kun: "い・きる、う・まれる、なま、は・える", on: "セイ、ショウ",
    examples: [
      { word: "生け花", reading: "いけばな", meaning: "Nghệ thuật cắm hoa" },
      { word: "生まれます", reading: "うまれます", meaning: "Được sinh ra" },
      { word: "長生き", reading: "ながいき", meaning: "Sống lâu" },
      { word: "学生", reading: "がくせい", meaning: "Học sinh" },
      { word: "誕生日", reading: "たんじょうび", meaning: "Ngày sinh / ngày sinh nhật" },
    ],
  },
  {
    kanji: "気", lesson: 7, group: "7C", hanViet: "KHÍ",
    kun: "—", on: "キ、ケ",
    examples: [
      { word: "天気", reading: "てんき", meaning: "Thời tiết" },
      { word: "病気", reading: "びょうき", meaning: "Bệnh, ốm" },
      { word: "人気", reading: "にんき", meaning: "Được yêu thích" },
      { word: "空気", reading: "くうき", meaning: "Không khí" },
      { word: "天気予報", reading: "てんきよほう", meaning: "Dự báo thời tiết" },
    ],
  },
  {
    kanji: "子", lesson: 7, group: "7D", hanViet: "TỬ",
    kun: "こ", on: "シ、ス",
    examples: [
      { word: "息子", reading: "むすこ", meaning: "Con trai" },
      { word: "子供", reading: "こども", meaning: "Trẻ em" },
      { word: "電子辞書", reading: "でんしじしょ", meaning: "Từ điển điện tử" },
      { word: "調子", reading: "ちょうし", meaning: "Tình trạng, trạng thái" },
      { word: "お菓子", reading: "おかし", meaning: "Bánh kẹo" },
    ],
  },
  {
    kanji: "字", lesson: 7, group: "7D", hanViet: "TỰ",
    kun: "あざ", on: "ジ",
    examples: [
      { word: "漢字", reading: "かんじ", meaning: "Chữ Hán" },
      { word: "ローマ字", reading: "ろーまじ", meaning: "Chữ Latinh" },
    ],
  },
  {
    kanji: "学", lesson: 7, group: "7D", hanViet: "HỌC",
    kun: "まな・ぶ", on: "ガク",
    examples: [
      { word: "留学生", reading: "りゅうがくせい", meaning: "Du học sinh" },
      { word: "見学", reading: "けんがく", meaning: "Tham quan với mục đích học tập" },
      { word: "大学院", reading: "だいがくいん", meaning: "Cao học" },
      { word: "学校", reading: "がっこう", meaning: "Trường học" },
      { word: "入学", reading: "にゅうがく", meaning: "Nhập học" },
    ],
  },

  // ==================== BÀI 8 (12 chữ) ====================
  {
    kanji: "手", lesson: 8, group: "8A", hanViet: "THỦ",
    kun: "て、た", on: "ズ、シュ",
    examples: [
      { word: "手", reading: "て", meaning: "Tay" },
      { word: "手紙", reading: "てがみ", meaning: "Bức thư" },
      { word: "手帳", reading: "てちょう", meaning: "Sổ tay" },
      { word: "お手洗い", reading: "おてあらい", meaning: "Nhà vệ sinh" },
      { word: "下手な", reading: "へたな", meaning: "Kém, yếu" },
      { word: "切手", reading: "きって", meaning: "Tem" },
      { word: "手袋", reading: "てぶくろ", meaning: "Găng tay" },
      { word: "歌手", reading: "かしゅ", meaning: "Ca sĩ" },
      { word: "運転手", reading: "うんてんしゅ", meaning: "Người lái xe" },
    ],
  },
  {
    kanji: "毛", lesson: 8, group: "8A", hanViet: "MAO",
    kun: "け", on: "モウ",
    examples: [
      { word: "毛", reading: "け", meaning: "Lông" },
      { word: "毛糸", reading: "けいと", meaning: "Sợi len" },
      { word: "毛布", reading: "もうふ", meaning: "Chăn, chăn lông" },
    ],
  },
  {
    kanji: "父", lesson: 8, group: "8A", hanViet: "PHỤ",
    kun: "ちち", on: "フ",
    examples: [
      { word: "父", reading: "ちち", meaning: "Bố (mình)" },
      { word: "お父さん", reading: "おとうさん", meaning: "Bố (người khác)" },
      { word: "祖父", reading: "そふ", meaning: "Ông (mình)" },
    ],
  },
  {
    kanji: "交", lesson: 8, group: "8A", hanViet: "GIAO",
    kun: "ま・ざる、まじ・える、か・わす", on: "コウ",
    examples: [
      { word: "交通", reading: "こうつう", meaning: "Giao thông" },
      { word: "交差点", reading: "こうさてん", meaning: "Ngã tư, giao điểm" },
      { word: "交番", reading: "こうばん", meaning: "Đồn cảnh sát" },
    ],
  },
  {
    kanji: "校", lesson: 8, group: "8A", hanViet: "HIỆU",
    kun: "—", on: "コウ",
    examples: [
      { word: "学校", reading: "がっこう", meaning: "Trường học" },
      { word: "高校", reading: "こうこう", meaning: "Trường cấp 3" },
    ],
  },
  {
    kanji: "母", lesson: 8, group: "8B", hanViet: "MẪU",
    kun: "はは", on: "ボ",
    examples: [
      { word: "母", reading: "はは", meaning: "Mẹ (mình)" },
      { word: "お母さん", reading: "おかあさん", meaning: "Mẹ (người khác)" },
      { word: "母の日", reading: "ははのひ", meaning: "Ngày của mẹ" },
      { word: "祖母", reading: "そぼ", meaning: "Bà (mình)" },
    ],
  },
  {
    kanji: "毎", lesson: 8, group: "8B", hanViet: "MỖI",
    kun: "—", on: "マイ",
    examples: [
      { word: "毎朝", reading: "まいあさ", meaning: "Mỗi sáng" },
      { word: "毎晩", reading: "まいばん", meaning: "Mỗi tối" },
      { word: "毎日", reading: "まいにち", meaning: "Mỗi ngày" },
      { word: "毎週", reading: "まいしゅう", meaning: "Mỗi tuần" },
    ],
  },
  {
    kanji: "海", lesson: 8, group: "8B", hanViet: "HẢI",
    kun: "うみ", on: "カイ",
    examples: [
      { word: "海", reading: "うみ", meaning: "Biển" },
      { word: "海外", reading: "かいがい", meaning: "Nước ngoài" },
      { word: "海岸", reading: "かいがん", meaning: "Bờ biển" },
    ],
  },
  {
    kanji: "元", lesson: 8, group: "8C", hanViet: "NGUYÊN",
    kun: "もと", on: "ゲン、ガン",
    examples: [
      { word: "元気な", reading: "げんきな", meaning: "Khỏe mạnh" },
    ],
  },
  {
    kanji: "兄", lesson: 8, group: "8C", hanViet: "HUYNH",
    kun: "あに", on: "ケイ、キョウ",
    examples: [
      { word: "兄", reading: "あに", meaning: "Anh trai (mình)" },
      { word: "兄弟", reading: "きょうだい", meaning: "Anh em" },
    ],
  },
  {
    kanji: "先", lesson: 8, group: "8C", hanViet: "TIÊN",
    kun: "さき", on: "セン",
    examples: [
      { word: "先生", reading: "せんせい", meaning: "Giáo viên" },
    ],
  },
  {
    kanji: "光", lesson: 8, group: "8C", hanViet: "QUANG",
    kun: "ひかり、ひか・る", on: "コウ",
    examples: [
      { word: "光", reading: "ひかり", meaning: "Ánh sáng" },
    ],
  },

  // ==================== BÀI 9 (13 chữ) ====================
  {
    kanji: "立", lesson: 9, group: "9A", hanViet: "LẬP",
    kun: "た・つ、た・てる", on: "リツ",
    examples: [
      { word: "立ちます", reading: "たちます", meaning: "Đứng" },
      { word: "役に立ちます", reading: "やくにたちます", meaning: "Giúp ích" },
      { word: "立入禁止", reading: "たちいりきんし", meaning: "Cấm vào" },
      { word: "組み立てます", reading: "くみたてます", meaning: "Xây dựng, lắp ghép" },
    ],
  },
  {
    kanji: "音", lesson: 9, group: "9A", hanViet: "ÂM",
    kun: "おと、ね", on: "オン",
    examples: [
      { word: "音", reading: "おと", meaning: "Âm thanh" },
      { word: "発音", reading: "はつおん", meaning: "Phát âm" },
      { word: "音楽家", reading: "おんがくか", meaning: "Nhạc sĩ" },
      { word: "録音します", reading: "ろくおんします", meaning: "Ghi âm" },
    ],
  },
  {
    kanji: "暗", lesson: 9, group: "9A", hanViet: "ÁM",
    kun: "くら・い", on: "アン",
    examples: [
      { word: "暗い", reading: "くらい", meaning: "Tối" },
    ],
  },
  {
    kanji: "新", lesson: 9, group: "9A", hanViet: "TÂN",
    kun: "あたら・しい、あら・た", on: "シン",
    examples: [
      { word: "新しい", reading: "あたらしい", meaning: "Mới" },
      { word: "新聞", reading: "しんぶん", meaning: "Tờ báo" },
      { word: "新幹線", reading: "しんかんせん", meaning: "Tàu siêu tốc" },
      { word: "新聞社", reading: "しんぶんしゃ", meaning: "Tòa soạn báo" },
      { word: "新年会", reading: "しんねんかい", meaning: "Tiệc mừng năm mới" },
    ],
  },
  {
    kanji: "親", lesson: 9, group: "9A", hanViet: "THÂN",
    kun: "おや、した・しい、した・しむ", on: "シン",
    examples: [
      { word: "親", reading: "おや", meaning: "Bố mẹ" },
      { word: "親しい", reading: "したしい", meaning: "Thân thiết" },
      { word: "親切", reading: "しんせつ", meaning: "Tốt bụng" },
      { word: "親友", reading: "しんゆう", meaning: "Bạn thân" },
      { word: "両親", reading: "りょうしん", meaning: "Bố mẹ" },
    ],
  },
  {
    kanji: "耳", lesson: 9, group: "9B", hanViet: "NHĨ",
    kun: "みみ", on: "ジ",
    examples: [
      { word: "耳", reading: "みみ", meaning: "Tai" },
    ],
  },
  {
    kanji: "門", lesson: 9, group: "9B", hanViet: "MÔN",
    kun: "かど", on: "モン",
    examples: [
      { word: "専門", reading: "せんもん", meaning: "Chuyên môn" },
      { word: "入門", reading: "にゅうもん", meaning: "Nhập môn" },
    ],
  },
  {
    kanji: "聞", lesson: 9, group: "9B", hanViet: "VĂN",
    kun: "き・く", on: "ブン",
    examples: [
      { word: "聞きます", reading: "ききます", meaning: "Nghe" },
      { word: "聞こえます", reading: "きこえます", meaning: "Nghe thấy" },
      { word: "新聞", reading: "しんぶん", meaning: "Báo, tờ báo" },
    ],
  },
  {
    kanji: "間", lesson: 9, group: "9B", hanViet: "GIAN",
    kun: "あいだ、ま", on: "ケン、カン",
    examples: [
      { word: "間", reading: "あいだ", meaning: "Ở giữa" },
      { word: "間に合います", reading: "まにあいます", meaning: "Kịp (giờ)" },
      { word: "昼間", reading: "ひるま", meaning: "Ban ngày" },
      { word: "仲間", reading: "なかま", meaning: "Bạn bè, đồng nghiệp" },
      { word: "時間", reading: "じかん", meaning: "Thời gian" },
    ],
  },
  {
    kanji: "車", lesson: 9, group: "9C", hanViet: "XA",
    kun: "くるま", on: "シャ",
    examples: [
      { word: "車", reading: "くるま", meaning: "Xe ô tô" },
      { word: "電車", reading: "でんしゃ", meaning: "Tàu điện" },
      { word: "自動車", reading: "じどうしゃ", meaning: "Xe ô tô, xe hơi" },
      { word: "自転車", reading: "じてんしゃ", meaning: "Xe đạp" },
      { word: "駐車場", reading: "ちゅうしゃじょう", meaning: "Bãi đỗ xe" },
    ],
  },
  {
    kanji: "運", lesson: 9, group: "9C", hanViet: "VẬN",
    kun: "はこ・ぶ", on: "ウン",
    examples: [
      { word: "運びます", reading: "はこびます", meaning: "Vận chuyển" },
      { word: "運転します", reading: "うんてんします", meaning: "Lái xe" },
      { word: "運転手", reading: "うんてんしゅ", meaning: "Người lái xe" },
      { word: "運動します", reading: "うんどうします", meaning: "Vận động" },
      { word: "運動会", reading: "うんどうかい", meaning: "Hội thi thể thao" },
    ],
  },
  {
    kanji: "軽", lesson: 9, group: "9C", hanViet: "KHINH",
    kun: "かる・い、かろ・やか", on: "ケイ",
    examples: [
      { word: "軽い", reading: "かるい", meaning: "Nhẹ" },
    ],
  },
  {
    kanji: "重", lesson: 9, group: "9C", hanViet: "TRỌNG",
    kun: "おも・い、かさ・ねる", on: "ジュウ、チョウ",
    examples: [
      { word: "重い", reading: "おもい", meaning: "Nặng" },
    ],
  },

  // ==================== BÀI 10 (12 chữ) ====================
  {
    kanji: "寺", lesson: 10, group: "10A", hanViet: "TỰ",
    kun: "てら", on: "ジ",
    examples: [
      { word: "お寺", reading: "おてら", meaning: "Ngôi Chùa" },
    ],
  },
  {
    kanji: "時", lesson: 10, group: "10A", hanViet: "THỜI",
    kun: "とき", on: "ジ",
    examples: [
      { word: "時計", reading: "とけい", meaning: "Đồng hồ" },
      { word: "時々", reading: "ときどき", meaning: "Thi thoảng" },
      { word: "何時", reading: "なんじ", meaning: "Mấy giờ" },
      { word: "時間", reading: "じかん", meaning: "Thời gian" },
    ],
  },
  {
    kanji: "待", lesson: 10, group: "10A", hanViet: "ĐÃI",
    kun: "ま・つ", on: "タイ",
    examples: [
      { word: "待ちます", reading: "まちます", meaning: "Chờ, đợi" },
      { word: "お待ちください", reading: "おまちください", meaning: "Vui lòng chờ (một chút)" },
      { word: "お待たせしました", reading: "おまたせしました", meaning: "Xin lỗi vì đã để bạn phải chờ" },
      { word: "招待します", reading: "しょうたいします", meaning: "Mời" },
    ],
  },
  {
    kanji: "何", lesson: 10, group: "10A", hanViet: "HÀ",
    kun: "なん、なに", on: "—",
    examples: [
      { word: "何", reading: "なに / なん", meaning: "Cái gì" },
      { word: "何歳", reading: "なんさい", meaning: "Bao nhiêu tuổi" },
      { word: "何階", reading: "なんかい", meaning: "Tầng mấy" },
      { word: "何時", reading: "なんじ", meaning: "Mấy giờ" },
    ],
  },
  {
    kanji: "荷", lesson: 10, group: "10A", hanViet: "HÀ (Hành lí)",
    kun: "に", on: "カ",
    examples: [
      { word: "荷物", reading: "にもつ", meaning: "Hành lí" },
    ],
  },
  {
    kanji: "歌", lesson: 10, group: "10A", hanViet: "CA",
    kun: "うた、うた・う", on: "カ",
    examples: [
      { word: "歌", reading: "うた", meaning: "Bài hát" },
      { word: "歌います", reading: "うたいます", meaning: "Hát" },
      { word: "歌手", reading: "かしゅ", meaning: "Ca sĩ" },
    ],
  },
  {
    kanji: "目", lesson: 10, group: "10B", hanViet: "MỤC",
    kun: "め、ま", on: "モク、ボク",
    examples: [
      { word: "目覚まし時計", reading: "めざましどけい", meaning: "Đồng hồ báo thức" },
      { word: "目的", reading: "もくてき", meaning: "Mục đích" },
      { word: "目指します", reading: "めざします", meaning: "Nhắm, hướng đến (mục tiêu)" },
    ],
  },
  {
    kanji: "自", lesson: 10, group: "10B", hanViet: "TỰ",
    kun: "みずか・ら", on: "シ、ジ",
    examples: [
      { word: "自転車", reading: "じてんしゃ", meaning: "Xe đạp" },
      { word: "自動車", reading: "じどうしゃ", meaning: "Xe hơi, xe ô tô" },
      { word: "自分で", reading: "じぶんで", meaning: "Tự mình" },
      { word: "自由に", reading: "じゆうに", meaning: "Tự do" },
      { word: "自然", reading: "しぜん", meaning: "Tự nhiên" },
    ],
  },
  {
    kanji: "見", lesson: 10, group: "10B", hanViet: "KIẾN",
    kun: "み・る", on: "ケン",
    examples: [
      { word: "お花見", reading: "おはなみ", meaning: "Ngắm hoa" },
      { word: "お見舞い", reading: "おみまい", meaning: "Thăm hỏi (người bệnh)" },
      { word: "意見", reading: "いけん", meaning: "Ý kiến" },
      { word: "見学します", reading: "けんがくします", meaning: "Tham quan với mục đích học tập" },
      { word: "発見します", reading: "はっけんします", meaning: "Phát hiện, tìm ra" },
    ],
  },
  {
    kanji: "貝", lesson: 10, group: "10B", hanViet: "BỐI",
    kun: "かい", on: "—",
    examples: [
      { word: "貝", reading: "かい", meaning: "Con sò" },
    ],
  },
  {
    kanji: "買", lesson: 10, group: "10B", hanViet: "MÃI",
    kun: "か・う", on: "バイ",
    examples: [
      { word: "買います", reading: "かいます", meaning: "Mua" },
      { word: "買い物します", reading: "かいものします", meaning: "Mua sắm" },
    ],
  },
  {
    kanji: "具", lesson: 10, group: "10B", hanViet: "CỤ",
    kun: "—", on: "グ",
    examples: [
      { word: "具合", reading: "ぐあい", meaning: "Tình trạng, trạng thái" },
      { word: "道具", reading: "どうぐ", meaning: "Dụng cụ" },
    ],
  },

  // ==================== BÀI 11 (9 chữ) ====================
  {
    kanji: "人", lesson: 11, group: "11A", hanViet: "NHÂN",
    kun: "ひと", on: "ジン、ニン",
    examples: [
      { word: "人", reading: "ひと", meaning: "Người" },
      { word: "あの人", reading: "あのひと", meaning: "Người đó" },
      { word: "ベトナム人", reading: "べとなむじん", meaning: "Người Việt Nam" },
      { word: "大人", reading: "おとな", meaning: "Người lớn" },
      { word: "一人で", reading: "ひとりで", meaning: "Một mình" },
      { word: "人口", reading: "じんこう", meaning: "Dân số" },
      { word: "恋人", reading: "こいびと", meaning: "Người yêu" },
      { word: "ご主人", reading: "ごしゅじん", meaning: "Chồng (người khác)" },
      { word: "人形", reading: "にんぎょう", meaning: "Búp bê" },
    ],
  },
  {
    kanji: "入", lesson: 11, group: "11A", hanViet: "NHẬP",
    kun: "い・れる、い・る、はい・る", on: "ニュウ",
    examples: [
      { word: "入れます", reading: "いれます", meaning: "Cho vào, bật (điện, công tắc)" },
      { word: "押し入れ", reading: "おしいれ", meaning: "Tủ âm tường" },
      { word: "入り口", reading: "いりぐち", meaning: "Cửa vào, lối vào" },
      { word: "入院します", reading: "にゅういんします", meaning: "Nhập viện" },
      { word: "入ります", reading: "はいります", meaning: "Đi vào, vào ～" },
      { word: "入力します", reading: "にゅうりょくします", meaning: "Nhập / Điền (thông tin)" },
      { word: "輸入します", reading: "ゆにゅうします", meaning: "Nhập khẩu" },
      { word: "入学します", reading: "にゅうがくします", meaning: "Nhập học" },
    ],
  },
  {
    kanji: "内", lesson: 11, group: "11A", hanViet: "NỘI",
    kun: "うち", on: "ナイ",
    examples: [
      { word: "内", reading: "うち", meaning: "Bên trong" },
      { word: "内容", reading: "ないよう", meaning: "Nội dung" },
    ],
  },
  {
    kanji: "肉", lesson: 11, group: "11A", hanViet: "NHỤC",
    kun: "—", on: "ニク",
    examples: [
      { word: "肉", reading: "にく", meaning: "Thịt" },
      { word: "豚肉", reading: "ぶたにく", meaning: "Thịt lợn" },
      { word: "とり肉", reading: "とりにく", meaning: "Thịt gà" },
      { word: "牛肉", reading: "ぎゅうにく", meaning: "Thịt bò" },
    ],
  },
  {
    kanji: "山", lesson: 11, group: "11B", hanViet: "SƠN",
    kun: "やま", on: "サン",
    examples: [
      { word: "山", reading: "やま", meaning: "Núi" },
      { word: "富士山", reading: "ふじさん", meaning: "Núi Phú Sĩ" },
    ],
  },
  {
    kanji: "出", lesson: 11, group: "11B", hanViet: "XUẤT",
    kun: "で・る、だ・す", on: "シュツ",
    examples: [
      { word: "出ます", reading: "でます", meaning: "Xuất hiện, ra khỏi" },
      { word: "出口", reading: "でぐち", meaning: "Cửa ra" },
      { word: "お出かけ", reading: "おでかけ", meaning: "Ra ngoài" },
      { word: "出発します", reading: "しゅっぱつします", meaning: "Xuất phát" },
      { word: "出張します", reading: "しゅっちょうします", meaning: "Đi công tác" },
    ],
  },
  {
    kanji: "言", lesson: 11, group: "11B", hanViet: "NGÔN",
    kun: "い・う、こと", on: "ゲン、ゴン",
    examples: [
      { word: "言います", reading: "いいます", meaning: "Nói" },
      { word: "言い伝え", reading: "いいつたえ", meaning: "Sự truyền miệng" },
    ],
  },
  {
    kanji: "話", lesson: 11, group: "11B", hanViet: "THOẠI",
    kun: "はなし、はな・す", on: "ワ",
    examples: [
      { word: "話します", reading: "はなします", meaning: "Nói chuyện" },
      { word: "お世話になります", reading: "おせわになります", meaning: "Mong nhận được sự quan tâm giúp đỡ" },
      { word: "電話", reading: "でんわ", meaning: "Điện thoại" },
      { word: "会話", reading: "かいわ", meaning: "Hội thoại" },
    ],
  },
  {
    kanji: "語", lesson: 11, group: "11B", hanViet: "NGỮ",
    kun: "かた・る、かた・らう", on: "ゴ",
    examples: [
      { word: "英語", reading: "えいご", meaning: "Tiếng Anh" },
      { word: "日本語", reading: "にほんご", meaning: "Tiếng Nhật" },
      { word: "何語", reading: "なにご", meaning: "Ngôn ngữ gì?" },
    ],
  },

  // ==================== BÀI 12 (10 chữ) ====================
  {
    kanji: "田", lesson: 12, group: "12A", hanViet: "ĐIỀN",
    kun: "た", on: "デン",
    examples: [
      { word: "田んぼ", reading: "たんぼ", meaning: "Ruộng (lúa)" },
      { word: "田中", reading: "たなか", meaning: "(Tên người) Tanaka" },
    ],
  },
  {
    kanji: "男", lesson: 12, group: "12A", hanViet: "NAM",
    kun: "おとこ", on: "ダン、ナン",
    examples: [
      { word: "男の子", reading: "おとこのこ", meaning: "Cậu bé" },
      { word: "男の人", reading: "おとこのひと", meaning: "Người đàn ông" },
      { word: "男性", reading: "だんせい", meaning: "Đàn ông, nam giới" },
    ],
  },
  {
    kanji: "町", lesson: 12, group: "12A", hanViet: "ĐINH",
    kun: "まち", on: "チョウ",
    examples: [
      { word: "町", reading: "まち", meaning: "Thành phố" },
    ],
  },
  {
    kanji: "魚", lesson: 12, group: "12A", hanViet: "NGƯ",
    kun: "さかな、うお", on: "ギョ",
    examples: [
      { word: "魚", reading: "さかな", meaning: "Cá" },
    ],
  },
  {
    kanji: "女", lesson: 12, group: "12B", hanViet: "NỮ",
    kun: "おんな、め", on: "ジョ、ニョ、ニョウ",
    examples: [
      { word: "女の人", reading: "おんなのひと", meaning: "Cô gái" },
      { word: "女の子", reading: "おんなのこ", meaning: "Bé gái" },
      { word: "彼女", reading: "かのじょ", meaning: "Cô ấy, bạn gái" },
      { word: "女性", reading: "じょせい", meaning: "Nữ giới, phụ nữ" },
    ],
  },
  {
    kanji: "好", lesson: 12, group: "12B", hanViet: "HẢO",
    kun: "す・き、この・む", on: "コウ",
    examples: [
      { word: "好きな", reading: "すきな", meaning: "Thích" },
      { word: "大好きな", reading: "だいすきな", meaning: "Rất thích, yêu thích" },
    ],
  },
  {
    kanji: "安", lesson: 12, group: "12B", hanViet: "AN",
    kun: "やす・い", on: "アン",
    examples: [
      { word: "安い", reading: "やすい", meaning: "Rẻ" },
      { word: "安心します", reading: "あんしんします", meaning: "Yên tâm" },
      { word: "安全", reading: "あんぜん", meaning: "An toàn" },
    ],
  },
  {
    kanji: "士", lesson: 12, group: "12C", hanViet: "SĨ",
    kun: "—", on: "シ",
    examples: [
      { word: "富士山", reading: "ふじさん", meaning: "Núi Phú Sĩ" },
    ],
  },
  {
    kanji: "売", lesson: 12, group: "12C", hanViet: "MẠI",
    kun: "う・る、う・れる", on: "バイ",
    examples: [
      { word: "売り場", reading: "うりば", meaning: "Quầy bán hàng" },
      { word: "売ります", reading: "うります", meaning: "Bán" },
      { word: "売れます", reading: "うれます", meaning: "Bán chạy" },
    ],
  },
  {
    kanji: "読", lesson: 12, group: "12C", hanViet: "ĐỘC",
    kun: "よ・む", on: "ドク",
    examples: [
      { word: "読みます", reading: "よみます", meaning: "Đọc" },
      { word: "読み方", reading: "よみかた", meaning: "Cách đọc" },
    ],
  },

  // ==================== BÀI 13 (12 chữ) ====================
  {
    kanji: "界", lesson: 13, group: "13A", hanViet: "GIỚI",
    kun: "—", on: "カイ",
    examples: [
      { word: "世界", reading: "せかい", meaning: "Thế giới" },
      { word: "世界中", reading: "せかいじゅう", meaning: "Trên khắp thế giới" },
    ],
  },
  {
    kanji: "東", lesson: 13, group: "13A", hanViet: "ĐÔNG",
    kun: "ひがし", on: "トウ",
    examples: [
      { word: "東", reading: "ひがし", meaning: "Hướng Đông" },
      { word: "東京", reading: "とうきょう", meaning: "Tokyo" },
    ],
  },
  {
    kanji: "画", lesson: 13, group: "13A", hanViet: "HỌA / HOẠCH",
    kun: "—", on: "ガ、カク",
    examples: [
      { word: "映画", reading: "えいが", meaning: "Phim (ảnh)" },
    ],
  },
  {
    kanji: "北", lesson: 13, group: "13B", hanViet: "BẮC",
    kun: "きた", on: "ホク",
    examples: [
      { word: "北", reading: "きた", meaning: "Hướng Bắc" },
    ],
  },
  {
    kanji: "花", lesson: 13, group: "13B", hanViet: "HOA",
    kun: "はな", on: "カ",
    examples: [
      { word: "花", reading: "はな", meaning: "Hoa" },
      { word: "花見", reading: "はなみ", meaning: "Ngắm hoa" },
      { word: "生け花", reading: "いけばな", meaning: "Nghệ thuật cắm hoa" },
      { word: "花火", reading: "はなび", meaning: "Pháo hoa" },
    ],
  },
  {
    kanji: "茶", lesson: 13, group: "13B", hanViet: "TRÀ",
    kun: "—", on: "チャ、サ",
    examples: [
      { word: "お茶", reading: "おちゃ", meaning: "Trà" },
      { word: "紅茶", reading: "こうちゃ", meaning: "Hồng trà" },
      { word: "喫茶店", reading: "きっさてん", meaning: "Quán giải khát" },
    ],
  },
  {
    kanji: "草", lesson: 13, group: "13B", hanViet: "THẢO",
    kun: "くさ", on: "ソウ",
    examples: [
      { word: "草", reading: "くさ", meaning: "Cỏ" },
    ],
  },
  {
    kanji: "西", lesson: 13, group: "13C", hanViet: "TÂY",
    kun: "にし", on: "セイ、サイ",
    examples: [
      { word: "西", reading: "にし", meaning: "Hướng Tây" },
    ],
  },
  {
    kanji: "酒", lesson: 13, group: "13C", hanViet: "TỬU",
    kun: "さけ、さか", on: "シュ",
    examples: [
      { word: "お酒", reading: "おさけ", meaning: "Rượu" },
      { word: "梅酒", reading: "うめしゅ", meaning: "Rượu mơ" },
    ],
  },
  {
    kanji: "書", lesson: 13, group: "13C", hanViet: "THƯ",
    kun: "か・く", on: "ショ",
    examples: [
      { word: "書きます", reading: "かきます", meaning: "Viết" },
      { word: "辞書", reading: "じしょ", meaning: "Từ điển" },
      { word: "図書館", reading: "としょかん", meaning: "Thư viện" },
      { word: "説明書", reading: "せつめいしょ", meaning: "Sách hướng dẫn" },
    ],
  },
  {
    kanji: "川", lesson: 13, group: "13C", hanViet: "XUYÊN",
    kun: "かわ", on: "セン",
    examples: [
      { word: "川", reading: "かわ", meaning: "Sông" },
    ],
  },
  {
    kanji: "南", lesson: 13, group: "13C", hanViet: "NAM",
    kun: "みなみ", on: "ナン、ナ",
    examples: [
      { word: "南", reading: "みなみ", meaning: "Hướng Nam" },
      { word: "南北", reading: "なんぼく", meaning: "Bắc Nam" },
    ],
  },

  // ==================== BÀI 14 (10 chữ) ====================
  {
    kanji: "方", lesson: 14, group: "14A", hanViet: "PHƯƠNG",
    kun: "かた", on: "ホウ",
    examples: [
      { word: "あの方", reading: "あのかた", meaning: "Ngài ấy, vị ấy" },
      { word: "読み方", reading: "よみかた", meaning: "Cách đọc" },
      { word: "方法", reading: "ほうほう", meaning: "Phương pháp, cách thức" },
    ],
  },
  {
    kanji: "旅", lesson: 14, group: "14A", hanViet: "LỮ",
    kun: "たび", on: "リョ",
    examples: [
      { word: "旅行", reading: "りょこう", meaning: "Du lịch" },
      { word: "旅行先", reading: "りょこうさき", meaning: "Địa điểm du lịch" },
      { word: "旅館", reading: "りょかん", meaning: "Nhà trọ, lữ quán" },
    ],
  },
  {
    kanji: "族", lesson: 14, group: "14A", hanViet: "TỘC",
    kun: "—", on: "ゾク",
    examples: [
      { word: "家族", reading: "かぞく", meaning: "Gia đình" },
    ],
  },
  {
    kanji: "社", lesson: 14, group: "14B", hanViet: "XÃ",
    kun: "やしろ", on: "シャ",
    examples: [
      { word: "社会", reading: "しゃかい", meaning: "Xã hội" },
      { word: "会社", reading: "かいしゃ", meaning: "Công ty" },
      { word: "会社員", reading: "かいしゃいん", meaning: "Nhân viên công ty" },
      { word: "社長", reading: "しゃちょう", meaning: "Giám đốc" },
    ],
  },
  {
    kanji: "分", lesson: 14, group: "14B", hanViet: "PHÂN",
    kun: "わ・かる", on: "ブン、フン、ブ",
    examples: [
      { word: "～分", reading: "ふん / ぶん / ぷん", meaning: "～ Phút" },
      { word: "何分", reading: "なんぷん", meaning: "Mấy phút" },
      { word: "半分", reading: "はんぶん", meaning: "Một nửa" },
      { word: "気分", reading: "きぶん", meaning: "Tâm trạng, cảm xúc" },
      { word: "自分で", reading: "じぶんで", meaning: "Tự mình" },
      { word: "十分", reading: "じゅっぷん", meaning: "10 phút" },
    ],
  },
  {
    kanji: "同", lesson: 14, group: "14B", hanViet: "ĐỒNG",
    kun: "おな・じ", on: "ドウ",
    examples: [
      { word: "同じ", reading: "おなじ", meaning: "Giống nhau" },
      { word: "同意", reading: "どうい", meaning: "Đồng ý" },
    ],
  },
  {
    kanji: "病", lesson: 14, group: "14B", hanViet: "BỆNH",
    kun: "やまい、や・む", on: "ビョウ、ヘイ",
    examples: [
      { word: "病気", reading: "びょうき", meaning: "Bệnh, ốm" },
      { word: "病院", reading: "びょういん", meaning: "Bệnh viện" },
    ],
  },
  {
    kanji: "後", lesson: 14, group: "14C", hanViet: "HẬU",
    kun: "あと、のち、うし・ろ", on: "ゴ、コウ",
    examples: [
      { word: "午後", reading: "ごご", meaning: "Buổi chiều" },
      { word: "後ろ", reading: "うしろ", meaning: "Phía sau" },
    ],
  },
  {
    kanji: "足", lesson: 14, group: "14C", hanViet: "TÚC",
    kun: "あし、た・りる", on: "ソク",
    examples: [
      { word: "足", reading: "あし", meaning: "Cái chân" },
    ],
  },
  {
    kanji: "高", lesson: 14, group: "14C", hanViet: "CAO",
    kun: "たか・い、たか・まる、たか・める", on: "コウ",
    examples: [
      { word: "高い", reading: "たかい", meaning: "Cao; đắt" },
      { word: "高校", reading: "こうこう", meaning: "Trường cấp 3" },
    ],
  },
];
