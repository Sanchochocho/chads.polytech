// ФЕЙКОВЫЕ ДАННЫЕ. Перед запуском оставь здесь пустые списки: [] и удали папку public/fake.
// Потом эти списки будут приходить с сервера.

// Участники по порядку мест. У топ-10 есть фото и 3D-модель.
// height - рост модели, eyes - высота глаз (в метрах), нужны, чтобы навести камеру на лицо.
export const players = [
  {
    place: 1, nick: "kairat_k", elo: 1214, wins: 31, losses: 12, draws: 3, group: "ПО-21",
    photo: "/fake/faces/kairat_k.webp", model: "/fake/models/kairat_k.glb", height: 2.004, eyes: 1.8867,
  },
  {
    place: 2, nick: "aidana_m", elo: 1187, wins: 28, losses: 14, draws: 5, group: "ПО-22",
    photo: "/fake/faces/aidana_m.webp", model: "/fake/models/aidana_m.glb", height: 1.623, eyes: 1.5126,
  },
  {
    place: 3, nick: "danil_v", elo: 1162, wins: 26, losses: 15, draws: 2, group: "ИС-21",
    photo: "/fake/faces/danil_v.webp", model: "/fake/models/danil_v.glb", height: 1.965, eyes: 1.849,
  },
  {
    place: 4, nick: "madina_s", elo: 1139, wins: 24, losses: 16, draws: 4, group: "ПО-21",
    photo: "/fake/faces/madina_s.webp", model: "/fake/models/madina_s.glb", height: 1.761, eyes: 1.6495,
  },
  {
    place: 5, nick: "timur_z", elo: 1121, wins: 22, losses: 17, draws: 3, group: "ИС-22",
    photo: "/fake/faces/timur_z.webp", model: "/fake/models/timur_z.glb", height: 2.152, eyes: 2.0237,
  },
  {
    place: 6, nick: "alina_r", elo: 1098, wins: 21, losses: 19, draws: 2, group: "ПО-23",
    photo: "/fake/faces/alina_r.webp", model: "/fake/models/alina_r.glb", height: 1.581, eyes: 1.4779,
  },
  {
    place: 7, nick: "ruslan_b", elo: 1076, wins: 19, losses: 18, draws: 6, group: "ИС-21",
    photo: "/fake/faces/ruslan_b.webp", model: "/fake/models/ruslan_b.glb", height: 1.85, eyes: 1.7359,
  },
  {
    place: 8, nick: "zarina_t", elo: 1054, wins: 17, losses: 19, draws: 4, group: "ПО-22",
    photo: "/fake/faces/zarina_t.webp", model: "/fake/models/zarina_t.glb", height: 1.603, eyes: 1.5026,
  },
  {
    place: 9, nick: "artem_l", elo: 1031, wins: 15, losses: 18, draws: 3, group: "ИС-23",
    photo: "/fake/faces/artem_l.webp", model: "/fake/models/artem_l.glb", height: 2.029, eyes: 1.8989,
  },
  {
    place: 10, nick: "dias_n", elo: 1012, wins: 14, losses: 20, draws: 2, group: "ПО-23",
    photo: "/fake/faces/dias_n.webp", model: "/fake/models/dias_n.glb", height: 1.708, eyes: 1.5916,
  },
  { place: 11, nick: "nurlan_a", elo: 998, wins: 13, losses: 19, draws: 3, group: "ИС-21" },
  { place: 12, nick: "kamila_o", elo: 987, wins: 12, losses: 18, draws: 5, group: "ПО-22" },
  { place: 13, nick: "yerlan_s", elo: 979, wins: 12, losses: 20, draws: 2, group: "ИС-22" },
  { place: 14, nick: "sofia_k", elo: 966, wins: 11, losses: 19, draws: 4, group: "ПО-23" },
  { place: 15, nick: "bekzat_m", elo: 958, wins: 10, losses: 18, draws: 3, group: "ИС-23" },
  { place: 16, nick: "aruzhan_d", elo: 949, wins: 10, losses: 20, draws: 1, group: "ПО-21" },
  { place: 17, nick: "maksim_p", elo: 941, wins: 9, losses: 19, draws: 4, group: "ИС-21" },
  { place: 18, nick: "dana_zh", elo: 932, wins: 9, losses: 21, draws: 2, group: "ПО-22" },
  { place: 19, nick: "arman_t", elo: 924, wins: 8, losses: 19, draws: 5, group: "ИС-22" },
  { place: 20, nick: "aigerim_b", elo: 915, wins: 8, losses: 21, draws: 3, group: "ПО-23" },
  { place: 21, nick: "ilya_g", elo: 906, wins: 7, losses: 20, draws: 2, group: "ИС-23" },
  { place: 22, nick: "togzhan_r", elo: 897, wins: 7, losses: 22, draws: 1, group: "ПО-21" },
  { place: 23, nick: "sanzhar_k", elo: 888, wins: 6, losses: 20, draws: 4, group: "ИС-21" },
  { place: 24, nick: "elina_v", elo: 879, wins: 6, losses: 22, draws: 2, group: "ПО-22" },
  { place: 25, nick: "azamat_u", elo: 870, wins: 5, losses: 21, draws: 3, group: "ИС-22" },
  { place: 26, nick: "diana_s", elo: 861, wins: 5, losses: 23, draws: 1, group: "ПО-23" },
  { place: 27, nick: "olzhas_n", elo: 852, wins: 4, losses: 22, draws: 2, group: "ИС-23" },
  { place: 28, nick: "milana_e", elo: 843, wins: 4, losses: 24, draws: 0, group: "ПО-21" },
  { place: 29, nick: "askar_i", elo: 834, wins: 3, losses: 23, draws: 1, group: "ИС-21" },
  { place: 30, nick: "vika_l", elo: 825, wins: 2, losses: 24, draws: 1, group: "ПО-22" },
];

// Бегущая строка на главной
export const lastDuels = [
  { nick1: "nurlan_a", score1: 87, nick2: "kairat_k", score2: 93 },
  { nick1: "milana_e", score1: 80, nick2: "aidana_m", score2: 90 },
  { nick1: "danil_v", score1: 93, nick2: "ilya_g", score2: 79 },
  { nick1: "milana_e", score1: 74, nick2: "madina_s", score2: 87 },
  { nick1: "nurlan_a", score1: 78, nick2: "timur_z", score2: 87 },
  { nick1: "milana_e", score1: 72, nick2: "alina_r", score2: 81 },
  { nick1: "dana_zh", score1: 76, nick2: "ruslan_b", score2: 80 },
  { nick1: "zarina_t", score1: 84, nick2: "sanzhar_k", score2: 73 },
  { nick1: "artem_l", score1: 82, nick2: "aruzhan_d", score2: 73 },
  { nick1: "togzhan_r", score1: 72, nick2: "dias_n", score2: 88 },
];

// Отзывы на главной
export const reviews = [
  { nick: "kairat_k", stars: 5, date: "12.12.2026", text: "Скан за 4 секунды и сразу видно результат. Залип на неделю, пока не вышел на первое место." },
  { nick: "madina_s", stars: 4, date: "10.12.2026", text: "Нравится строгий тёмный дизайн и то, что видно статус на каждом шаге. Хочется больше соперников онлайн." },
  { nick: "timur_z", stars: 5, date: "08.12.2026", text: "3D-модели в топ-10 выглядят круто, есть ради чего поднимать Elo." },
  { nick: "alina_r", stars: 4, date: "05.12.2026", text: "Удобно искать участников по группе и сразу кидать приглос на дуэль." },
];

// Аккаунт для проверки входа
export const users = [
  { nick: "demo_user", email: "demo@kanon.test", password: "demo12345", group: "ПО-21", elo: 1000 },
];

// От кого пришло приглашение на дуэль
export const invitesFrom = ["aidana_m"];
