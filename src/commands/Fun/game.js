import { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { getGuildConfig } from '../../services/config/guildConfig.js';
import { logger } from '../../utils/logger.js';

const GAMES = ['xo', 'rps', 'guess', 'quiz'];

const QUESTIONS = [
  { q: 'إيه عاصمة مصر؟', a: ['القاهرة', 'الإسكندرية', 'الجيزة', 'أسوان'], c: 0 },
  { q: 'كام كوكب في المجموعة الشمسية؟', a: ['7', '8', '9', '10'], c: 1 },
  { q: 'أطول نهر في مصر؟', a: ['النيل', 'الفرات', 'دجلة', 'الأمازون'], c: 0 },
  { q: 'إيه أكبر محيط في العالم؟', a: ['الأطلسي', 'الهندي', 'الهادي', 'المتجمد'], c: 2 },
  { q: 'كام يوم في السنة العادية؟', a: ['364', '365', '366', '360'], c: 1 },
  { q: 'مين اللي بنى هرم خوفو؟', a: ['المصريين القدماء', 'الرومان', 'الإغريق', 'الفرس'], c: 0 },
  { q: 'إيه لون الشمس الحقيقي من الفضاء؟', a: ['أصفر', 'أحمر', 'أبيض', 'أخضر'], c: 2 },
  { q: 'ناتج 7 × 8؟', a: ['54', '56', '58', '64'], c: 1 },
  { q: 'أكبر كوكب في المجموعة الشمسية؟', a: ['زحل', 'المشتري', 'نبتون', 'الأرض'], c: 1 },
  { q: 'كام لاعب في فريق كورة القدم داخل الملعب؟', a: ['10', '11', '12', '9'], c: 1 },
  { q: 'إيه الغاز اللي بنتنفسه عشان نعيش؟', a: ['ثاني أكسيد الكربون', 'النيتروجين', 'الأكسجين', 'الهيدروجين'], c: 2 },
  { q: 'إيه أسرع حيوان بري؟', a: ['الأسد', 'الفهد', 'الحصان', 'النمر'], c: 1 },
  { q: 'كام ضلع في المثلث؟', a: ['2', '3', '4', '5'], c: 1 },
  { q: 'إيه اسم أكبر صحراء حارة في العالم؟', a: ['الصحراء الكبرى', 'جوبي', 'كالاهاري', 'النقب'], c: 0 },
  { q: 'مين كتب مسرحية روميو وجولييت؟', a: ['شكسبير', 'ديكنز', 'نجيب محفوظ', 'هوميروس'], c: 0 },
  { q: 'إيه أصغر عدد أولي؟', a: ['1', '2', '3', '0'], c: 1 },
  { q: 'إيه العملة الرسمية في مصر؟', a: ['الدينار', 'الجنيه', 'الريال', 'الدرهم'], c: 1 },
  { q: 'كام شهر في السنة؟', a: ['10', '11', '12', '13'], c: 2 },
  { q: 'إيه اسم أقرب نجم للأرض؟', a: ['الشمس', 'القمر', 'سيريوس', 'المريخ'], c: 0 },
  { q: 'إيه الكوكب الأحمر؟', a: ['الزهرة', 'المريخ', 'عطارد', 'أورانوس'], c: 1 },
];

const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const winner = (b) => { for (const [x,y,z] of WINS) if (b[x] && b[x] === b[y] && b[x] === b[z]) return b[x]; return null; };

function botMove(b) {
  const free = b.map((v, i) => (v ? null : i)).filter((v) => v !== null);
  const tryFind = (mark) => free.find((i) => { const c = [...b]; c[i] = mark; return winner(c) === mark; });
  const w = tryFind('O'); if (w !== undefined) return w;
  const bl = tryFind('X'); if (bl !== undefined) return bl;
  if (free.includes(4)) return 4;
  return free[Math.floor(Math.random() * free.length)];
}

const embed = (title, description) => createEmbed({ title: `🎮 ${title}`, description });
const disabledMsg = { ar: 'اللعبة دي مقفولة من لوحة التحكم.', en: 'This game is turned off in the dashboard.' };

export default {
  data: new SlashCommandBuilder()
    .setName('game')
    .setDescription('Play a quick game: XO, rock-paper-scissors, guess the number, quiz')
    .setDMPermission(false)
    .addSubcommand((s) => s.setName('xo').setDescription('Play XO (tic-tac-toe) with a friend or the bot')
      .addUserOption((o) => o.setName('opponent').setDescription('Who to play with (empty = play against the bot)')))
    .addSubcommand((s) => s.setName('rps').setDescription('Rock, paper, scissors against the bot'))
    .addSubcommand((s) => s.setName('guess').setDescription('Guess the secret number from 1 to 100'))
    .addSubcommand((s) => s.setName('quiz').setDescription('Answer a quick question')),
  category: 'Fun',

  async execute(interaction, config, client) {
    const sub = interaction.options.getSubcommand();
    try {
      const cfg = await getGuildConfig(client, interaction.guildId);
      if (cfg?.games?.[sub] === false) {
        return interaction.reply({ content: `${disabledMsg.ar}\n${disabledMsg.en}`, flags: MessageFlags.Ephemeral });
      }
    } catch (e) { logger.debug('games config read failed', e); }
    if (sub === 'xo') return playXo(interaction, client);
    if (sub === 'rps') return playRps(interaction);
    if (sub === 'guess') return playGuess(interaction);
    return playQuiz(interaction);
  },
};

// ---------- XO ----------
function xoRows(board, over) {
  const rows = [];
  for (let r = 0; r < 3; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c; const v = board[i];
      row.addComponents(new ButtonBuilder().setCustomId(`rzg_xo_${i}`)
        .setLabel(v || '\u200b').setStyle(v === 'X' ? ButtonStyle.Primary : v === 'O' ? ButtonStyle.Danger : ButtonStyle.Secondary)
        .setDisabled(!!v || over));
    }
    rows.push(row);
  }
  return rows;
}

async function playXo(interaction, client) {
  const opp = interaction.options.getUser('opponent');
  if (opp && (opp.id === interaction.user.id || opp.bot && opp.id !== client.user.id)) {
    return interaction.reply({ content: 'اختار لاعب حقيقي غيرك أو سيب الخانة فاضية تلعب ضد البوت.\nPick a real opponent, or leave it empty to play the bot.', flags: MessageFlags.Ephemeral });
  }
  const vsBot = !opp || opp.id === client.user.id;
  const players = { X: interaction.user, O: vsBot ? client.user : opp };
  const board = Array(9).fill(null);
  let turn = 'X';
  const text = (extra = '') => `❌ ${players.X}  ⚔️  ⭕ ${players.O}\n${extra || `الدور على ${players[turn]} (${turn === 'X' ? '❌' : '⭕'})\nTurn: ${players[turn]}`}`;
  await interaction.reply({ embeds: [embed('XO | إكس أو', text())], components: xoRows(board, false) });
  const msg = await interaction.fetchReply();
  const col = msg.createMessageComponentCollector({ idle: 120000 });
  col.on('collect', async (i) => {
    try {
      if (![players.X.id, players.O.id].includes(i.user.id)) return i.reply({ content: 'اللعبة دي مش بتاعتك. ابدأ لعبة جديدة بـ /game xo\nNot your game.', flags: MessageFlags.Ephemeral });
      if (i.user.id !== players[turn].id) return i.reply({ content: 'مش دورك. \nNot your turn.', flags: MessageFlags.Ephemeral });
      board[Number(i.customId.split('_')[2])] = turn;
      let w = winner(board);
      if (!w && !board.includes(null)) { await i.update({ embeds: [embed('XO | إكس أو', text('🤝 تعادل!\nIt is a draw.'))], components: xoRows(board, true) }); return col.stop('done'); }
      if (!w && vsBot) { turn = 'O'; board[botMove(board)] = 'O'; w = winner(board); }
      if (w) { await i.update({ embeds: [embed('XO | إكس أو', text(`🏆 الفايز: ${players[w]}\nWinner: ${players[w]}`))], components: xoRows(board, true) }); return col.stop('done'); }
      if (!board.includes(null)) { await i.update({ embeds: [embed('XO | إكس أو', text('🤝 تعادل!\nIt is a draw.'))], components: xoRows(board, true) }); return col.stop('done'); }
      turn = vsBot ? 'X' : turn === 'X' ? 'O' : 'X';
      await i.update({ embeds: [embed('XO | إكس أو', text())], components: xoRows(board, false) });
    } catch (e) { logger.error('xo error', e); }
  });
  col.on('end', (_c, reason) => { if (reason !== 'done') msg.edit({ components: xoRows(board, true) }).catch(() => {}); });
}

// ---------- Rock Paper Scissors ----------
const RPS = { rock: ['🪨', 'حجر'], paper: ['📄', 'ورقة'], scissors: ['✂️', 'مقص'] };
const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
function rpsRow(off) {
  return [new ActionRowBuilder().addComponents(Object.entries(RPS).map(([k, [e, n]]) =>
    new ButtonBuilder().setCustomId(`rzg_rps_${k}`).setLabel(n).setEmoji(e).setStyle(ButtonStyle.Primary).setDisabled(off)))];
}
async function playRps(interaction) {
  let win = 0, lose = 0, draw = 0;
  await interaction.reply({ embeds: [embed('حجر ورقة مقص | Rock Paper Scissors', 'اختار حاجة من الأزرار وأنا هلعب ضدك.\nPick one and I will play against you.')], components: rpsRow(false) });
  const msg = await interaction.fetchReply();
  const col = msg.createMessageComponentCollector({ idle: 60000 });
  col.on('collect', async (i) => {
    try {
      if (i.user.id !== interaction.user.id) return i.reply({ content: 'اللعبة دي مش بتاعتك. ابدأ لعبة بـ /game rps\nNot your game.', flags: MessageFlags.Ephemeral });
      const me = i.customId.split('_')[2];
      const keys = Object.keys(RPS); const bot = keys[Math.floor(Math.random() * 3)];
      let res;
      if (me === bot) { draw++; res = '🤝 تعادل | Draw'; } else if (beats[me] === bot) { win++; res = '🏆 كسبت | You win'; } else { lose++; res = '😅 خسرت | You lose'; }
      await i.update({ embeds: [embed('حجر ورقة مقص | Rock Paper Scissors',
        `أنت: ${RPS[me][0]} ${RPS[me][1]}\nالبوت: ${RPS[bot][0]} ${RPS[bot][1]}\n\n**${res}**\n\nالنتيجة | Score: ✅ ${win}  ❌ ${lose}  🤝 ${draw}\nدوس تاني تلعب كمان.`)], components: rpsRow(false) });
    } catch (e) { logger.error('rps error', e); }
  });
  col.on('end', () => msg.edit({ components: rpsRow(true) }).catch(() => {}));
}

// ---------- Guess the number ----------
async function playGuess(interaction) {
  const secret = 1 + Math.floor(Math.random() * 100);
  const MAX = 7; let tries = 0;
  await interaction.reply({ embeds: [embed('خمّن الرقم | Guess the Number', `فكرت في رقم من 1 لـ 100. معاك ${MAX} محاولات، اكتب رقمك في الشات.\nI picked a number from 1 to 100. You have ${MAX} tries, type it in chat.`)] });
  const col = interaction.channel.createMessageCollector({
    filter: (m) => m.author.id === interaction.user.id && /^\d{1,3}$/.test(m.content.trim()),
    time: 120000,
  });
  col.on('collect', async (m) => {
    const n = Number(m.content.trim()); tries++;
    if (n === secret) { await m.reply({ embeds: [embed('خمّن الرقم | Guess the Number', `🏆 صح! الرقم كان **${secret}** وجبته في ${tries} محاولة.\nCorrect! It was ${secret}.`)] }).catch(() => {}); return col.stop('done'); }
    if (tries >= MAX) { await m.reply({ embeds: [embed('خمّن الرقم | Guess the Number', `😅 خلصت المحاولات. الرقم كان **${secret}**.\nOut of tries. It was ${secret}.`)] }).catch(() => {}); return col.stop('done'); }
    await m.reply(`${n < secret ? '⬆️ أكبر | Higher' : '⬇️ أصغر | Lower'}  (باقي ${MAX - tries})`).catch(() => {});
  });
  col.on('end', (_c, reason) => { if (reason === 'time') interaction.channel.send(`⌛ الوقت خلص يا ${interaction.user}. الرقم كان **${secret}**.`).catch(() => {}); });
}

// ---------- Quiz ----------
async function playQuiz(interaction) {
  const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
  const order = q.a.map((t, i) => ({ t, i })).sort(() => Math.random() - 0.5);
  const rows = (off, picked) => [new ActionRowBuilder().addComponents(order.map((o, k) => {
    let style = ButtonStyle.Secondary;
    if (off) style = o.i === q.c ? ButtonStyle.Success : k === picked ? ButtonStyle.Danger : ButtonStyle.Secondary;
    return new ButtonBuilder().setCustomId(`rzg_q_${k}`).setLabel(o.t).setStyle(style).setDisabled(off);
  }))];
  await interaction.reply({ embeds: [embed('سؤال سريع | Quick Quiz', `**${q.q}**\n\nعندك 20 ثانية ⏱️`)], components: rows(false) });
  const msg = await interaction.fetchReply();
  const col = msg.createMessageComponentCollector({ time: 20000 });
  col.on('collect', async (i) => {
    if (i.user.id !== interaction.user.id) return i.reply({ content: 'السؤال ده لغيرك. ابدأ سؤال بـ /game quiz\nNot your question.', flags: MessageFlags.Ephemeral });
    const k = Number(i.customId.split('_')[2]); const ok = order[k].i === q.c;
    await i.update({ embeds: [embed('سؤال سريع | Quick Quiz', `**${q.q}**\n\n${ok ? '🏆 إجابة صح! | Correct!' : `❌ غلط. الإجابة الصح: **${q.a[q.c]}**\nWrong.`}`)], components: rows(true, k) });
    col.stop('done');
  });
  col.on('end', (_c, reason) => { if (reason === 'time') msg.edit({ embeds: [embed('سؤال سريع | Quick Quiz', `**${q.q}**\n\n⌛ الوقت خلص. الإجابة: **${q.a[q.c]}**`)], components: rows(true, -1) }).catch(() => {}); });
}
