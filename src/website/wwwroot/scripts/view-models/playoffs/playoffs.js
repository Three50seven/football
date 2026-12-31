//PLAYOFF RULES - season generation, tiebreakers, seeding and bracket progression (see .docs/PLAYOFFS.md).
//Pure functions only; playoffs.model.js connects them to the UI.
var playoffs = {
    CONFERENCES: ['AFC', 'NFC'],
    DIVISIONS: ['East', 'North', 'South', 'West'],
    ROUNDS: ['wildCard', 'divisional', 'championship'],

    shuffle: function (items, random) {
        let result = items.slice();
        for (let i = result.length - 1; i > 0; i--) {
            let j = Math.floor(random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    },

    //NFL 17 game formula: 6 division, 4 vs a division in the same conference, 4 vs a division in the other
    //conference, then "same place finisher" games: 2 in conference and 1 outside of it
    buildSchedule: function (seasonTeams, random) {
        const { CONFERENCES, DIVISIONS, shuffle } = playoffs;
        let games = [];
        let divisions = {};

        CONFERENCES.forEach(function (conference) {
            divisions[conference] = DIVISIONS.map(function (division) {
                //strongest first, standing in for last season's finishing order
                return seasonTeams
                    .filter(team => team.conference === conference && team.division === division)
                    .sort((a, b) => b.strength - a.strength);
            });
        });

        let playAll = (first, second) => first.forEach(a => second.forEach(b => games.push([a, b])));
        let playSamePlace = (first, second) => first.forEach((a, place) => games.push([a, second[place]]));

        CONFERENCES.forEach(function (conference) {
            let list = divisions[conference];
            list.forEach(function (division) {
                for (let i = 0; i < division.length; i++)
                    for (let j = i + 1; j < division.length; j++)
                        games.push([division[i], division[j]], [division[j], division[i]]);
            });

            let [a, b, c, d] = shuffle(list, random);
            playAll(a, b);
            playAll(c, d);
            [[a, c], [a, d], [b, c], [b, d]].forEach(pair => playSamePlace(pair[0], pair[1]));
        });

        let fourGameOpponents = shuffle([0, 1, 2, 3], random);
        let offset = 1 + Math.floor(random() * 3);
        fourGameOpponents.forEach(function (nfcIndex, afcIndex) {
            playAll(divisions.AFC[afcIndex], divisions.NFC[nfcIndex]);
            playSamePlace(divisions.AFC[afcIndex], divisions.NFC[fourGameOpponents[(afcIndex + offset) % 4]]);
        });

        return games;
    },

    normalRandom: function (mean, stdDev, random) {
        let u1 = 1 - random();
        let u2 = random();
        return mean + stdDev * Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);
    },

    seasonScore: function (expectedPoints, random) {
        let score = Math.max(0, Math.round(playoffs.normalRandom(expectedPoints, 9, random)));
        //totals that are rare or impossible in football get nudged to a common one
        const common = { 1: 0, 2: 3, 4: 3, 5: 6 };
        return common[score] !== undefined ? common[score] : score;
    },

    generateSeason: function (teams, random = Math.random) {
        let seasonTeams = teams.map(function (team) {
            return {
                teamId: team.teamId,
                conference: team.conference,
                division: team.division,
                strength: playoffs.normalRandom(0, 5, random),
                coinToss: random()
            };
        });
        let games = playoffs.buildSchedule(seasonTeams, random).map(function ([home, away]) {
            let edge = (home.strength - away.strength) / 2;
            let homeScore = playoffs.seasonScore(23 + edge, random);
            let awayScore = playoffs.seasonScore(21.5 - edge, random);

            //overtime settles all but the occasional regular season tie
            if (homeScore === awayScore && random() < 0.95) {
                if (random() < 0.5)
                    homeScore += 3;
                else
                    awayScore += 3;
            }

            return { homeId: home.teamId, awayId: away.teamId, homeScore: homeScore, awayScore: awayScore };
        });

        return playoffs.buildStandings(seasonTeams, games);
    },

    emptyRecord: function () {
        return { wins: 0, losses: 0, ties: 0 };
    },

    addToRecord: function (record, pointsFor, pointsAgainst) {
        if (pointsFor > pointsAgainst) record.wins++;
        else if (pointsFor < pointsAgainst) record.losses++;
        else record.ties++;
        return record;
    },

    winPercentage: function (record) {
        let played = record.wins + record.losses + record.ties;
        return played ? (record.wins + record.ties / 2) / played : 0;
    },

    formatWinPercentage: function (record) {
        return playoffs.winPercentage(record).toFixed(3).replace(/^0/, '');
    },

    recordOf: function (games) {
        return games.reduce((record, game) => playoffs.addToRecord(record, game.pointsFor, game.pointsAgainst), playoffs.emptyRecord());
    },

    //totals each team's records from the game results, then ranks every division and conference
    buildStandings: function (seasonTeams, games) {
        let teams = {};
        seasonTeams.forEach(function (team) {
            teams[team.teamId] = Object.assign({}, team, { games: [], pointsFor: 0, pointsAgainst: 0 });
        });

        games.forEach(function (game) {
            let home = teams[game.homeId];
            let away = teams[game.awayId];
            home.games.push({ opponentId: away.teamId, pointsFor: game.homeScore, pointsAgainst: game.awayScore });
            away.games.push({ opponentId: home.teamId, pointsFor: game.awayScore, pointsAgainst: game.homeScore });
        });

        Object.values(teams).forEach(function (team) {
            team.games.forEach(function (game) {
                team.pointsFor += game.pointsFor;
                team.pointsAgainst += game.pointsAgainst;
            });
            let against = filter => playoffs.recordOf(team.games.filter(game => filter(teams[game.opponentId])));
            team.overall = against(() => true);
            team.divisionRecord = against(other => other.conference === team.conference && other.division === team.division);
            team.conferenceRecord = against(other => other.conference === team.conference);
            team.interConferenceRecord = against(other => other.conference !== team.conference);
        });

        let season = { teams: teams, games: games, conferences: {} };
        playoffs.CONFERENCES.forEach(function (conference) {
            season.conferences[conference] = playoffs.seedConference(teams, conference);
        });
        return season;
    },

    //combined record of the opponents in the given games
    opponentStrength: function (teams, games) {
        return playoffs.winPercentage(games.reduce(function (total, game) {
            let opponent = teams[game.opponentId].overall;
            total.wins += opponent.wins;
            total.losses += opponent.losses;
            total.ties += opponent.ties;
            return total;
        }, playoffs.emptyRecord()));
    },

    //each step returns a value per tied team (higher is better), or null when it does not apply
    tiebreakSteps: function (teams, type) {
        const { winPercentage, recordOf, opponentStrength } = playoffs;

        let headToHead = ids => ids.map(id => winPercentage(recordOf(teams[id].games.filter(game => ids.includes(game.opponentId)))));
        //between divisions, head-to-head among 3+ teams only counts when it is a sweep
        let sweep = function (ids) {
            //two teams that never met both come out at zero, so nobody drops
            if (ids.length === 2)
                return headToHead(ids);

            let results = ids.map(function (id) {
                let games = teams[id].games.filter(game => ids.includes(game.opponentId));
                return {
                    playedAll: ids.every(other => other === id || games.some(game => game.opponentId === other)),
                    percentage: winPercentage(recordOf(games))
                };
            });
            let winner = results.findIndex(result => result.playedAll && result.percentage === 1);

            if (winner >= 0)
                return results.map((result, index) => index === winner ? 1 : 0);

            return results.map(result => result.playedAll && result.percentage === 0 ? 0 : 1);
        };
        let commonGames = function (ids) {
            let common = teams[ids[0]].games.map(game => game.opponentId).filter(opponentId =>
                !ids.includes(opponentId) && ids.every(id => teams[id].games.some(game => game.opponentId === opponentId)));
            let shared = ids.map(id => teams[id].games.filter(game => common.includes(game.opponentId)));

            if (type === 'wildCard' && shared.some(games => games.length < 4))
                return null;

            return shared.map(games => winPercentage(recordOf(games)));
        };
        let divisionRecord = ids => ids.map(id => winPercentage(teams[id].divisionRecord));
        let conferenceRecord = ids => ids.map(id => winPercentage(teams[id].conferenceRecord));
        let strengthOfVictory = ids => ids.map(id => opponentStrength(teams, teams[id].games.filter(game => game.pointsFor > game.pointsAgainst)));
        let strengthOfSchedule = ids => ids.map(id => opponentStrength(teams, teams[id].games));
        let netPoints = ids => ids.map(id => teams[id].pointsFor - teams[id].pointsAgainst);
        let coinToss = ids => ids.map(id => teams[id].coinToss);

        let opening = type === 'division'
            ? [headToHead, divisionRecord, commonGames, conferenceRecord]
            : [sweep, conferenceRecord, commonGames];

        return opening.concat([strengthOfVictory, strengthOfSchedule, netPoints, coinToss]);
    },

    //returns the best team among those passed in; type is 'division' or 'wildCard'
    pickBest: function (teams, ids, type) {
        let best = Math.max(...ids.map(id => playoffs.winPercentage(teams[id].overall)));
        let tied = ids.filter(id => playoffs.winPercentage(teams[id].overall) === best);
        let steps = playoffs.tiebreakSteps(teams, type);
        let index = 0;

        while (tied.length > 1 && index < steps.length) {
            let values = steps[index](tied);
            let survivors = values ? tied.filter((id, i) => values[i] === Math.max(...values)) : tied;

            if (survivors.length < tied.length) {
                tied = survivors;
                index = 0; //NFL procedure starts over once a team drops out
            }
            else
                index++;
        }

        return tied[0];
    },

    //repeatedly takes the best of the teams at the front of each queue; one queue per division means
    //ties inside a division are already settled before teams are compared across divisions
    mergeRankings: function (teams, queues) {
        let remaining = queues.map(queue => queue.slice());
        let ranked = [];

        while (remaining.some(queue => queue.length)) {
            let winner = playoffs.pickBest(teams, remaining.filter(queue => queue.length).map(queue => queue[0]), 'wildCard');
            remaining.find(queue => queue[0] === winner).shift();
            ranked.push(winner);
        }

        return ranked;
    },

    seedConference: function (teams, conference) {
        let divisions = playoffs.DIVISIONS.map(function (division) {
            let ids = Object.values(teams)
                .filter(team => team.conference === conference && team.division === division)
                .map(team => team.teamId);
            let ranked = [];

            while (ids.length) {
                let winner = playoffs.pickBest(teams, ids, 'division');
                ids.splice(ids.indexOf(winner), 1);
                ranked.push(winner);
            }
            return ranked;
        });

        //seeds 1-4 are the division champions, 5-7 the best of everyone else
        let champions = playoffs.mergeRankings(teams, divisions.map(ranked => ranked.slice(0, 1)));
        let others = playoffs.mergeRankings(teams, divisions.map(ranked => ranked.slice(1)));
        let standings = champions.concat(others);

        return { standings: standings, seeds: standings.slice(0, 7) };
    },

    createGame: function (season, conference, round, index, homeSeed, awaySeed) {
        let seeds = season.conferences[conference].seeds;
        return {
            id: conference + '-' + round + '-' + index,
            conference: conference,
            round: round,
            homeSeed: homeSeed,
            awaySeed: awaySeed,
            homeId: seeds[homeSeed - 1],
            awayId: seeds[awaySeed - 1],
            neutralSite: false,
            homeScore: null,
            awayScore: null
        };
    },

    createBracket: function (season) {
        let bracket = { season: season, superBowl: null };

        playoffs.CONFERENCES.forEach(function (conference) {
            bracket[conference] = {
                wildCard: [[2, 7], [3, 6], [4, 5]].map((pair, index) =>
                    playoffs.createGame(season, conference, 'wildCard', index, pair[0], pair[1])),
                divisional: [],
                championship: []
            };
        });

        return bracket;
    },

    isDecided: function (game) {
        return !!game && game.homeScore !== null;
    },

    winnerOf: function (game) {
        if (!playoffs.isDecided(game))
            return null;

        return game.homeScore > game.awayScore
            ? { teamId: game.homeId, seed: game.homeSeed }
            : { teamId: game.awayId, seed: game.awaySeed };
    },

    allGames: function (bracket) {
        let games = [];
        playoffs.ROUNDS.forEach(function (round) {
            playoffs.CONFERENCES.forEach(conference => games.push(...bracket[conference][round]));
        });
        if (bracket.superBowl)
            games.push(bracket.superBowl);
        return games;
    },

    pendingGames: function (bracket) {
        return playoffs.allGames(bracket).filter(game => !playoffs.isDecided(game));
    },

    //records a final score and builds whatever round it unlocks; playoff games cannot end tied
    recordResult: function (bracket, gameId, homeScore, awayScore) {
        let game = playoffs.allGames(bracket).find(candidate => candidate.id === gameId);

        if (!game || playoffs.isDecided(game) || homeScore === awayScore)
            return false;

        game.homeScore = homeScore;
        game.awayScore = awayScore;
        playoffs.advance(bracket);
        return true;
    },

    advance: function (bracket) {
        const { createGame, isDecided, winnerOf } = playoffs;

        playoffs.CONFERENCES.forEach(function (conference) {
            let rounds = bracket[conference];

            if (!rounds.divisional.length && rounds.wildCard.every(isDecided)) {
                //re-seed: highest remaining plays lowest, the No. 1 seed joining after its bye
                let remaining = [1].concat(rounds.wildCard.map(game => winnerOf(game).seed)).sort((a, b) => a - b);
                rounds.divisional = [
                    createGame(bracket.season, conference, 'divisional', 0, remaining[0], remaining[3]),
                    createGame(bracket.season, conference, 'divisional', 1, remaining[1], remaining[2])
                ];
            }

            if (!rounds.championship.length && rounds.divisional.length && rounds.divisional.every(isDecided)) {
                let [high, low] = rounds.divisional.map(game => winnerOf(game).seed).sort((a, b) => a - b);
                rounds.championship = [createGame(bracket.season, conference, 'championship', 0, high, low)];
            }
        });

        let afc = winnerOf(bracket.AFC.championship[0]);
        let nfc = winnerOf(bracket.NFC.championship[0]);

        if (!bracket.superBowl && afc && nfc) {
            //neutral site - the AFC champion is only listed as "home" so the game screen has two sides
            bracket.superBowl = {
                id: 'superBowl',
                conference: null,
                round: 'superBowl',
                homeSeed: afc.seed,
                awaySeed: nfc.seed,
                homeId: afc.teamId,
                awayId: nfc.teamId,
                neutralSite: true,
                homeScore: null,
                awayScore: null
            };
        }
    }
};
