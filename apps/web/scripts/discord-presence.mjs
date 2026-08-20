import { ActivityType, Client, GatewayIntentBits } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN?.trim();
if (!token) {
  console.error("DISCORD_BOT_TOKEN is required for Discord bot presence.");
  process.exit(1);
}

const ROTATION_MIN_MS = 2 * 60 * 1_000;
const ROTATION_MAX_MS = 5 * 60 * 1_000;

const statuses = [
  "«Наруто» · chetmedia.com",
  "«Блич» · chetmedia.com",
  "«Ван-Пис» · chetmedia.com",
  "«Атака титанов» · chetmedia.com",
  "«Магическая битва» · chetmedia.com",
  "«Клинок, рассекающий демонов» · chetmedia.com",
  "«Провожающая в последний путь Фрирен» · chetmedia.com",
  "«Поднятие уровня в одиночку» · chetmedia.com",
  "«Семья шпиона» · chetmedia.com",
  "«Человек-бензопила» · chetmedia.com",
  "«Евангелион» · chetmedia.com",
  "«Тетрадь смерти» · chetmedia.com",
  "«Стальной алхимик: Братство» · chetmedia.com",
  "«Код Гиас» · chetmedia.com",
  "«Хантер × Хантер» · chetmedia.com",
  "«Ванпанчмен» · chetmedia.com",
  "«Моя геройская академия» · chetmedia.com",
  "«Токийский гуль» · chetmedia.com",
  "«Волейбол!!» · chetmedia.com",
  "«Доктор Стоун» · chetmedia.com",
  "«Врата Штейна» · chetmedia.com",
  "«Ковбой Бибоп» · chetmedia.com",
  "«Самурай Чамплу» · chetmedia.com",
  "«Берсерк» · chetmedia.com",
  "«Монстр» · chetmedia.com",
  "«Паразит: Учение о жизни» · chetmedia.com",
  "«Эльфийская песнь» · chetmedia.com",
  "«Твоя апрельская ложь» · chetmedia.com",
  "«Форма голоса» · chetmedia.com",
  "«Твоё имя» · chetmedia.com",
  "«Унесённые призраками» · chetmedia.com",
  "«Ходячий замок» · chetmedia.com",
  "«Принцесса Мононоке» · chetmedia.com",
  "«Могила светлячков» · chetmedia.com",
  "«Мальчик и птица» · chetmedia.com",
  "«Вайолет Эвергарден» · chetmedia.com",
  "«Кланнад» · chetmedia.com",
  "«Ангельские ритмы!» · chetmedia.com",
  "«Мадока: Девочка-волшебница» · chetmedia.com",
  "«Созданный в Бездне» · chetmedia.com",
  "«Обещанный Неверленд» · chetmedia.com",
  "«Реинкарнация безработного» · chetmedia.com",
  "«Этот замечательный мир!» · chetmedia.com",
  "«Нет игры — нет жизни» · chetmedia.com",
  "«Восхождение героя щита» · chetmedia.com",
  "«О моём перерождении в слизь» · chetmedia.com",
  "«Повелитель» · chetmedia.com",
  "«Реинкарнация аристократа» · chetmedia.com",
  "«Благословение небожителей» · chetmedia.com",
  "«Магистр дьявольского культа» · chetmedia.com",
  "«Великий из бродячих псов» · chetmedia.com",
  "«Сага о Винланде» · chetmedia.com",
  "«Дороро» · chetmedia.com",
  "«Клинок бессмертного» · chetmedia.com",
  "«Бродяга Кэнсин» · chetmedia.com",
  "«Инициал Ди» · chetmedia.com",
  "«Дни Сакамото» · chetmedia.com",
  "«Лазарь» · chetmedia.com",
  "«Ведьмнадзор» · chetmedia.com",
  "«Апокалипсис: Отель» · chetmedia.com",
  "«Гатиакута» · chetmedia.com",
  "«Клинок зла» · chetmedia.com",
  "«Кайдзю № 8» · chetmedia.com",
  "«Дандадан» · chetmedia.com",
  "«Синяя тюрьма» · chetmedia.com",
  "«Синяя шкатулка» · chetmedia.com",
  "«Опасность в моём сердце» · chetmedia.com",
  "«Медалистка» · chetmedia.com",
  "«Рубеж Шангри-Ла» · chetmedia.com",
  "«Неправильный способ лечения» · chetmedia.com",
  "«Нежеланно бессмертный авантюрист» · chetmedia.com",
  "«Подземелье вкусностей» · chetmedia.com",
  "«Звёздное дитя» · chetmedia.com",
  "«Эта фарфоровая кукла влюбилась» · chetmedia.com",
  "«Хоримия» · chetmedia.com",
  "«Госпожа Кагуя: В любви как на войне» · chetmedia.com",
  "«Торадора!» · chetmedia.com",
  "«Нана» · chetmedia.com",
  "«Добро пожаловать в NHK» · chetmedia.com",
  "«Триган» · chetmedia.com",
  "«Фури-Кури» · chetmedia.com",
  "«Призрак в доспехах» · chetmedia.com",
  "«Акира» · chetmedia.com",
  "«Красавица и дракон» · chetmedia.com",
  "«Паприка» · chetmedia.com",
  "«Агент паранойи» · chetmedia.com",
  "«Психопаспорт» · chetmedia.com",
  "«Киберпанк: Бегущие по краю» · chetmedia.com",
  "«Убийца демонов: Поезд «Бесконечный»» · chetmedia.com",
  "«Твоё имя» · ChetMedia",
  "«Наруто: Ураганные хроники» · ChetMedia",
  "«Блич: Тысячелетняя кровавая война» · ChetMedia",
  "«Ван-Пис: Новая арка» · ChetMedia",
  "«Магическая битва 0» · ChetMedia",
  "«Мобильный воин Гандам» · ChetMedia",
  "«Макросс» · ChetMedia",
  "«Рубеж» · ChetMedia",
  "«Класс убийц» · ChetMedia",
  "«Ангелы Зодиака» · ChetMedia",
  "каталог аниме · chetmedia.com",
  "онгоинги · ChetMedia",
  "новые серии · chetmedia.com",
  "классика аниме · ChetMedia",
  "аниме на вечер · chetmedia.com",
  "в избранном · ChetMedia",
  "подборки аниме · chetmedia.com",
  "смотри вместе · ChetMedia",
];

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
let statusIndex = Math.floor(Math.random() * statuses.length);
let rotationTimer;

function nextDelay() {
  return Math.floor(
    Math.random() * (ROTATION_MAX_MS - ROTATION_MIN_MS + 1) + ROTATION_MIN_MS,
  );
}

function rotatePresence() {
  const name = statuses[statusIndex];
  statusIndex = (statusIndex + 1) % statuses.length;

  client.user.setPresence({
    activities: [{ name, type: ActivityType.Watching }],
    status: "online",
  });
  console.log(`Discord presence set to: ${name}`);

  rotationTimer = setTimeout(rotatePresence, nextDelay());
}

client.once("clientReady", () => {
  console.log(`Discord presence active as ${client.user.tag}`);
  rotatePresence();
});

client.on("error", (error) => console.error("Discord client error:", error));
process.on("SIGTERM", () => {
  clearTimeout(rotationTimer);
  client.destroy();
  process.exit(0);
});
process.on("SIGINT", () => {
  clearTimeout(rotationTimer);
  client.destroy();
  process.exit(0);
});
client.login(token);
