(function ($) {
    var self = this;
    const ROUND_TITLES = { wildCard: 'Wild Card', divisional: 'Divisional', championship: 'Conference Championship', superBowl: 'Super Bowl' };
    var bracket = null;

    self.showPlayoffs = ko.observable(false);
    self.playoffView = ko.observable(null); //display snapshot, rebuilt after every result
    self.activePlayoffGame = ko.observable(null); //bracket game currently on the game screen
    self.isPlayoffGame = ko.computed(function () {
        return self.activePlayoffGame() !== null;
    });
    self.activePlayoffTitle = ko.computed(function () {
        let game = self.activePlayoffGame();
        if (!game)
            return '';

        return (game.conference ? game.conference + ' ' : '') + ROUND_TITLES[game.round] +
            (game.neutralSite ? ' (neutral site)' : '');
    });

    function formatRecord(record) {
        return record.wins + '-' + record.losses + '-' + record.ties;
    }

    function sideView(teamId, seed, score, winner) {
        let team = HELPERS.getTeamInfo(teamId);
        return {
            seed: seed,
            name: team.teamCityAndName(),
            image: team.teamImage(),
            record: formatRecord(bracket.season.teams[teamId].overall),
            score: score === null ? '' : score,
            isWinner: !!winner && winner.teamId === teamId
        };
    }

    function gameView(game) {
        let winner = playoffs.winnerOf(game);
        return {
            id: game.id,
            decided: winner !== null,
            sides: [
                sideView(game.awayId, game.awaySeed, game.awayScore, winner),
                sideView(game.homeId, game.homeSeed, game.homeScore, winner)
            ]
        };
    }

    function standingsView(conference) {
        let season = bracket.season;
        return season.conferences[conference].standings.map(function (teamId, index) {
            let record = season.teams[teamId];
            let team = HELPERS.getTeamInfo(teamId);
            return {
                seed: index < 7 ? index + 1 : '',
                name: team.teamCityAndName(),
                image: team.teamImage(),
                division: team.division,
                record: formatRecord(record.overall),
                pointsFor: record.pointsFor,
                pointsAgainst: record.pointsAgainst,
                divisionRecord: formatRecord(record.divisionRecord),
                conferenceRecord: formatRecord(record.conferenceRecord),
                interConferenceRecord: formatRecord(record.interConferenceRecord)
            };
        });
    }

    function refresh() {
        let champion = playoffs.winnerOf(bracket.superBowl);

        self.playoffView({
            champion: champion ? sideView(champion.teamId, champion.seed, null, champion) : null,
            hasPendingGames: playoffs.pendingGames(bracket).length > 0,
            superBowl: bracket.superBowl ? [gameView(bracket.superBowl)] : [],
            conferences: playoffs.CONFERENCES.map(function (conference) {
                return {
                    name: conference,
                    rounds: playoffs.ROUNDS.map(function (round) {
                        return { title: ROUND_TITLES[round], games: bracket[conference][round].map(gameView) };
                    }),
                    standings: standingsView(conference)
                };
            })
        });
    }

    function findPendingGame(gameId) {
        return playoffs.pendingGames(bracket).find(game => game.id === gameId);
    }

    function simulate(game) {
        let score = sim.breakTie(sim.simScore(game.neutralSite ? 0 : undefined));
        playoffs.recordResult(bracket, game.id, score.homeTeam.total, score.awayTeam.total);
    }

    function clearGameScreen() {
        self.activePlayoffGame(null);
        self.ResetTeams();
    }

    self.NewPlayoffSeason = function () {
        bracket = playoffs.createBracket(playoffs.generateSeason(MODULES.GameVariables.Teams));
        refresh();
    };
    self.OpenPlayoffs = function () {
        if (!bracket)
            self.NewPlayoffSeason();
        clearGameScreen();
        self.showPlayoffs(true);
    };
    self.ClosePlayoffs = function () {
        self.showPlayoffs(false);
    };
    self.PlayPlayoffGame = function (matchup) {
        let game = findPendingGame(matchup.id);
        if (!game)
            return;

        clearGameScreen();
        self.activePlayoffGame(game);
        self.homeTeamID(game.homeId);
        self.awayTeamID(game.awayId);
        self.showPlayoffs(false);
    };
    self.SimPlayoffGame = function (matchup) {
        let game = findPendingGame(matchup.id);
        if (!game)
            return;

        simulate(game);
        refresh();
    };
    self.SimPlayoffRound = function () {
        playoffs.pendingGames(bracket).forEach(simulate);
        refresh();
    };
    self.SimAllPlayoffs = function () {
        while (playoffs.pendingGames(bracket).length)
            playoffs.pendingGames(bracket).forEach(simulate);
        refresh();
    };
    //called whenever a game finishes on the game screen; does nothing outside of a playoff matchup
    self.RecordPlayoffResult = function (homeScore, awayScore) {
        let game = self.activePlayoffGame();
        if (game && playoffs.recordResult(bracket, game.id, homeScore, awayScore))
            refresh();
    };
    //a simulated finish skips the game screen and goes straight back to the bracket
    self.CompletePlayoffGame = function (homeScore, awayScore) {
        let message = 'Final Score: ' + self.homeTeamInfo().teamName() + ' ' + homeScore +
            ' - ' + self.awayTeamInfo().teamName() + ' ' + awayScore;

        self.RecordPlayoffResult(homeScore, awayScore);
        self.OpenPlayoffs();
        self.ShowGameAlert(message, { title: 'Game Over', tone: 'final' });
    };
})(jQuery);
