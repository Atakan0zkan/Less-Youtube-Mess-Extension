// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Badge and schedule texts YouTube served for one live stream, one scheduled stream and one
// scheduled premiere in every supported language (read from real cards on 2026-12-23).
// es419 is YouTube's Latin American Spanish; the extension itself ships a single es locale.
module.exports = Object.freeze({
    ar: { live: 'بث مباشر', upcoming: 'الفيديوهات القادمة', scheduled: 'سيتم بثّه مباشرةً في 23‏/12‏/2026، 15:00', premiere: 'العرض الأول في 26‏/12‏/2026، 9:00' },
    bn: { live: 'লাইভ', upcoming: 'আসন্ন', scheduled: '23/12/26, 15:00 তারিখে লাইভ হবে', premiere: '26/12/26, 9:00 তারিখে প্রিমিয়ার হবে' },
    de: { live: 'LIVE', upcoming: 'Anstehend', scheduled: 'Geplant für: 23.12.26, 15:00', premiere: 'Premiere am 26.12.26, 09:00' },
    en: { live: 'LIVE', upcoming: 'Upcoming', scheduled: 'Scheduled for 12/23/26, 3:00 PM', premiere: 'Premieres 12/26/26, 9:00 AM' },
    es: { live: 'EN DIRECTO', upcoming: 'Próximamente', scheduled: 'Programado para el 23/12/26, 15:00', premiere: 'Fecha de estreno: 26/12/26, 9:00' },
    es419: { live: 'EN VIVO', upcoming: 'Próximamente', scheduled: 'Programado para el 23/12/26, 15:00', premiere: 'Se estrena el 26/12/26, 9:00' },
    fa: { live: 'زنده', upcoming: 'آتی', scheduled: 'زمان‌بندی‌شده برای 2026/12/23, 15:00', premiere: 'در تاریخ 2026/12/26, 9:00 اولین نمایش پخش می‌شود' },
    fr: { live: 'EN DIRECT', upcoming: 'À venir', scheduled: 'Planifié pour le 23/12/2026 15:00', premiere: 'Première le 26/12/2026 09:00' },
    hi: { live: 'लाइव', upcoming: 'जल्द ही लाइव होने वाला है', scheduled: '23/12/26, 15:00 के लिए शेड्यूल किया गया है', premiere: '26/12/26, 9:00 को प्रीमियर होगा' },
    id: { live: 'LIVE', upcoming: 'Mendatang', scheduled: 'Tayang 23/12/26, 15.00', premiere: 'Tayang perdana pada 26/12/26, 09.00' },
    it: { live: 'LIVE', upcoming: 'In programma', scheduled: 'Programmato per il giorno 23/12/26, 15:00', premiere: 'Première: 26/12/26, 09:00' },
    ja: { live: 'ライブ', upcoming: '配信予定', scheduled: '2026/12/23 15:00 に公開予定', premiere: '2026/12/26 9:00にプレミア公開' },
    ko: { live: '라이브', upcoming: '예정', scheduled: '예정일: 26. 12. 23. 15:00', premiere: '최초 공개일: 26. 12. 26. 9:00' },
    ms: { live: 'LANGSUNG', upcoming: 'Akan datang', scheduled: 'Dijadualkan pada 23/12/26, 15:00', premiere: 'Tayangan perdana pada 26/12/26, 9:00' },
    nl: { live: 'LIVE', upcoming: 'Gepland', scheduled: 'Gepland voor 23-12-2026, 15:00', premiere: 'Gaat in première op 26-12-2026, 09:00' },
    pl: { live: 'NA ŻYWO', upcoming: 'Wkrótce', scheduled: 'Zaplanowany na 23.12.2026, 15:00', premiere: 'Data premiery: 26.12.2026, 09:00' },
    pt_BR: { live: 'AO VIVO', upcoming: 'Em breve', scheduled: 'Programado para 23/12/2026, 15:00', premiere: 'Estreia em 26/12/2026, 09:00' },
    pt_PT: { live: 'EM DIRETO', upcoming: 'Brevemente', scheduled: 'Agendado para 23/12/26, 15:00', premiere: 'Estreia a 26/12/26, 09:00.' },
    ru: { live: 'В ЭФИРЕ', upcoming: 'Скоро', scheduled: 'Планируемая дата публикации: 23.12.2026, 15:00', premiere: 'Дата премьеры: 26.12.2026, 09:00' },
    th: { live: 'ไลฟ์สด', upcoming: 'เร็วๆ นี้', scheduled: 'กำหนดเผยแพร่ 23/12/26 15:00 น.', premiere: 'แสดงครั้งแรกเมื่อวันที่ 26/12/26 09:00 น.' },
    tr: { live: 'CANLI', upcoming: 'Yakında', scheduled: '23.12.2026 15:00 tarihi için planlandı', premiere: '26.12.2026 09:00 tarihinde yayında' },
    uk: { live: 'НАЖИВО', upcoming: 'Незабаром', scheduled: 'Заплановано на 23.12.26, 15:00', premiere: 'Прем’єра буде 26.12.26, 09:00' },
    vi: { live: 'TRỰC TIẾP', upcoming: 'Sắp diễn ra', scheduled: 'Đã lên lịch xuất bản vào 15:00 23/12/26', premiere: 'Ngày công chiếu: 09:00 26/12/26' },
    zh_CN: { live: '直播', upcoming: '即将开始', scheduled: '预定发布时间：2026/12/23 15:00', premiere: '首播时间：2026/12/26 09:00' },
    zh_TW: { live: '直播', upcoming: '即將直播', scheduled: '預定發布時間：2026/12/23 下午15:00', premiere: '首播日期：2026/12/26 上午9:00' }
});
