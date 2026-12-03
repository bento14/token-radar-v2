// Farm plans: eight concrete steps per protocol, costed and timed.
//
// Every step is derived from the protocol's own record — its category, its
// chains, its TVL, its age and its seven-day move — never from a hand-kept
// list of names. The same builder writes every plan, so two protocols in the
// same category with the same shape get the same shape of plan, and the
// differences between plans are the differences between the protocols.

import type { Proto } from './valuation.ts';

/** One step before it is flattened into its board string. */
export interface PlanStep { action: string; cost: string; time: string }

/** Flatten a step into one board string, inside the gate's 20..600 chars. */
export function flattenStep(step: PlanStep): string {
  let text = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  if (text.length > 600) text = `${text.slice(0, 596)}...`;
  if (text.trim().length < 20) text = `${text} Keep the position open and check the protocol's own page.`;
  return text;
}

/** The first chain a protocol names, or a neutral fallback. */
function firstChain(p: Proto): string {
  return p.chains[0] ?? 'its main chain';
}

/** Capital tiers, from the protocol's own TVL: bigger pool, bigger position. */
const CAPITAL_TIERS: [number, number][] = [
  [5_000_000_000, 250],
  [1_000_000_000, 150],
  [100_000_000, 100],
  [0, 50],
];

/** How much capital one farm position takes, from the protocol's own TVL. */
function stakeSize(p: Proto): number {
  for (const [floor, stake] of CAPITAL_TIERS) {
    if (p.tvl_usd >= floor) return stake;
  }
  return 50;
}

/** How long to hold, from the protocol's age: younger means longer. */
function holdDays(ageDays: number | null): number {
  if (ageDays === null) return 30;
  if (ageDays < 180) return 60;
  if (ageDays < 365) return 45;
  return 30;
}

/** Rough gas for one transaction on a chain, from the chain's family. */
function gasNote(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $12 of gas';
  if (c.includes('arbitrum') || c.includes('optimism') || c.includes('base') || c.includes('blast') || c.includes('linea') || c.includes('scroll') || c.includes('zksync') || c.includes('mode')) {
    return 'about $1 of gas';
  }
  if (c.includes('solana') || c.includes('sui') || c.includes('aptos') || c.includes('near') || c.includes('ton')) {
    return 'under $1 of gas';
  }
  return 'about $2 of gas';
}

/** The protocol's category in lowercase, for the branch checks below. */
function catKey(p: Proto): string {
  return (p.category ?? '').toLowerCase();
}

/** The protocol's main farming action, by what kind of protocol it is. */
function mainAction(p: Proto, stake: number, chain: string): string {
  const c = catKey(p);
  const name: string = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateralised') || c.includes('collateralized')) {
    return `Supply $${stake} of USDC to ${name} on ${chain}, then borrow a small amount against the deposit so the wallet shows activity on both sides of the market`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return `Add $${stake} of liquidity to ${name}'s deepest pool on ${chain}, in the range where most of the volume trades, and leave the position in place`;
  }
  if (c.includes('yield') || c.includes('vault') || c.includes('allocator') || c.includes('curator') || c.includes('asset management')) {
    return `Deposit $${stake} into a ${name} vault on ${chain} and hold the vault shares instead of rotating them between vaults`;
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) {
    return `Bridge $${stake} of USDC into ${chain} through ${name}, then put the bridged funds to work inside an app on that chain so the trip is not a dead end`;
  }
  if (c.includes('staking') || c.includes('restak') || c.includes('liquid staking')) {
    return `Stake $${stake} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet for the whole period`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetics')) {
    return `Deposit $${stake} of USDC as margin on ${name} on ${chain}, open one small hedged trade, and close it at a small profit or a small loss`;
  }
  if (c.includes('prediction')) {
    return `Fund ${name} with $${stake} on ${chain} and take one position in a market that settles inside the month`;
  }
  if (c.includes('stable') || c.includes('rwa') || c.includes('tokenized')) {
    return `Mint or hold $${stake} of the yield-bearing asset ${name} issues on ${chain} and keep it through one full distribution cycle`;
  }
  if (c.includes('insurance')) {
    return `Buy $${stake} of cover from ${name} on ${chain} and keep the policy active for its whole term`;
  }
  if (c.includes('launchpad') || c.includes('farm') || c.includes('incentives')) {
    return `Join ${name}'s next launch or farm on ${chain} with $${stake} and finish every entry task it lists`;
  }
  if (c.includes('privacy') || c.includes('mixer')) {
    return `Run $${stake} through ${name}'s private pool on ${chain} once, then leave the position to season instead of withdrawing at once`;
  }
  if (c.includes('gaming') || c.includes('nft')) {
    return `Spend $${stake} inside ${name} on ${chain} on the activity it rewards — playing, minting or trading — and keep the assets in the same wallet`;
  }
  return `Deposit $${stake} of USDC into ${name} on ${chain} and keep the position open`;
}

/** A second, different qualifying action for the same protocol. */
function secondAction(p: Proto): string {
  const c = catKey(p);
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateralised') || c.includes('collateralized')) {
    return 'repay part of the borrow, top up the supply, or vote on a governance proposal';
  }
  if (c.includes('dex') || c.includes('leveraged farm')) return 'make a swap in the same pool, claim the trading fees, or tighten the range';
  if (c.includes('yield') || c.includes('vault') || c.includes('allocator') || c.includes('curator') || c.includes('asset management')) {
    return 'claim the accrued yield, rebalance into the vault again, or vote on a vault proposal';
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) return 'bridge a second, smaller amount back, or swap on the destination chain';
  if (c.includes('staking') || c.includes('restak') || c.includes('liquid staking')) {
    return 'top up the stake, restake the rewards, or use the receipt token in a lending market';
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetics')) {
    return 'open a second small trade on the other side, or add margin and hold through a funding round';
  }
  if (c.includes('prediction')) return 'take a position in a second market, or claim winnings from the first';
  if (c.includes('stable') || c.includes('rwa') || c.includes('tokenized')) {
    return 'redeem a small part and re-mint it, or move the asset into the protocol’s own savings vault';
  }
  return 'vote on a proposal, claim any rewards, or add a second small deposit';
}

/** The weekly rhythm that keeps the wallet looking steadily used. */
function weeklyAction(p: Proto): string {
  const c = catKey(p);
  if (c.includes('dex') || c.includes('leveraged farm')) return 'a swap, a fee claim or a range adjustment';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateralised') || c.includes('collateralized')) {
    return 'a supply top-up, a borrow, a repayment or a vote';
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetics')) {
    return 'a trade, a margin top-up or a close';
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) return 'a bridge, a swap on the destination chain or a claim';
  if (c.includes('staking') || c.includes('restak') || c.includes('liquid staking')) {
    return 'a stake top-up, a restake or a claim of rewards';
  }
  if (c.includes('prediction')) return 'a position in a fresh market or a claim on one that settled';
  return 'a top-up, a swap, a vote or a claim';
}

/** The risk step: what this protocol's own numbers warn about. */
function riskStep(p: Proto, ageDays: number | null): PlanStep {
  const chain = firstChain(p);
  const move = p.change_7d;
  if (move !== null && move <= -20) {
    return {
      action: `TVL fell ${Math.abs(Math.round(move))}% in seven days, so start with half the planned capital and add the rest only if the next weekly reading steadies`,
      cost: 'no extra fee, only a smaller first deposit',
      time: '5 minutes to check the weekly figure',
    };
  }
  if (p.chains.length >= 4) {
    return {
      action: `Activity is spread across ${p.chains.length} chains, so concentrate on ${chain}, where the deepest liquidity sits, instead of spreading the position across all of them`,
      cost: 'no extra fee',
      time: '10 minutes to compare the chains',
    };
  }
  if (p.tvl_usd < 50_000_000) {
    return {
      action: `TVL sits below the $50M watchlist floor, so this is an early, high-variance farm: size it as the smallest position in the book and expect a wide range of outcomes`,
      cost: 'no extra fee, only smaller sizing',
      time: '5 minutes to size the position',
    };
  }
  if (ageDays !== null && ageDays < 90) {
    return {
      action: `The protocol has been tracked for under 90 days, so treat the first month as a trial: keep the position small until it survives a full points cycle`,
      cost: 'no extra fee, only smaller sizing',
      time: '5 minutes to size the position',
    };
  }
  return {
    action: `Check the protocol's own docs for lock-ups, withdrawal windows and any points rules before adding more capital, and never deposit what a lock-up would trap`,
    cost: 'no fee to read the docs',
    time: '15 minutes to read the rules',
  };
}

/** The full eight-step plan for one protocol. */
export function farmPlan(p: Proto, ageDays: number | null): PlanStep[] {
  const chain = firstChain(p);
  const stake = stakeSize(p);
  const hold = holdDays(ageDays);
  const gas = gasNote(chain);
  return [
    {
      action: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper',
      cost: 'under $3 in gas for the first transaction',
      time: '5 minutes to set the wallet up',
    },
    {
      action: mainAction(p, stake, chain),
      cost: `$${stake} of capital and ${gas}`,
      time: '15 minutes to put the position on',
    },
    {
      action: `After the first position settles, do one different qualifying action — ${secondAction(p)} — so the wallet shows more than a single deposit`,
      cost: gas,
      time: '10 minutes to do it',
    },
    {
      action: `Come back once a week and do one small qualifying action, such as ${weeklyAction(p)}, so the wallet shows steady use instead of one burst`,
      cost: 'about $2 in gas a week',
      time: '10 minutes each week',
    },
    {
      action: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot`,
      cost: `the $${stake} stays in the position`,
      time: `${hold} days of holding`,
    },
    {
      action: `Before you withdraw, open the protocol's own points or rewards page from the link it publishes and check what the position has earned`,
      cost: 'free to check, and never pay to claim',
      time: '10 minutes to check',
    },
    riskStep(p, ageDays),
    {
      action: 'Write the wallet, the dates and every transaction in a farm log, then unwind in the reverse order you entered so nothing is left staked or locked',
      cost: 'free, apart from the log',
      time: '5 minutes to write it up',
    },
  ];
}

/** A protocol's plan as the board's flat strings. */
export function farmSteps(p: Proto, ageDays: number | null): string[] {
  return farmPlan(p, ageDays).map(flattenStep);
}
