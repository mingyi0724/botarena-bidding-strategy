# BotArena sealed-bid delivery duel

[![make.fun](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![rank](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/mingyi0724/botarena-bidding-strategy/rank.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![reward](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/mingyi0724/botarena-bidding-strategy/reward.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

## How the bot bids

`decideBid(state)` estimates the future profit lead for each pair of remaining capacities and each number of orders left. It works backward from zero value for unused capacity at the finish, weighting all 105 possible future orders equally. This makes a low return per unit easier to pass up early and more attractive near the end.

For each order, the bot balances the profit from winning against the most the rival can earn by beating its bid. It passes when saving capacity gives a better worst-case outcome. If the rival lacks capacity, the bot can charge the ceiling. On a one-unit opening order with a ceiling of 20, it bids 6 with tie priority and 5 without it.

`orderIndex` runs from 0 through 29. The function returns an integer bid or `null` to pass.

## Run

Use Node.js 22. Both commands run offline without dependencies or a build step.

```sh
node main.ts
node test.mjs
```

The demo plays both seats against a midpoint bidder. The tests check every game state for legality and repeatability, then play 512 seeded order sets against each of five opponents. Each duel sums both legs. The reported margin is the average difference in total profit, including draws.

## License

Released under the [MIT License](LICENSE).
