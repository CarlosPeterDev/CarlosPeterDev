import { mkdir, writeFile } from 'node:fs/promises';
import { render } from '../../.contribution-fx/src/render.js';

const USER = process.env.GITHUB_REPOSITORY_OWNER || 'CarlosPeterDev';
const TOKEN = process.env.GITHUB_TOKEN;
const YEAR = 2027;

if (!TOKEN) {
  throw new Error('GITHUB_TOKEN is required to read the contribution calendar.');
}

const from = `${YEAR}-01-01T00:00:00Z`;
const to = `${YEAR}-12-31T23:59:59Z`;

const query = `
  query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          weeks {
            contributionDays {
              contributionCount
              contributionLevel
              date
              weekday
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `bearer ${TOKEN}`,
    'Content-Type': 'application/json',
    'User-Agent': 'CarlosPeterDev-2027-contribution-graph',
  },
  body: JSON.stringify({
    query,
    variables: { login: USER, from, to },
  }),
});

if (!response.ok) {
  throw new Error(`GitHub GraphQL request failed: ${response.status} ${await response.text()}`);
}

const payload = await response.json();
if (payload.errors?.length) {
  throw new Error(payload.errors.map((error) => error.message).join('; '));
}

const calendar = payload.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) {
  throw new Error(`Could not retrieve the 2027 contribution calendar for @${USER}.`);
}

const levels = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

// Index only the requested year's dates. GitHub may omit future dates,
// so the complete 2027 grid is filled with zero-contribution days below.
const sourceDays = new Map();
for (const week of calendar.weeks) {
  for (const day of week.contributionDays) {
    if (day.date.startsWith(`${YEAR}-`)) sourceDays.set(day.date, day);
  }
}

const firstDay = new Date(Date.UTC(YEAR, 0, 1));
const firstWeekday = firstDay.getUTCDay();
const days = [];

for (let index = 0; index < 365; index += 1) {
  const date = new Date(Date.UTC(YEAR, 0, 1 + index)).toISOString().slice(0, 10);
  const source = sourceDays.get(date);
  const count = source?.contributionCount ?? 0;

  days.push({
    x: Math.floor((index + firstWeekday) / 7),
    y: new Date(`${date}T00:00:00Z`).getUTCDay(),
    date,
    count,
    level: source ? (levels[source.contributionLevel] ?? 0) : 0,
  });
}

const contributionCalendar = {
  user: USER,
  total: days.reduce((sum, day) => sum + day.count, 0),
  cols: 53,
  rows: 7,
  days,
};

await mkdir('dist', { recursive: true });

const outputs = [
  ['dist/circuit.svg', { theme: 'circuit', mode: 'light' }],
  ['dist/circuit-dark.svg', { theme: 'circuit', mode: 'dark' }],
];

for (const [path, options] of outputs) {
  const svg = render(contributionCalendar, options);
  await writeFile(path, svg, 'utf8');
  console.log(`Generated ${path} with ${contributionCalendar.total} contributions in calendar year ${YEAR}.`);
}
