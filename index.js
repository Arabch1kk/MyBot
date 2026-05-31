const {
  Client, GatewayIntentBits, EmbedBuilder, PermissionFlagsBits,
  Partials, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, PermissionsBitField
} = require('discord.js');
require('dotenv').config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction],
});

const PREFIX = '!';

const warnings = new Map();
const reactionRoles = new Map();
const verifyRoles = new Map();
const logChannels = new Map();
const ticketConfig = new Map();
const openTickets = new Map();
const userTickets = new Map();
const appConfig = new Map();
// { adminMessageId: { userId, guildId } }
const pendingApps = new Map();
// { userId: { stage, appChannelId, appMsgId, guildId } }
const appStage = new Map();

function getWarnings(guildId, userId) { return warnings.get(`${guildId}-${userId}`) || []; }
function addWarning(guildId, userId, reason, modTag) {
  const key = `${guildId}-${userId}`;
  const list = warnings.get(key) || [];
  list.push({ reason, modTag, date: new Date().toLocaleDateString('ru-RU') });
  warnings.set(key, list);
  return list;
}
function clearWarnings(guildId, userId) { warnings.delete(`${guildId}-${userId}`); }
function modEmbed(color, title, fields) {
  return new EmbedBuilder().setColor(color).setTitle(title).addFields(fields).setTimestamp();
}
async function resolveMember(guild, mention) {
  const id = mention.replace(/[<@!>]/g, '');
  return guild.members.fetch(id).catch(() => null);
}
async function sendLog(guild, embed) {
  const channelId = logChannels.get(guild.id);
  if (!channelId) return;
  const ch = guild.channels.cache.get(channelId);
  if (ch) await ch.send({ embeds: [embed] }).catch(() => null);
}
function inDays(n) {
  return `через ${n} ${n === 1 ? 'день' : n < 5 ? 'дня' : 'дней'}`;
}

// Строим массив embed-ов для заявки (каждый блок = отдельный embed с полосой)
function buildAppEmbeds(adminMention, stage = 'none') {
  const isRed = stage === 'cheat_fail' || stage === 'pvp_fail';
  const color = isRed ? 0xED4245 : 0x57F287;

  const embeds = [
    new EmbedBuilder()
      .setColor(color)
      .setDescription(`**Поздравляем!**\n> Вы почти попали в клан, но прежде, вам нужно пройти последний этап. А именно проверку на читы! Насчёт проверки вы можете договариваться с ${adminMention}, главный по проверкам.`),

    new EmbedBuilder()
      .setColor(color)
      .setDescription(`**Важно!**\n> Предупредите проверяющего сразу, имеются ли у вас на ПК читы, и если они были удалены менее 14 дней назад. Также проверка обязательно проводится через программу AnyDesk.\n> (Проверять ваш FunPay на покупки/продажи запрещённых проектом ReallyWorld ресурсов тоже будут)`),

    new EmbedBuilder()
      .setColor(color)
      .setDescription(`**Дополнительно**\n> Администратор ${adminMention} одобрил вам заявку, на прохождение проверки у вас есть неделя. Время выйдет: (${inDays(7)}).`),

    new EmbedBuilder()
      .setColor(color)
      .setDescription(`**Ссылки**\n> Anydesk — https://anydesk.com/ru\n> ReallyWorld — https://reallyworld.me/anydesk`),
  ];

  if (stage === 'cheat_pass' || stage === 'pvp_pass' || stage === 'pvp_fail') {
    embeds.push(new EmbedBuilder()
      .setColor(stage === 'pvp_fail' ? 0xED4245 : 0x57F287)
      .setDescription('**Результаты:**\n> Участник успешно прошёл проверку на читы. Следующий этап — проверка на PVP.'));
  }
  if (stage === 'cheat_fail') {
    embeds.push(new EmbedBuilder()
      .setColor(0xED4245)
      .setDescription('**Результаты:**\n> Участник не прошёл проверку на читы и не попал в клан.'));
  }
  if (stage === 'pvp_pass') {
    embeds.push(new EmbedBuilder()
      .setColor(0x57F287)
      .setDescription('**Результаты:**\n> Участник успешно прошёл все проверки и принят в клан. Добро пожаловать в **ALXHM PRODUCTION**! 🎉'));
  }
  if (stage === 'pvp_fail') {
    embeds.push(new EmbedBuilder()
      .setColor(0xED4245)
      .setDescription('**Результаты:**\n> Участник не прошёл проверку на пвп и не попал в клан.'));
  }

  return embeds;
}

client.once('ready', () => {
  console.log(`🤖 Бот запущен как ${client.user.tag}`);
  client.user.setActivity('за порядком 🛡️', { type: 3 });
});

client.on('guildMemberAdd', async (member) => {
  await sendLog(member.guild, new EmbedBuilder()
    .setColor(0x2ecc71).setTitle('📥 Участник зашёл')
    .setThumbnail(member.user.displayAvatarURL())
    .addFields(
      { name: 'Пользователь', value: `${member.user.tag} (<@${member.user.id}>)`, inline: true },
      { name: 'ID', value: member.user.id, inline: true },
      { name: 'Аккаунт создан', value: member.user.createdAt.toLocaleDateString('ru-RU'), inline: true },
    ).setTimestamp());
});

client.on('guildMemberRemove', async (member) => {
  await sendLog(member.guild, new EmbedBuilder()
    .setColor(0xe74c3c).setTitle('📤 Участник вышел')
    .setThumbnail(member.user.displayAvatarURL())
    .addFields(
      { name: 'Пользователь', value: `${member.user.tag}`, inline: true },
      { name: 'ID', value: member.user.id, inline: true },
    ).setTimestamp());
});

client.on('messageDelete', async (message) => {
  if (!message.guild || message.author?.bot) return;
  await sendLog(message.guild, new EmbedBuilder()
    .setColor(0xe67e22).setTitle('🗑️ Сообщение удалено')
    .addFields(
      { name: 'Автор', value: message.author ? `${message.author.tag}` : 'Неизвестно', inline: true },
      { name: 'Канал', value: `<#${message.channel.id}>`, inline: true },
      { name: 'Сообщение', value: message.content || '*пусто / медиафайл*' },
    ).setTimestamp());
});

client.on('messageUpdate', async (oldMsg, newMsg) => {
  if (!oldMsg.guild || oldMsg.author?.bot) return;
  if (oldMsg.content === newMsg.content) return;
  await sendLog(oldMsg.guild, new EmbedBuilder()
    .setColor(0x3498db).setTitle('✏️ Сообщение изменено')
    .addFields(
      { name: 'Автор', value: `${oldMsg.author?.tag || 'Неизвестно'}`, inline: true },
      { name: 'Канал', value: `<#${oldMsg.channel.id}>`, inline: true },
      { name: 'Было', value: oldMsg.content || '*пусто*' },
      { name: 'Стало', value: newMsg.content || '*пусто*' },
    ).setTimestamp());
});

client.on('messageReactionAdd', async (reaction, user) => {
  if (user.bot) return;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  const roles = reactionRoles.get(reaction.message.id);
  if (!roles) return;
  const roleId = roles[reaction.emoji.name] || roles[reaction.emoji.toString()];
  if (!roleId) return;
  const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
  if (!member) return;
  const role = reaction.message.guild.roles.cache.get(roleId);
  if (role) await member.roles.add(role).catch(() => null);
});

client.on('messageReactionRemove', async (reaction, user) => {
  if (user.bot) return;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  const roles = reactionRoles.get(reaction.message.id);
  if (!roles) return;
  const roleId = roles[reaction.emoji.name] || roles[reaction.emoji.toString()];
  if (!roleId) return;
  const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
  if (!member) return;
  const role = reaction.message.guild.roles.cache.get(roleId);
  if (role) await member.roles.remove(role).catch(() => null);
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;
  const { guild, member } = interaction;

  // ── Верификация ────────────────────────────────────────────────────────────
  if (interaction.customId === 'verify_member') {
    const roleId = verifyRoles.get(guild.id);
    if (!roleId) return interaction.reply({ content: '❌ Роль верификации не настроена.', ephemeral: true });
    const role = guild.roles.cache.get(roleId);
    if (!role) return interaction.reply({ content: '❌ Роль не найдена.', ephemeral: true });
    if (member.roles.cache.has(roleId))
      return interaction.reply({ content: '✅ У тебя уже есть доступ!', ephemeral: true });
    await member.roles.add(role);
    return interaction.reply({ content: '✅ Добро пожаловать! Доступ к серверу открыт.', ephemeral: true });
  }

  // ── Открыть тикет ──────────────────────────────────────────────────────────
  if (interaction.customId === 'open_ticket') {
    const config = ticketConfig.get(guild.id);
    if (!config) return interaction.reply({ content: '❌ Тикеты не настроены.', ephemeral: true });
    const existingChannel = userTickets.get(`${guild.id}-${member.user.id}`);
    if (existingChannel && guild.channels.cache.get(existingChannel))
      return interaction.reply({ content: `❌ У тебя уже открыт тикет: <#${existingChannel}>`, ephemeral: true });
    const supportRole = guild.roles.cache.get(config.supportRoleId);
    const ticketChannel = await guild.channels.create({
      name: `тикет-${member.user.username}`.toLowerCase().replace(/[^a-zа-я0-9-]/gi, ''),
      type: ChannelType.GuildText,
      parent: config.categoryId || null,
      permissionOverwrites: [
        { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: member.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
        ...(supportRole ? [{ id: supportRole.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }] : []),
        { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels] },
      ],
    });
    openTickets.set(ticketChannel.id, member.user.id);
    userTickets.set(`${guild.id}-${member.user.id}`, ticketChannel.id);
    const closeBtn = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('close_ticket').setLabel('🔒 Закрыть тикет').setStyle(ButtonStyle.Danger)
    );
    await ticketChannel.send({
      content: `<@${member.user.id}>${supportRole ? ` | <@&${supportRole.id}>` : ''}`,
      embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle('🎫 Тикет открыт')
        .setDescription(`Привет, <@${member.user.id}>! Опиши свою проблему и мы поможем.`).setTimestamp()],
      components: [closeBtn],
    });
    return interaction.reply({ content: `✅ Тикет создан: ${ticketChannel}`, ephemeral: true });
  }

  // ── Закрыть тикет ──────────────────────────────────────────────────────────
  if (interaction.customId === 'close_ticket') {
    const userId = openTickets.get(interaction.channel.id);
    const config = ticketConfig.get(guild.id);
    const supportRole = config ? guild.roles.cache.get(config.supportRoleId) : null;
    const isMod = member.permissions.has(PermissionFlagsBits.ManageChannels) ||
      (supportRole && member.roles.cache.has(supportRole.id));
    if (userId !== member.user.id && !isMod)
      return interaction.reply({ content: '❌ Ты не можешь закрыть этот тикет.', ephemeral: true });
    await interaction.reply({ content: '🔒 Закрываю тикет...' });
    openTickets.delete(interaction.channel.id);
    if (userId) userTickets.delete(`${guild.id}-${userId}`);
    setTimeout(() => interaction.channel.delete().catch(() => null), 3000);
  }

  // ── Одобрить заявку ────────────────────────────────────────────────────────
  if (interaction.customId.startsWith('app_approve_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('app_approve_', '');
    const appData = pendingApps.get(interaction.message.id);
    if (!appData) return interaction.reply({ content: '❌ Заявка не найдена.', ephemeral: true });
    pendingApps.delete(interaction.message.id);

    await interaction.message.edit({
      embeds: [EmbedBuilder.from(interaction.message.embeds[0]).setColor(0x2ecc71).setTitle('✅ Заявка одобрена')],
      components: [],
    }).catch(() => null);

    const cfg = appConfig.get(guild.id);
    const appChannel = cfg ? guild.channels.cache.get(cfg.appChannelId) : interaction.channel;

    // Выдаём обе роли ожидания
    const targetMember = await guild.members.fetch(targetUserId).catch(() => null);
    if (targetMember) {
      const roleCheat = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки читы');
      const rolePvp = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки pvp');
      if (roleCheat) await targetMember.roles.add(roleCheat).catch(() => null);
      if (rolePvp) await targetMember.roles.add(rolePvp).catch(() => null);
    }

    // Отправляем одно сообщение в #клановые
    const adminMention = `<@${member.user.id}>`;
    const appMsg = await appChannel.send({
      content: `<@${targetUserId}>`,
      embeds: buildAppEmbeds(adminMention),
    });

    appStage.set(targetUserId, {
      stage: 'cheat',
      appChannelId: appChannel.id,
      appMsgId: appMsg.id,
      adminMention,
      guildId: guild.id,
    });

    const cheatRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`stage_cheat_${targetUserId}`).setLabel('✅ Читы пройдены').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`stage_cheatfail_${targetUserId}`).setLabel('❌ Провалил проверку').setStyle(ButtonStyle.Danger),
    );

    return interaction.reply({
      content: `✅ Заявка <@${targetUserId}> одобрена! Управление этапом проверки на читы:`,
      components: [cheatRow],
    });
  }

  // ── Отказать ───────────────────────────────────────────────────────────────
  if (interaction.customId.startsWith('app_deny_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('app_deny_', '');
    pendingApps.delete(interaction.message.id);

    await interaction.message.edit({
      embeds: [EmbedBuilder.from(interaction.message.embeds[0]).setColor(0xe74c3c).setTitle('❌ Заявка отклонена')],
      components: [],
    }).catch(() => null);

    const cfg = appConfig.get(guild.id);
    const appChannel = cfg ? guild.channels.cache.get(cfg.appChannelId) : interaction.channel;
    await appChannel.send({
      content: `<@${targetUserId}>`,
      embeds: [new EmbedBuilder().setColor(0xe74c3c)
        .addFields({ name: '❌ Заявка отклонена', value: 'К сожалению, твоя заявка в клан была отклонена. Ты можешь подать заявку повторно позже.' })
        .setTimestamp()],
    });

    return interaction.reply({ content: `❌ Заявка от <@${targetUserId}> отклонена.`, ephemeral: true });
  }

  // ── Читы пройдены → редактируем сообщение, добавляем поле ─────────────────
  if (interaction.customId.startsWith('stage_cheat_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('stage_cheat_', '');
    const data = appStage.get(targetUserId);
    if (!data) return interaction.reply({ content: '❌ Данные не найдены.', ephemeral: true });

    await interaction.message.edit({ components: [] }).catch(() => null);

    // Редактируем оригинальное сообщение — добавляем поле результата читов
    const appChannel = guild.channels.cache.get(data.appChannelId);
    const appMsg = await appChannel?.messages.fetch(data.appMsgId).catch(() => null);
    if (appMsg) {
      await appMsg.edit({ embeds: buildAppEmbeds(data.adminMention, 'cheat_pass') }).catch(() => null);
    }

    // Снимаем роль ожидания читов
    const tmCheat = await guild.members.fetch(targetUserId).catch(() => null);
    if (tmCheat) {
      const roleCheat = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки читы');
      if (roleCheat) await tmCheat.roles.remove(roleCheat).catch(() => null);
    }

    appStage.set(targetUserId, { ...data, stage: 'pvp' });

    const pvpRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`stage_pvp_${targetUserId}`).setLabel('✅ ПвП пройдено').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`stage_pvpfail_${targetUserId}`).setLabel('❌ Не прошёл ПвП').setStyle(ButtonStyle.Danger),
    );

    return interaction.reply({
      content: `Читы пройдены! Теперь ПвП проверка для <@${targetUserId}>:`,
      components: [pvpRow],
    });
  }

  // ── Провалил читы ──────────────────────────────────────────────────────────
  if (interaction.customId.startsWith('stage_cheatfail_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('stage_cheatfail_', '');
    const data = appStage.get(targetUserId);
    appStage.delete(targetUserId);

    await interaction.message.edit({ components: [] }).catch(() => null);

    // Редактируем сообщение — добавляем провал
    const appChannel = guild.channels.cache.get(data?.appChannelId);
    const appMsg = await appChannel?.messages.fetch(data?.appMsgId).catch(() => null);
    if (appMsg) {
      await appMsg.edit({ embeds: buildAppEmbeds(data.adminMention, 'cheat_fail') }).catch(() => null);
    }

    // Снимаем обе роли ожидания
    const tmCheatFail = await guild.members.fetch(targetUserId).catch(() => null);
    if (tmCheatFail) {
      const roleCheat = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки читы');
      const rolePvp = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки pvp');
      if (roleCheat) await tmCheatFail.roles.remove(roleCheat).catch(() => null);
      if (rolePvp) await tmCheatFail.roles.remove(rolePvp).catch(() => null);
    }

    return interaction.reply({ content: `❌ <@${targetUserId}> провалил проверку на читы. Если нужно указать причину, напиши \`!причина ${targetUserId} <причина>\``, ephemeral: true });
  }

  // ── ПвП пройдено ───────────────────────────────────────────────────────────
  if (interaction.customId.startsWith('stage_pvp_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('stage_pvp_', '');
    const data = appStage.get(targetUserId);
    appStage.delete(targetUserId);

    await interaction.message.edit({ components: [] }).catch(() => null);

    // Редактируем сообщение — добавляем оба результата
    const appChannel = guild.channels.cache.get(data?.appChannelId);
    const appMsg = await appChannel?.messages.fetch(data?.appMsgId).catch(() => null);
    if (appMsg) {
      const updatedEmbed = buildAppEmbeds(data.adminMention, 'pvp_pass');
      await appMsg.edit({ embeds: updatedEmbed }).catch(() => null);
    }

    // Снимаем роль ожидания ПвП
    const tmPvp = await guild.members.fetch(targetUserId).catch(() => null);
    if (tmPvp) {
      const rolePvp = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки pvp');
      if (rolePvp) await tmPvp.roles.remove(rolePvp).catch(() => null);
    }

    await sendLog(guild, new EmbedBuilder().setColor(0x2ecc71).setTitle('🎉 Принят в клан')
      .addFields({ name: 'Участник', value: `<@${targetUserId}>`, inline: true }, { name: 'Проверил', value: `${member.user.tag}`, inline: true })
      .setTimestamp());

    return interaction.reply({ content: `🎉 <@${targetUserId}> принят в клан!`, ephemeral: true });
  }

  // ── Не прошёл ПвП ─────────────────────────────────────────────────────────
  if (interaction.customId.startsWith('stage_pvpfail_')) {
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild))
      return interaction.reply({ content: '❌ Нет прав.', ephemeral: true });

    const targetUserId = interaction.customId.replace('stage_pvpfail_', '');
    const data = appStage.get(targetUserId);
    appStage.delete(targetUserId);

    await interaction.message.edit({ components: [] }).catch(() => null);

    const appChannel = guild.channels.cache.get(data?.appChannelId);
    const appMsg = await appChannel?.messages.fetch(data?.appMsgId).catch(() => null);
    if (appMsg) {
      const updatedEmbed = buildAppEmbeds(data.adminMention, 'pvp_fail');
      await appMsg.edit({ embeds: updatedEmbed }).catch(() => null);
    }

    // Снимаем роль ожидания ПвП
    const tmPvpFail = await guild.members.fetch(targetUserId).catch(() => null);
    if (tmPvpFail) {
      const rolePvp = guild.roles.cache.find(r => r.name.toLowerCase() === 'ожидание проверки pvp');
      if (rolePvp) await tmPvpFail.roles.remove(rolePvp).catch(() => null);
    }

    return interaction.reply({ content: `❌ <@${targetUserId}> не прошёл ПвП. Если нужно указать причину, напиши \`!причина ${targetUserId} <причина>\``, ephemeral: true });
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const config = appConfig.get(message.guild.id);
  if (config && message.channel.id === config.appChannelId && !message.content.startsWith(PREFIX)) {
    const adminChannel = message.guild.channels.cache.get(config.adminChannelId);
    if (!adminChannel) return;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`app_approve_${message.author.id}`).setLabel('✅ Одобрить').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`app_deny_${message.author.id}`).setLabel('❌ Отказать').setStyle(ButtonStyle.Danger),
    );

    const embed = new EmbedBuilder()
      .setColor(0xf1c40f)
      .setTitle('📋 Новая заявка в клан')
      .setThumbnail(message.author.displayAvatarURL())
      .addFields(
        { name: 'Кандидат', value: `${message.author.tag} (<@${message.author.id}>)`, inline: true },
        { name: 'ID', value: message.author.id, inline: true },
        { name: 'Анкета', value: message.content.slice(0, 1020) || '*пусто*' },
      )
      .setTimestamp();

    const adminMsg = await adminChannel.send({ embeds: [embed], components: [row] });
    pendingApps.set(adminMsg.id, { userId: message.author.id, guildId: message.guild.id });
    await message.react('✅').catch(() => null);
    return;
  }

  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content.slice(PREFIX.length).trim().split(/ +/);
  const command = args.shift().toLowerCase();
  const { guild, member, channel } = message;
  function noPerms() { return message.reply('❌ У тебя нет прав для этой команды.'); }

  try {

    // !роливсервере — показать все роли (для отладки)
    if (command === 'роливсервере') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const roles = guild.roles.cache
        .sort((a, b) => b.position - a.position)
        .map(r => `\`${r.name}\``)
        .join(', ');
      return message.reply(`📋 Роли сервера:\n${roles.slice(0, 1900)}`);
    }

    // !причина <userId> <причина> — добавить причину провала в сообщение
    if (command === 'причина') {
      if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) return noPerms();
      const targetUserId = args[0];
      const reason = args.slice(1).join(' ');
      if (!targetUserId || !reason) return message.reply('❌ Использование: `!причина <userId> <причина>`');
      const cfg = appConfig.get(guild.id);
      const appChannel = cfg ? guild.channels.cache.get(cfg.appChannelId) : channel;
      await appChannel.send({
        content: `<@${targetUserId}>`,
        embeds: [new EmbedBuilder().setColor(0xe74c3c)
          .addFields({ name: 'ℹ️ Результаты:', value: `Участник не прошёл проверку и не попал в клан.\nПричина: **${reason}**` })
          .setTimestamp()],
      });
      return message.reply('✅ Отправлено.');
    }

    if (command === 'заявки') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const appCh = message.mentions.channels.first();
      const adminCh = message.mentions.channels.at(1);
      if (!appCh || !adminCh) return message.reply('❌ Укажи два канала: `!заявки #канал-заявок #канал-админки`');
      appConfig.set(guild.id, { appChannelId: appCh.id, adminChannelId: adminCh.id });
      return message.reply(`✅ Готово! Заявки из <#${appCh.id}> будут приходить в <#${adminCh.id}>`);
    }

    if (command === 'тикеты') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const roleInput = args[0];
      if (!roleInput) return message.reply('❌ Укажи роль: `!тикеты @Поддержка`');
      const roleId = roleInput.replace(/[<@&>]/g, '');
      const role = guild.roles.cache.get(roleId);
      if (!role) return message.reply('❌ Роль не найдена.');
      ticketConfig.set(guild.id, { supportRoleId: roleId, categoryId: channel.parentId || null });
      const button = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('open_ticket').setLabel('🎫 Открыть тикет').setStyle(ButtonStyle.Primary)
      );
      await message.delete().catch(() => null);
      await channel.send({
        embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle('🎫 Поддержка').setDescription('Нужна помощь? Нажми на кнопку ниже!').setTimestamp()],
        components: [button],
      });
    }

    if (command === 'логканал') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const ch = message.mentions.channels.first();
      if (!ch) return message.reply('❌ Укажи канал: `!логканал #канал`');
      logChannels.set(guild.id, ch.id);
      return message.reply(`✅ Лог-канал установлен: <#${ch.id}>`);
    }

    if (command === 'верификация') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const roleInput = args[0];
      if (!roleInput) return message.reply('❌ Укажи роль: `!верификация @Мембер`');
      const roleId = roleInput.replace(/[<@&>]/g, '');
      const role = guild.roles.cache.get(roleId);
      if (!role) return message.reply('❌ Роль не найдена.');
      verifyRoles.set(guild.id, roleId);
      const button = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('verify_member').setLabel('✅ Подтвердите меня!').setStyle(ButtonStyle.Success)
      );
      await message.delete().catch(() => null);
      await channel.send({
        embeds: [new EmbedBuilder().setColor(0xf1c40f).setTitle('🌕 Подтвердите меня!').setDescription('Нажмите на кнопку ниже чтобы получить доступ к серверу.').setTimestamp()],
        components: [button],
      });
    }

    if (command === 'бан') {
      if (!member.permissions.has(PermissionFlagsBits.BanMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      const reason = args.slice(1).join(' ') || 'Причина не указана';
      if (!target) return message.reply('❌ Укажи пользователя: `!бан @пользователь [причина]`');
      if (!target.bannable) return message.reply('❌ Я не могу забанить этого пользователя.');
      await target.ban({ reason });
      const embed = modEmbed(0xe74c3c, '🔨 Бан', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
        { name: 'Причина', value: reason },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'разбан') {
      if (!member.permissions.has(PermissionFlagsBits.BanMembers)) return noPerms();
      const userId = args[0]?.replace(/[<@!>]/g, '');
      if (!userId) return message.reply('❌ Укажи ID: `!разбан 123456789`');
      await guild.members.unban(userId);
      const embed = modEmbed(0x2ecc71, '✅ Разбан', [
        { name: 'ID пользователя', value: userId, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'кик') {
      if (!member.permissions.has(PermissionFlagsBits.KickMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      const reason = args.slice(1).join(' ') || 'Причина не указана';
      if (!target) return message.reply('❌ Укажи пользователя: `!кик @пользователь [причина]`');
      if (!target.kickable) return message.reply('❌ Я не могу кикнуть этого пользователя.');
      await target.kick(reason);
      const embed = modEmbed(0xe67e22, '👟 Кик', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
        { name: 'Причина', value: reason },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'мут') {
      if (!member.permissions.has(PermissionFlagsBits.ModerateMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      const minutes = parseInt(args[1]);
      const reason = args.slice(2).join(' ') || 'Причина не указана';
      if (!target) return message.reply('❌ Укажи пользователя: `!мут @пользователь <минуты> [причина]`');
      if (!minutes || minutes < 1 || minutes > 40320) return message.reply('❌ Укажи время в минутах (1–40320).');
      await target.timeout(minutes * 60 * 1000, reason);
      const embed = modEmbed(0xf39c12, '🔇 Мут', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Длительность', value: `${minutes} мин.`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
        { name: 'Причина', value: reason },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'анмут') {
      if (!member.permissions.has(PermissionFlagsBits.ModerateMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      if (!target) return message.reply('❌ Укажи пользователя: `!анмут @пользователь`');
      await target.timeout(null);
      const embed = modEmbed(0x2ecc71, '🔊 Размут', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'варн') {
      if (!member.permissions.has(PermissionFlagsBits.ModerateMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      const reason = args.slice(1).join(' ');
      if (!target) return message.reply('❌ Укажи пользователя: `!варн @пользователь <причина>`');
      if (!reason) return message.reply('❌ Укажи причину варна.');
      const list = addWarning(guild.id, target.user.id, reason, member.user.tag);
      const embed = modEmbed(0x9b59b6, '⚠️ Предупреждение', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Всего варнов', value: `${list.length}`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
        { name: 'Причина', value: reason },
      ]);
      await channel.send({ embeds: [embed] });
      await sendLog(guild, embed);
    }

    if (command === 'варны') {
      if (!member.permissions.has(PermissionFlagsBits.ModerateMembers)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      if (!target) return message.reply('❌ Укажи пользователя: `!варны @пользователь`');
      const list = getWarnings(guild.id, target.user.id);
      if (!list.length) return message.reply(`✅ У **${target.user.tag}** нет предупреждений.`);
      const formatted = list.map((w, i) => `**${i + 1}.** ${w.reason} — *${w.modTag}* (${w.date})`).join('\n');
      return channel.send({ embeds: [modEmbed(0x3498db, `📋 Варны: ${target.user.tag}`, [{ name: `Всего: ${list.length}`, value: formatted }])] });
    }

    if (command === 'очиститьварн') {
      if (!member.permissions.has(PermissionFlagsBits.Administrator)) return noPerms();
      const target = await resolveMember(guild, args[0] || '');
      if (!target) return message.reply('❌ Укажи пользователя: `!очиститьварн @пользователь`');
      clearWarnings(guild.id, target.user.id);
      return channel.send({ embeds: [modEmbed(0x2ecc71, '🧹 Варны сброшены', [
        { name: 'Пользователь', value: `${target.user.tag}`, inline: true },
        { name: 'Модератор', value: `${member.user.tag}`, inline: true },
      ])] });
    }

    if (command === 'очистить') {
      if (!member.permissions.has(PermissionFlagsBits.ManageMessages)) return noPerms();
      const amount = parseInt(args[0]);
      if (!amount || amount < 1 || amount > 100) return message.reply('❌ Укажи количество от 1 до 100: `!очистить 10`');
      await message.delete();
      const deleted = await channel.bulkDelete(amount, true);
      const msg = await channel.send(`🗑️ Удалено **${deleted.size}** сообщений.`);
      setTimeout(() => msg.delete().catch(() => {}), 4000);
    }

  } catch (err) {
    console.error(`[!${command}] Ошибка:`, err);
    message.reply(`❌ Ошибка: \`${err.message}\``);
  }
});

client.login(process.env.DISCORD_TOKEN);
