export function telegramEpisodeKeyboard(watchUrl: string) {
  return {
    inline_keyboard: [
      [{ text: "Смотреть", url: watchUrl }],
      [
        { text: "Тишина", callback_data: "mute" },
        { text: "Дайджест", callback_data: "digest" },
      ],
    ],
  };
}
