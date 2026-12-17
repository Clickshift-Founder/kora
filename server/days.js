// Days Kora marks with a designed post (founder, 2026-12-17: "holidays and key celebration days, in the industries I play and
// generally, to communicate thoughts as a thought leader, with designs"). When a day is 0–2 days away, the daily run adds one
// extra slot for it (an image card), once per day per year. Faith days go to the Sunday series (faith stays separate from
// product posts). Moving dates are listed per year; ones that depend on the moon say so in the note so Emmanuel checks them.
// kind: general | industry | faith | nation. Add a line to add a day; delete one to stop it.

const EVERY_YEAR = [
  ['01-01', "New Year's Day", 'general', 'A year in days, a life in years: what he is building toward 2045, and one thing to start this week.'],
  ['01-24', 'International Day of Education', 'general', 'Education that pays: learning that turns into a skill people are paid for; his teaching and pitch-coaching work.'],
  ['01-28', 'Data Privacy Day', 'industry', 'Why a payments product should collect the least it can, and protect what it keeps.'],
  ['03-08', "International Women's Day", 'general', 'The women entrepreneurs his programme work has served; what makes money tools work for women-led businesses.'],
  ['05-01', "Workers' Day", 'nation', 'Work that is paid on time and kept in value: the shop-to-stomach trap and how to climb out of it.'],
  ['05-22', 'Bitcoin Pizza Day', 'industry', 'The first priced purchase with bitcoin (2010) and the lesson: money is what it can buy and how fast it moves. No price talk.'],
  ['05-25', 'Africa Day', 'general', 'Africa trading with itself and the world: payments as the road, and what 2045 looks like if we build it.'],
  ['05-27', "Children's Day (Nigeria)", 'nation', 'A ClickThinking-with-Bitya angle: what a child growing up now should inherit, not only receive.'],
  ['06-12', 'Democracy Day (Nigeria)', 'nation', 'A letter to the nation: citizens who build, from his State of the Nation town halls.'],
  ['06-16', 'International Day of Family Remittances', 'industry', 'Money sent home: what it costs, how slow it is, and what fast, cheap sending changes for families.'],
  ['06-27', 'MSME Day', 'industry', 'Small businesses and payments: getting paid, paying suppliers, keeping value; from his accelerator work.'],
  ['08-12', 'International Youth Day', 'general', 'Young Africans as builders, not only talent to export; Indaba and the accelerator.'],
  ['10-01', 'Independence Day (Nigeria)', 'nation', 'A letter to Nigeria at its birthday: one build that would change daily life by 2045.'],
  ['10-05', "World Teachers' Day", 'general', 'A thank-you to teachers, and what he learned teaching rural entrepreneurs to pitch.'],
  ['10-31', 'World Savings Day and the Bitcoin white paper (2008)', 'industry', 'Saving in a currency that loses value; what holding digital dollars changes. No price talk, no promised returns.'],
  ['12-25', 'Christmas Day', 'faith', 'A warm Christmas message; faith only, no product.'],
  ['12-31', "New Year's Eve", 'general', 'The year in builds: what shipped, what was learned, one honest lesson.'],
];

// Moving dates (check each year). The Eid dates depend on the moon: Kora says so in the note.
const DATED = {
  2027: [
    ['2027-02-09', 'Safer Internet Day', 'industry', 'Staying safe with money online: scams, account freezes, checking a name before paying.'],
    ['2027-03-07', 'Mothering Sunday', 'faith', 'Honouring mothers; personal, no product.'],
    ['2027-03-10', 'Eid al-Fitr (date depends on the moon: check)', 'nation', 'A warm Eid greeting to Muslim friends and colleagues; no theology, no product.'],
    ['2027-03-26', 'Good Friday', 'faith', 'A short reflection; faith only, no product.'],
    ['2027-03-28', 'Easter Sunday', 'faith', 'An Easter message of hope; faith only, no product.'],
    ['2027-05-17', 'Eid al-Adha (date depends on the moon: check)', 'nation', 'A warm Eid greeting; no theology, no product.'],
    ['2027-06-20', "Father's Day", 'general', 'Fatherhood and building: a ClickThinking-with-Bitya angle.'],
    ['2027-11-15', 'Global Entrepreneurship Week begins (check dates)', 'industry', 'What it really takes to start in Africa, from the accelerator he ran.'],
  ],
};

const iso = (d) => d.toISOString().slice(0, 10);

// Days from `fromIso` (Abuja date, YYYY-MM-DD) up to `ahead` days later, soonest first.
function upcoming(fromIso, ahead = 2) {
  const start = new Date(fromIso + 'T00:00:00Z');
  const out = [];
  for (let i = 0; i <= ahead; i++) {
    const d = new Date(start.getTime() + i * 86400e3); const day = iso(d); const md = day.slice(5); const y = d.getUTCFullYear();
    for (const [m, name, kind, angle] of EVERY_YEAR) if (m === md) out.push({ date: day, name, kind, angle, key: `${day}:${name}` });
    for (const [dd, name, kind, angle] of DATED[y] || []) if (dd === day) out.push({ date: day, name, kind, angle, key: `${day}:${name}` });
  }
  return out;
}

// Everything in a month (for the calendar view later): [{ date, name, kind, angle }].
function inMonth(year, month) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return upcoming(`${year}-${String(month).padStart(2, '0')}-01`, last - 1);
}

module.exports = { upcoming, inMonth, EVERY_YEAR, DATED };
