const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (relativePath) => fs.readFileSync(
    path.join(__dirname, '..', 'wwwroot', 'scripts', relativePath), 'utf8');

const context = vm.createContext({ MODULES: {}, console: { log() {} } });
for (const file of ['modules/constants.js', 'modules/constructors.js', 'modules/game.variables.js', 'view-models/playoffs/playoffs.js'])
    vm.runInContext(read(file), context);
const { playoffs } = context;
const teams = context.MODULES.GameVariables.Teams;

//small seeded generator so a failure can be reproduced
function seeded(seed) {
    return () => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
    };
}

test('a generated season follows the 17 game schedule and seeds division champions first', () => {
    for (let seed = 1; seed <= 25; seed++) {
        const season = playoffs.generateSeason(teams, seeded(seed));

        for (const team of Object.values(season.teams)) {
            const total = record => record.wins + record.losses + record.ties;
            assert.equal(total(team.overall), 17);
            assert.equal(total(team.divisionRecord), 6);
            assert.equal(total(team.conferenceRecord), 12);
            assert.equal(total(team.interConferenceRecord), 5);
        }

        for (const conference of playoffs.CONFERENCES) {
            const { seeds } = season.conferences[conference];
            const champions = seeds.slice(0, 4).map(id => season.teams[id]);
            assert.equal(new Set(seeds).size, 7);
            assert.equal(new Set(champions.map(team => team.division)).size, 4);

            for (const champion of champions) {
                const best = Math.max(...Object.values(season.teams)
                    .filter(team => team.conference === conference && team.division === champion.division)
                    .map(team => playoffs.winPercentage(team.overall)));
                assert.equal(playoffs.winPercentage(champion.overall), best);
            }
        }
    }
});

test('winning percentage counts ties as half a win and displays three decimals', () => {
    assert.equal(playoffs.formatWinPercentage({ wins: 5, losses: 5, ties: 0 }), '.500');
    assert.equal(playoffs.formatWinPercentage({ wins: 4, losses: 4, ties: 2 }), '.500');
    assert.equal(playoffs.formatWinPercentage({ wins: 5, losses: 10, ties: 0 }), '.333');
});

test('head-to-head decides a tie ahead of point differential', () => {
    const entries = [1, 2].map(teamId => ({ teamId, conference: 'AFC', division: 'East', coinToss: 0 }))
        .concat({ teamId: 3, conference: 'AFC', division: 'North', coinToss: 0 });
    const season = playoffs.buildStandings(entries, [
        { homeId: 1, awayId: 2, homeScore: 10, awayScore: 7 },
        { homeId: 2, awayId: 3, homeScore: 50, awayScore: 0 },
        { homeId: 3, awayId: 1, homeScore: 10, awayScore: 7 }
    ]);

    assert.equal(playoffs.pickBest(season.teams, [2, 1], 'division'), 1);
});

test('the bracket re-seeds each round and ends with a neutral site Super Bowl', () => {
    const bracket = playoffs.createBracket(playoffs.generateSeason(teams, seeded(7)));
    const seeds = games => games.map(game => [game.homeSeed, game.awaySeed].join('v')).join(' ');
    const awayWins = game => playoffs.recordResult(bracket, game.id, 10, 20);

    assert.equal(seeds(bracket.AFC.wildCard), '2v7 3v6 4v5');
    assert.equal(playoffs.recordResult(bracket, 'AFC-wildCard-0', 14, 14), false);

    bracket.AFC.wildCard.forEach(awayWins);
    assert.equal(seeds(bracket.AFC.divisional), '1v7 5v6');
    assert.equal(playoffs.recordResult(bracket, 'AFC-wildCard-0', 30, 0), false);

    while (playoffs.pendingGames(bracket).length)
        playoffs.pendingGames(bracket).forEach(awayWins);

    assert.equal(bracket.superBowl.neutralSite, true);
    assert.equal(playoffs.winnerOf(bracket.superBowl).teamId, bracket.superBowl.awayId);
});
