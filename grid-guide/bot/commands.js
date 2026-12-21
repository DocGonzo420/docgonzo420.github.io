// Slash command definitions, shared by register-commands.mjs.
const category = {
  name: 'category', description: 'Category', type: 3, required: false,
  choices: [
    { name: 'Sports Car', value: 'sportscar' }, { name: 'Formula', value: 'formula' }, { name: 'Oval', value: 'oval' },
    { name: 'Dirt Oval', value: 'dirtoval' }, { name: 'Dirt Road', value: 'dirtroad' }, { name: 'Unranked', value: 'unranked' },
  ],
};
const cls = {
  name: 'class', description: 'License class', type: 3, required: false,
  choices: ['R', 'D', 'C', 'B', 'A'].map(c => ({ name: c === 'R' ? 'Rookie' : `Class ${c}`, value: c })),
};
const week = { name: 'week', description: 'Season week (1 to 12). Defaults to this week.', type: 4, required: false, min_value: 1, max_value: 13 };
const priv = { name: 'private', description: 'Only you see the answer', type: 5, required: false };

export const COMMANDS = [
  { name: 'week', description: "This week's tracks for a category or class", options: [category, cls, week,
    { name: 'image', description: 'Show the overview card images instead of text', type: 5, required: false }, priv] },
  { name: 'next', description: 'Races starting soon, in your time zone', options: [category, cls,
    { name: 'hours', description: 'How far ahead (1 to 6 hours)', type: 4, required: false, min_value: 1, max_value: 6 }, priv] },
  { name: 'series', description: 'One series: track this week, next start and full schedule', options: [
    { name: 'name', description: 'Series name', type: 3, required: true, autocomplete: true }, priv] },
  { name: 'track', description: 'Which series race at a track this week', options: [
    { name: 'name', description: 'Track name', type: 3, required: true, autocomplete: true }, week, priv] },
  { name: 'pick', description: 'Tick several licence classes, categories or series, then see this week or what races soon' },
  { name: 'help', description: 'List the Grid Guide commands (only you see it)' },
];
