export const DEFAULT_CONFIG = {
  appName: "Ninja Universe",
  logoUrl: "",
  tagline: "Curated Premium Apps & Study Tools",
  ownerTag: "Raj",
  telegramUrl: "https://t.me/ninjauniverse_official",
  whatsappUrl: "https://whatsapp.com/channel/0029VaNinjaUniverse",
  popupEnabled: false,
  popupVersion: 1,
  popupTitle: "Join Our Community",
  popupSubtitle: "Get updates, new apps and exclusive material first.",
  telegramCardTitle: "Telegram Channel",
  telegramCardDescription: "Instant app drops, study PDFs & daily updates",
  whatsappCardTitle: "WhatsApp Channel",
  whatsappCardDescription: "Fast alerts, new releases & direct announcements",
  announcement: "",
  maintenanceMode: false,
  maintenanceMessage: "We are upgrading Ninja Universe servers. Please check back shortly.",
  minVersionCode: 1,
  latestVersionCode: 1,
  updateUrl: "https://ninja.codexraj.site",
  donateEnabled: true,
  donateBadgeEnabled: false,
  totalAppsSectionEnabled: true,
  upiId: "ninjauniverse@upi",
  qrImageUrl: "",
  donateMessage: "Your support keeps Ninja Universe ad-free, fast, and continuously updated for students and creators.",
  donateQr1Label: "Support Pack ₹299",
  donateQr1Amount: 299,
  donateQr1ImageUrl: "",
  donateQr2Label: "Booster Pack ₹400",
  donateQr2Amount: 400,
  donateQr2ImageUrl: "",
  linkBlockMode: "openOurChannelExternally",
  stripWebViewMarker: false,
  privacyPolicyUrl: "https://ninja.codexraj.site/privacy",
  privacyPolicyText: "Ninja Universe respects your privacy. We use Google Sign-In only for profile sync, favorites, VIP key binding, and reminders. No personal messages are stored or sold.",
  aboutText: "Ninja Universe is a curated study & utility app hub crafted by Raj.",
  contactEmail: "support@ninjauniverse.app",
  contactPhone: "",
  premiumTelegramUrl: "https://t.me/ninjauniverse_official",
  premiumPrice1Label: "6 Months Starter Pass",
  premiumPrice1Usd: "$3.5",
  premiumPrice1Inr: "₹299",
  premiumPrice2Label: "1 Year Full VIP Pass",
  premiumPrice2Usd: "$5",
  premiumPrice2Inr: "₹400",
  premiumQr1Amount: 299,
  premiumQr1ImageUrl: "",
  premiumQr2Amount: 400,
  premiumQr2ImageUrl: "",
  expectedPayeeName: "आयुष सिंह राणा",
  forceUpdateEnabled: false,
  forceUpdateTitle: "UPDATE REQUIRED",
  forceUpdateMessage: "इस ऐप का नया अपडेट उपलब्ध है। बेहतर स्पीड और नए फीचर्स के लिए कृपया अभी अपडेट करें।",
  whatsappMandatoryEnabled: false,
  telegramOnGetEnabled: false,
  catalogVersion: 1,
  notifVersion: 1,
  quotaSaverEnabled: true,
  splitFirebaseMode: "failover",
  updatedAt: Date.now()
};

export const DEFAULT_BANNERS = [
  {
    id: "banner_study_drop",
    title: "Curated Study Portals 2026",
    imageUrl: "",
    linkUrl: "https://ninja.codexraj.site",
    sortOrder: 0,
    active: true
  }
];

export const DEFAULT_SECTIONS = [
  { id: "sec_top", title: "Top Apps", slug: "Top Apps", sortOrder: 0 },
  { id: "sec_free", title: "Top Free Apps", slug: "Top Free Apps", sortOrder: 1 },
  { id: "sec_new", title: "New Releases", slug: "New Releases", sortOrder: 2 }
];

export const DEFAULT_APPS = [
  {
    id: "app_study_hub",
    name: "Study Hub Pro",
    publisher: "Raj",
    verified: true,
    category: "Study Apps",
    section: "Top Apps",
    logoUrl: "",
    webViewUrl: "https://ncert.nic.in/textbook.php",
    rating: 4.9,
    downloadsCount: 1240,
    openCount: 3890,
    upcoming: false,
    releaseDate: "",
    sortOrder: 0,
    active: true
  },
  {
    id: "app_pdf_tools",
    name: "Quick PDF Studio",
    publisher: "Raj",
    verified: true,
    category: "Tools",
    section: "Top Free Apps",
    logoUrl: "",
    webViewUrl: "https://www.ilovepdf.com",
    rating: 4.8,
    downloadsCount: 890,
    openCount: 2140,
    upcoming: false,
    releaseDate: "",
    sortOrder: 1,
    active: true
  },
  {
    id: "app_ai_notes_upcoming",
    name: "Ninja Notes Vault",
    publisher: "Raj",
    verified: true,
    category: "Study Apps",
    section: "Upcoming",
    logoUrl: "",
    webViewUrl: "",
    rating: 4.9,
    downloadsCount: 0,
    openCount: 0,
    upcoming: true,
    releaseDate: "Coming This Month",
    sortOrder: 2,
    active: true
  }
];

export const DEFAULT_NOTIFICATIONS = [
  {
    id: "notif_welcome_v2",
    title: "Ninja Universe API Live!",
    body: "Ab app direct high-speed server API par chal raha hai — zero lag aur instant catalog sync ke saath!",
    type: "simple",
    badgeText: "NEW SERVER",
    accentColor: "#7C3AED",
    targetAppId: "",
    targetUrl: "",
    destKind: "screen",
    destValue: "apps",
    imageUrl: "",
    iconUrl: "",
    active: true,
    createdAtMillis: Date.now() - 3600_000
  }
];

export const DEFAULT_PREMIUM_APPS = [
  {
    id: "vip_app_suite",
    name: "PRO STUDY SUITE",
    itemType: "app",
    category: "VIP Tools",
    publisher: "Raj",
    badgeText: "FREE WITH PRO",
    rating: 4.9,
    webViewUrl: "https://ncert.nic.in",
    logoUrl: "",
    description: "Ad-free distraction-free batch & PDF workspace included with Ninja VIP.",
    sortOrder: 0,
    active: true
  }
];

export const DEFAULT_PREMIUM_POSTS = [
  {
    id: "vip_course_starter",
    title: "Complete Exam Master Batch",
    itemType: "course",
    tag: "COURSE",
    buttonLabel: "Open Course",
    buttonUrl: "https://ncert.nic.in",
    imageUrl: "",
    body: "Curated notes, chapter-wise PDFs & live practice portals unlocked 100% with VIP Key.",
    sortOrder: 0,
    requiresPremium: true,
    active: true
  }
];
