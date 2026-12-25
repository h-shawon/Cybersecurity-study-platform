// Subtle rank derived from completed modules. Studious, not gamified.
const RANKS = [
  { min: 0, name: 'Initiate' },
  { min: 1, name: 'Script Kiddie' },
  { min: 3, name: 'Analyst' },
  { min: 6, name: 'Operator' },
  { min: 10, name: 'Red Teamer' },
  { min: 12, name: 'Adversary' },
];

export function rankFor(completed) {
  let r = RANKS[0];
  for (const rank of RANKS) if (completed >= rank.min) r = rank;
  return r.name;
}

export default function RankBadge({ completed = 0 }) {
  return <span className="tag ok mono">rank: {rankFor(completed)}</span>;
}
