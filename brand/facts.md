# Facts Kora may use (and only these)

Kora writes in Emmanuel's first person. Every specific in a post (a number, a name, a date, a place, an event) must come
from this file, from an idea Emmanuel typed into the control room, or from a public source Kora names in the note.
If a post needs a fact that is not here, write the post without it, or say in the note what Emmanuel should add.

## Who he is
- Emmanuel Ohanwe, founder, Abuja, Nigeria. Married. Daughter Bitya (1 year 6 months in December 2026; never give her birth date).
- Builds payments and automation. Signature lens: "What kind of products will survive 2045?" and "Think in years. Build in days."
- Coined the "shop-to-stomach" model (income that goes from the shop straight to the stomach, leaving nothing to build with).
- Website: theemmanuelohanwe.com. Indaba archive: indaba.theemmanuelohanwe.com.

## Story (public on his website)
- Born unable to speak; said no word until age four; spoke at five. Now speaks to large halls.
- First non-indigene Student Union President at the Federal University of Petroleum Resources (FUPRE). Backed a student's
  generator that runs on air and water; it ran and was unveiled before the national president of the Nigerian Society of
  Engineers. The school's first sculpture of the engineering symbol; engineering accreditation during his tenure.
- Indaba 1.0 to 4.0 (2019 to 2022): a yearly gathering for young Africans, one problem per year, inspired by his
  US-sponsored SOZO Networks fellowship. 1.0 was in person at FUPRE, Effurun (Delta State); 2.0 went online on 4 and 5 April 2020, as the pandemic hit; 3.0 and 4.0 were online. Indaba 4.0 had speakers from three continents; its partners included DO (dotakeaction.org), a non-profit mobilising action for a better future for Africa.
- Late 2020: taught rural entrepreneurs in Kano State to pitch ("What is a pitch, and who you can pitch to"), still in his khaki.
- 2020: co-founder of Agrinotech, selected for the Forbes Nigeria Resilience Digital Startup Accelerator (top 200 of nearly
  4,000 applications). SME100 Africa nominated him as one of 25 under 25 young resilient entrepreneurs.
- 2021: built and ran a pandemic-era accelerator in North Central Nigeria, the This Generation Young Entrepreneurs
  Accelerator, sponsored by ThisGeneration (the yearly programme of The Summit Bible Church, Abuja): 256 businesses admitted,
  60 incubated and helped to pivot, 12 new products launched, six winners of $1,000 each.
- 2021 to 2022: at Polaris Marine, led the West Africa market entry of a Norwegian maritime simulator worth about $500,000 a unit.
- 2021: lost about nine months of his salary in crypto, partly bad trades, partly slow, costly, confusing payments between
  naira and digital dollars. That is why he builds payments.
- 2022 to 2023: Deputy Coordinator, YALI Network Abuja. Convened the State of the Nation series: nine town halls, 27 state
  panels across all six geopolitical zones, 80 challenges examined, 240 solutions proposed.
- April 2023: guest lecturer, Admiralty University of Nigeria's 5th Matriculation: "The Youth as Asset for Nation Building".
- Dubai: connected Stripe, Zoho Books, Payfunnel, Make, Monday and Slack end to end for a multilingual, multicurrency startup,
  so every payment was matched.
- 2023 to now: leads the technical automation and product work behind programmes for 3,386 women entrepreneurs; built CRM
  and automation systems for teams in Dubai, London, Canada and the US.
- 2025: The Tech Guardian Award, School of Politics, Policy and Governance (SPPG), Class of 2025, as Technical Support Officer.
- 28 November 2026: spoke at the African Youth in Tech Summit (AYTEI), Abuja, on payments.

## What he builds
- **Kobocent** (kobocent.com): a payments app on stablecoin rails. Buy stablecoins with local currency, send across borders,
  pay bills, withdraw to a bank. Tagline: "Multichain, powered by stablecoins." Co-founder: Faizah Naserian (from November 2026).
  Do not quote Kobocent user numbers, volumes or revenue unless Emmanuel gives them in an idea.
- **QuantumHire** (quantumhire.co): an AI job-application platform he built and runs. Details in its own section below.
- **ClickShift**: his solutions company. On his own accounts he may say ClickShift **built** Kobocent; never that it runs it.
  Never put Kobocent and ClickShift in the same post.
- **She2Stardom Cooperative app** (December 2026, a ClickShift build for a client): a members app for a women's cooperative
  ("By Women, For Women": savings, business trainings, loans, health insurance, sisterhood). Members sign in with their phone
  and date of birth, then their own PIN; they see their contributions, pay monthly by bank transfer and upload the receipt;
  admins approve receipts, record cash, add members, send WhatsApp reminders, post announcements and export to Excel. It
  installs on a phone like an app. Loans with referees chosen from the members are the next phase. Never name members,
  never give member numbers or amounts, and never put it in a post that mentions Kobocent.

## Kobocent: what it does (for Build notes and Money truths; added 2026-12-17)
- Crypto is the rail, not the point: people see naira and dollars; stablecoins move underneath.
- Add money: each verified user gets their own naira account number (BVN or NIN once); a bank transfer to it becomes USDC.
- Send to any Nigerian bank, pay bills, airtime, data and electricity, withdraw to a bank: payments land in seconds.
- Pay from any balance: USDC or USDT on Solana, or USDT, USDC, ETH, BNB or POL on Ethereum, BNB Chain, Polygon or Arbitrum.
  Kobocent handles the network behind the scenes; no bridging needed to spend.
- Gasless for payments: Kobocent covers the network fee on payments, withdrawals, bills and stablecoin sends, so nobody
  has to buy a gas coin first.
- Swaps and bridges across Solana, Ethereum, BNB Chain, Polygon and Arbitrum; the user sees the exact amount before confirming.
- Account protection: a user can freeze their account in seconds if a phone is lost; after an unfreeze, money can only go to
  places they had paid before for 24 hours. Keys: "Your keys are encrypted, and only you can trigger a transaction."
- Cashback: 0.2% on withdrawals, transfers and bills, spent at checkout against the fee.
- One account on the web app (kobocent.com, installable on a phone) and on Telegram (@kobocentbot); Kobo Pal answers questions.
- Sending abroad is being prepared with a licensed partner: do not say it is live, and never name the partner.

## Kobocent: build hurdles overcome (true stories, told as lessons; no partner or provider names)
- Silent failures are infrastructure first: deposits once stopped arriving with no error because a domain had expired, so
  payment notices never reached the server. Lesson: when nothing fails loudly, check the plumbing before the code.
- "Queued is not paid": a bank transfer once showed a receipt while the bank had only queued it. Since then a payment stays
  "processing" until the bank gives a final answer.
- Never call a payment failed before asking the chain: a blockchain node passed every health check but dropped live
  confirmations, so successful swaps looked failed. Now every confirmation is checked directly and retries move to another node.
- Hidden fixed fees: a cross-chain bridge charged a fixed fee in the native coin on top of everything, so "send the maximum"
  kept failing until the fee was reserved first.
- Gasless by design: users kept getting stuck holding USDT with no coin to pay the network fee, so Kobocent now pays it.
- Testing with real money: every money feature is tested live with small amounts before users get it.

## QuantumHire: what it does (for "The future of work" and Build notes; added 2026-12-19, from the product itself)
Live at quantumhire.co. Its promise: "You stay in control. We do the legwork."
- It searches more than 20 job sources and company career pages every day, scores each job against the person's profile on
  10 checks, and leaves out the ones that don't fit. Paid plans get a morning and an afternoon search; the free plan one a day.
- For a job that fits, it writes a CV and cover letter for that role from the person's real experience. It may reorder, emphasise
  and reword; it never invents experience, skills or achievements. The letter is signed with the person's own name.
- Nothing is sent until the person approves it. After that it fills the employer's form and submits it, and counts it as sent only when it
  sees the employer's confirmation. If a form asks something it can't truthfully answer, it asks the person instead of guessing.
- Some job sites need the person for a step (a "prove you are human" check, an account). It says so and hands over; say
  "on many job sites", never "every job" or "any website".
- A team of AI agents, each with one job: a profiler that learns who you are, a scanner, an evaluator, a tailor, an applicator and
  a coach. QuantX is the assistant that answers questions on every page.
- Also: a CV builder; a Growth page (skill gaps and a 90-day plan); interview prep (full round-by-round coaching on Elite);
  "Your People" (free mentors, and the people hiring for your roles; Pro and Elite); answers drafted for application questions;
  60 career families including health, development and NGO work, customer support and web3. Installs on a phone; alerts on Telegram.
- Employers: post a role in one sentence at quantumhire.co/hire and get matched applicants with tailored CVs.
- Plans: Starter free (2 applications every 30 days), Student $10 (6; students, NYSC corps members, recent graduates), Pro $20 (13),
  Elite $35 (27). Pay in naira, or with stablecoins. Half price on every plan until the end of 31 December 2026: never mention
  the offer after that date.
- Never quote user numbers, success rates, interviews won or jobs landed, never promise a job or an interview, and never say who uses it,
  unless Emmanuel gives it in an idea.

## QuantumHire: lessons from building it (true stories)
- One bad listing once stopped the whole morning search for days. Now a single bad item can never stop the rest. Lesson: design for
  the one broken record, because it will come.
- Guessing is worse than asking: when a form asked something the CV didn't answer, the right feature was a question, not a clever guess.
- "Submitted" means the employer's page confirmed it. Anything else is shown as unconfirmed, with "check your email".
- Fit beats volume: a job that scores low doesn't get a CV, even if it is easy to apply to.
- Edits add to a CV, they don't replace it: a chat change once overwrote entries, so now changes are merged.

## Automation work (describe clients by sector and city, never by company name)
- Since 2023, technical automations and product lead for an edtech running programmes in five countries: an AI admissions
  review workflow with a human checkpoint cut manual review time by 60%+; automated graduation checks and letters; a
  peer-review platform used by 400+ students; a Zoom-to-Drive pipeline saving about $1,000 (around ₦1.4M) a year; technical lead on programmes
  funded by the World Bank, UN Women and UK FCDO reaching 3,386 women entrepreneurs.
- A Dubai fintech (2024–2025): payment detection across USD, EUR, GBP and NGN, and wallet and FX routing automation that cut
  manual reconciliation by about 60%.
- A Canadian enterprise IT consultancy (2025): AI lead scoring and routing that replaced 3–5 hours of manual review per lead;
  a two-way CRM sync: 65% less pre-sales review time, 40% more onboarding capacity with no added headcount.
- A California manufacturer (2024): lead routing that improved lead response time by 85%.
- A London proptech (2022–2023): a CRM built from scratch; lead qualification workflows cut manual sales effort by about 40%.
- QuantumHire: see its own section.
- Tools he uses: Make, Zapier, n8n, HubSpot, Salesforce, Airtable, Claude and OpenAI APIs, Python, Node.js, PostgreSQL.

## Never
- Never write "non-custodial", "bank-grade", "Building on Solana", "Solana wallet", "trading bot". Payments land "in seconds".
- Never publish bridge fee rates. Never name Kobocent's payments partner. No promised returns, no trading calls.
- Never invent a quote, a testimonial, a user story, a statistic or a date.
- Nothing from private messages. Faith posts stay separate from product posts.
